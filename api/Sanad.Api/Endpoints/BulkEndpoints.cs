using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Sanad.Api.Common;
using Sanad.Api.Contracts;
using Sanad.Api.Data;
using Sanad.Api.Domain;

namespace Sanad.Api.Endpoints;

/// <summary>
/// Working with many requests at once, and keeping a filter set worth coming back to.
/// Bulk decisions apply one at a time so a request that cannot move is skipped with its reason
/// instead of failing the whole batch.
/// </summary>
public static class BulkEndpoints
{
    public static void MapBulkEndpoints(this IEndpointRouteBuilder app)
    {
        var requests = app.MapGroup("/api/requests").WithTags("Requests").RequireAuthorization();

        requests.MapPost("/bulk-decide", async (BulkDecisionBody body, ClaimsPrincipal p, AppDbContext db) =>
        {
            if (!p.IsOfficer())
                return ApiResults.Problem(403, "forbidden", "الاعتماد متاح لموظفي المراجعة فقط.", "Only reviewing officers can decide on requests.");

            var decision = body.Decision?.Trim().ToLowerInvariant();
            if (decision is not ("approve" or "reject"))
                return ApiResults.Problem(422, "invalid_decision", "القرار يجب أن يكون اعتمادًا أو رفضًا.", "Decision must be approve or reject.");

            if (decision == "reject" && string.IsNullOrWhiteSpace(body.Comment))
                return ApiResults.Problem(422, "comment_required", "سبب الرفض مطلوب.", "A rejection reason is required.");

            var ids = (body.Ids ?? []).Distinct().Take(50).ToList();
            if (ids.Count == 0)
                return ApiResults.Problem(422, "no_ids", "لم يتم اختيار أي طلب.", "No requests were selected.");

            var officer = await db.Users.FirstAsync(u => u.Id == p.UserId());
            var now = DateTime.UtcNow;

            var entities = await db.Requests
                .Where(r => ids.Contains(r.Id) && r.TenantId == p.TenantId())
                .ToListAsync();

            var applied = new List<int>();
            var skipped = new List<BulkSkipDto>();

            foreach (var id in ids)
            {
                var entity = entities.FirstOrDefault(r => r.Id == id);
                if (entity is null)
                {
                    skipped.Add(new BulkSkipDto(id, "not_found"));
                    continue;
                }

                if (entity.Status is not (RequestStatus.Submitted or RequestStatus.InReview))
                {
                    skipped.Add(new BulkSkipDto(id, "already_decided"));
                    continue;
                }

                entity.Status = decision == "approve" ? RequestStatus.Approved : RequestStatus.Rejected;
                entity.DecidedAt = now;
                entity.UpdatedAt = now;
                entity.DecisionComment = body.Comment;
                entity.AssigneeId ??= officer.Id;
                db.RequestEvents.Add(new RequestEvent
                {
                    RequestId = id,
                    Type = decision == "approve" ? "approved" : "rejected",
                    ActorNameAr = officer.FullNameAr,
                    ActorNameEn = officer.FullNameEn,
                    NoteAr = body.Comment,
                    NoteEn = body.Comment,
                    CreatedAt = now,
                });
                applied.Add(id);
            }

            await db.SaveChangesAsync();
            return Results.Ok(new BulkResultDto(applied, skipped));
        });

        var views = app.MapGroup("/api/views").WithTags("Views").RequireAuthorization();

        views.MapGet("/", async (ClaimsPrincipal p, AppDbContext db) =>
        {
            var rows = await db.SavedViews.AsNoTracking()
                .Where(v => v.UserId == p.UserId() && v.TenantId == p.TenantId())
                .OrderBy(v => v.Name)
                .Select(v => new SavedViewDto(v.Id, v.Name, v.Query, v.CreatedAt))
                .ToListAsync();
            return Results.Ok(rows);
        });

        views.MapPost("/", async (SavedViewBody body, ClaimsPrincipal p, AppDbContext db) =>
        {
            var name = body.Name?.Trim() ?? "";
            if (name.Length is < 2 or > 60)
                return ApiResults.Problem(422, "invalid_name", "اسم العرض يجب أن يكون بين حرفين و٦٠ حرفًا.", "A view name must be 2 to 60 characters.");

            var query = body.Query?.Trim() ?? "";
            if (query.Length > 400)
                return ApiResults.Problem(422, "invalid_query", "التصفية طويلة جدًا.", "That filter is too long.");

            // Saving the same name twice updates it rather than piling up duplicates.
            var existing = await db.SavedViews.FirstOrDefaultAsync(v =>
                v.UserId == p.UserId() && v.TenantId == p.TenantId() && v.Name == name);

            if (existing is not null)
            {
                existing.Query = query;
                await db.SaveChangesAsync();
                return Results.Ok(new SavedViewDto(existing.Id, existing.Name, existing.Query, existing.CreatedAt));
            }

            var view = new SavedView
            {
                UserId = p.UserId(),
                TenantId = p.TenantId(),
                Name = name,
                Query = query,
                CreatedAt = DateTime.UtcNow,
            };
            db.SavedViews.Add(view);
            await db.SaveChangesAsync();
            return Results.Ok(new SavedViewDto(view.Id, view.Name, view.Query, view.CreatedAt));
        });

        views.MapDelete("/{id:int}", async (int id, ClaimsPrincipal p, AppDbContext db) =>
        {
            var view = await db.SavedViews.FirstOrDefaultAsync(v =>
                v.Id == id && v.UserId == p.UserId() && v.TenantId == p.TenantId());
            if (view is null) return Results.NotFound();
            db.SavedViews.Remove(view);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });
    }

    public record BulkDecisionBody(List<int>? Ids, string? Decision, string? Comment);
    public record SavedViewBody(string? Name, string? Query);
}
