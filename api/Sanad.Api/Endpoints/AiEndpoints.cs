using System.Security.Claims;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Sanad.Api.Common;
using Sanad.Api.Data;
using Sanad.Api.Domain;
using Sanad.Api.Services;

namespace Sanad.Api.Endpoints;

public record AssistBody(int RequestId, string? Language);
public record ReportsQuestionBody(string? From, string? To, string Question, string? Language);

/// <summary>
/// The assistant: drafting for officers and questions over the report figures. Everything the
/// model needs is assembled here on the server; the browser never sees the key and never talks
/// to the model directly.
/// </summary>
public static class AiEndpoints
{
    public static void MapAiEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/ai").WithTags("Assistant").RequireAuthorization();

        group.MapGet("/status", (AiAssistant assistant) => Results.Ok(new
        {
            configured = assistant.IsConfigured,
            model = assistant.IsConfigured ? assistant.ModelName : null,
            lastUpstreamStatus = assistant.IsConfigured ? assistant.LastUpstreamStatus : null,
        }));

        // Diagnostics are off unless AI_DIAGNOSTICS=1 is set on the server.
        var diagnosticsEnabled =
            (Environment.GetEnvironmentVariable("AI_DIAGNOSTICS") ?? string.Empty).Trim() is "1" or "true";

        if (diagnosticsEnabled)
        {
        // Diagnostic: one constant-prompt call per named model, returning Google's own message.
        group.MapGet("/diag", async (string? model, ClaimsPrincipal p, AiAssistant assistant, CancellationToken ct) =>
        {
            if (p.Role() != "Admin") return Results.Forbid();
            var target = string.IsNullOrWhiteSpace(model) ? assistant.ModelName : model.Trim();
            try
            {
                var (status, message) = await assistant.ProbeAsync(target, ct);
                return Results.Ok(new { model = target, status, message });
            }
            catch (AiNotConfiguredException)
            {
                return NotConfigured();
            }
            catch (AiUnavailableException error)
            {
                return Unavailable(error);
            }
        });

        // Diagnostic: which model names this key can actually call. Names only, admin only.
        group.MapGet("/models", async (ClaimsPrincipal p, AiAssistant assistant, CancellationToken ct) =>
        {
            if (p.Role() != "Admin") return Results.Forbid();
            try
            {
                var models = await assistant.ListModelsAsync(ct);
                return Results.Ok(new { models, lastUpstreamStatus = assistant.LastUpstreamStatus });
            }
            catch (AiNotConfiguredException)
            {
                return NotConfigured();
            }
            catch (AiUnavailableException error)
            {
                return Unavailable(error);
            }
        });
        }

        group.MapPost("/assist", async (
            AssistBody body, ClaimsPrincipal p, AppDbContext db, AiAssistant assistant, CancellationToken ct) =>
        {
            if (!p.IsOfficer()) return Results.Forbid();

            var request = await db.Requests.AsNoTracking()
                .Include(r => r.Requester)
                .Include(r => r.Items)
                .Include(r => r.Attachments)
                .Include(r => r.Events)
                .Include(r => r.Comments)
                .FirstOrDefaultAsync(r => r.Id == body.RequestId && r.TenantId == p.TenantId(), ct);
            if (request is null) return Results.NotFound();

            try
            {
                return Results.Ok(await assistant.AssistAsync(request, body.Language ?? "ar", ct));
            }
            catch (AiNotConfiguredException)
            {
                return NotConfigured();
            }
            catch (AiUnavailableException error)
            {
                return Unavailable(error);
            }
        });

        group.MapPost("/triage", async (TriageBody body, ClaimsPrincipal p, AppDbContext db, AiAssistant assistant, CancellationToken ct) =>
        {
            if (!p.IsOfficer()) return Results.Forbid();

            var queue = await db.Requests.AsNoTracking()
                .Where(r => r.TenantId == p.TenantId()
                            && (r.Status == RequestStatus.Submitted || r.Status == RequestStatus.InReview))
                .OrderBy(r => r.DueAt ?? DateTimeOffset.MaxValue)
                .ThenBy(r => r.SubmittedAt ?? r.CreatedAt)
                .Take(15)
                .ToListAsync(ct);

            if (queue.Count == 0) return Results.Ok(new TriageResult([]));

            try
            {
                return Results.Ok(await assistant.TriageAsync(queue, body.Language ?? "ar", ct));
            }
            catch (AiNotConfiguredException)
            {
                return ApiResults.Problem(503, "ai_not_configured", "المساعد غير مهيأ.", "The assistant is not configured.");
            }
            catch (AiUnavailableException error)
            {
                // The upstream status is part of the code so a failure can be diagnosed without logs.
                return ApiResults.Problem(502, $"ai_unavailable_{error.StatusCode}", "تعذر الوصول للنموذج.", "The model service did not answer.");
            }
        });

        group.MapPost("/check-documents", async (
            CheckBody body, ClaimsPrincipal p, AppDbContext db, AiAssistant assistant, CancellationToken ct) =>
        {
            if (!p.IsOfficer()) return Results.Forbid();

            var request = await db.Requests.AsNoTracking()
                .Include(r => r.Items)
                .FirstOrDefaultAsync(r => r.Id == body.RequestId && r.TenantId == p.TenantId(), ct);
            if (request is null) return ApiResults.Problem(404, "not_found", "الطلب غير موجود.", "Request not found.");

            var attachment = await db.RequestAttachments.AsNoTracking()
                .FirstOrDefaultAsync(a => a.Id == body.AttachmentId && a.RequestId == request.Id, ct);
            if (attachment is null)
                return ApiResults.Problem(404, "not_found", "الملف غير موجود.", "File not found.");
            if (!File.Exists(attachment.StoragePath))
                return ApiResults.Problem(410, "gone", "الملف لم يعد متوفرًا.", "The file is no longer available.");

            var bytes = await File.ReadAllBytesAsync(attachment.StoragePath, ct);
            if (bytes.Length > 6 * 1024 * 1024)
                return ApiResults.Problem(413, "file_too_large", "الملف أكبر من أن يُقرأ.", "The file is too large to read.");

            try
            {
                var check = await assistant.CheckDocumentAsync(
                    request, attachment.FileName, bytes, attachment.ContentType, body.Language ?? "ar", ct);
                return Results.Ok(check);
            }
            catch (AiNotConfiguredException)
            {
                return ApiResults.Problem(503, "ai_not_configured", "المساعد غير مهيأ.", "The assistant is not configured.");
            }
            catch (AiUnavailableException error)
            {
                // The upstream status is part of the code so a failure can be diagnosed without logs.
                return ApiResults.Problem(502, $"ai_unavailable_{error.StatusCode}", "تعذر الوصول للنموذج.", "The model service did not answer.");
            }
        });

        group.MapPost("/assist/stream", async (
            AssistBody body, string? model, ClaimsPrincipal p, AppDbContext db, AiAssistant assistant, HttpContext http, CancellationToken ct) =>
        {
            if (!p.IsOfficer()) return Results.Forbid();

            var request = await db.Requests.AsNoTracking()
                .Include(r => r.Requester)
                .Include(r => r.Items)
                .Include(r => r.Attachments)
                .Include(r => r.Events)
                .Include(r => r.Comments)
                .FirstOrDefaultAsync(r => r.Id == body.RequestId && r.TenantId == p.TenantId(), ct);
            if (request is null) return Results.NotFound();

            http.Response.ContentType = "text/event-stream; charset=utf-8";
            http.Response.Headers.CacheControl = "no-cache";
            http.Response.Headers["X-Accel-Buffering"] = "no";

            try
            {
                await foreach (var piece in assistant.StreamAssistAsync(request, body.Language ?? "ar", ct, p.Role() is "Admin" ? model : null))
                {
                    await http.Response.WriteAsync(
                        "data: " + JsonSerializer.Serialize(new { delta = piece }) + "\n\n", ct);
                    await http.Response.Body.FlushAsync(ct);
                }
                await http.Response.WriteAsync("data: {\"done\":true}\n\n", ct);
            }
            catch (AiNotConfiguredException)
            {
                await http.Response.WriteAsync("data: {\"error\":\"not_configured\"}\n\n", ct);
            }
            catch (AiUnavailableException error)
            {
                await http.Response.WriteAsync(
                    "data: " + JsonSerializer.Serialize(new { error = "upstream", status = error.StatusCode }) + "\n\n", ct);
            }
            catch (OperationCanceledException)
            {
                // The officer pressed stop; the upstream call is cancelled with the request.
            }

            return Results.Empty;
        });

        group.MapPost("/reports-qa", async (
            ReportsQuestionBody body, ClaimsPrincipal p, AppDbContext db, AiAssistant assistant, CancellationToken ct) =>
        {
            if (!p.IsOfficer()) return Results.Forbid();
            if (string.IsNullOrWhiteSpace(body.Question) || body.Question.Length > 500)
            {
                return Results.BadRequest(new { message = "Ask a short question." });
            }

            var report = await ReportsEndpoints.BuildAsync(db, p, body.From, body.To);
            try
            {
                return Results.Ok(await assistant.AnswerAsync(report, body.Question.Trim(), body.Language ?? "ar", ct));
            }
            catch (AiNotConfiguredException)
            {
                return NotConfigured();
            }
            catch (AiUnavailableException error)
            {
                return Unavailable(error);
            }
        });
    }

    private static IResult NotConfigured() =>
        Results.Json(new { configured = false, message = "The assistant is not configured on this server." },
            statusCode: StatusCodes.Status503ServiceUnavailable);

    private static IResult Unavailable(AiUnavailableException error) =>
        Results.Json(new { message = "The assistant could not answer right now." },
            statusCode: error.StatusCode == 429 ? StatusCodes.Status429TooManyRequests : StatusCodes.Status502BadGateway);
}

internal sealed record CheckBody(int RequestId, int AttachmentId, string? Language);

internal sealed record TriageBody(string? Language);
