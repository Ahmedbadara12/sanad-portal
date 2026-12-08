using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Sanad.Api.Common;
using Sanad.Api.Contracts;
using Sanad.Api.Data;
using Sanad.Api.Services;
using Sanad.Api.Domain;

namespace Sanad.Api.Endpoints;

public static class RequestsEndpoints
{
    private static readonly string[] SortableFields =
        ["submittedAt", "createdAt", "updatedAt", "amount", "priority", "status", "reference", "dueAt"];

    public static void MapRequestsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/requests").WithTags("Requests").RequireAuthorization();

        group.MapGet("/", async (
            ClaimsPrincipal p, AppDbContext db,
            int page = 1, int pageSize = 10, string? sort = "submittedAt:desc",
            string? status = null, string? type = null, string? priority = null,
            string? q = null, string? from = null, string? to = null, bool mine = false) =>
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 5, 50);

            var query = ApplyFilters(db, p, status, type, priority, q, from, to, mine);
            var total = await query.CountAsync();

            var (field, desc) = ParseSort(sort);
            query = ApplySort(query, field, desc);

            var rows = await query
                .Include(r => r.Requester).Include(r => r.Assignee)
                .Skip((page - 1) * pageSize).Take(pageSize)
                .ToListAsync();

            var items = rows.Select(ToSummary).ToList();

            var totalPages = total == 0 ? 0 : (int)Math.Ceiling(total / (double)pageSize);
            return Results.Ok(new PagedResult<RequestSummaryDto>(items, page, pageSize, total, totalPages));
        });

        // Status counts for the tab strip: same filters, minus the status filter itself.
        group.MapGet("/facets", async (
            ClaimsPrincipal p, AppDbContext db,
            string? type = null, string? priority = null, string? q = null,
            string? from = null, string? to = null, bool mine = false) =>
        {
            var query = ApplyFilters(db, p, null, type, priority, q, from, to, mine);
            var counts = (await query.GroupBy(r => r.Status)
                    .Select(g => new { Status = g.Key, Count = g.Count() })
                    .ToListAsync())
                .Select(x => new StatusCountDto(x.Status.ToString(), x.Count))
                .ToList();
            return Results.Ok(counts);
        });

        group.MapGet("/{id:int}", async (int id, ClaimsPrincipal p, AppDbContext db) =>
        {
            var entity = await LoadScoped(db, p, id);
            return entity is null
                ? ApiResults.Problem(404, "not_found", "الطلب غير موجود.", "Request not found.")
                : Results.Ok(ToDetail(entity));
        });

        group.MapPost("/", async (CreateRequestBody body, ClaimsPrincipal p, AppDbContext db) =>
        {
            var errors = Validate(body);
            if (errors.Count > 0)
                return ApiResults.Problem(422, "validation_failed", "تحقق من الحقول المطلوبة.", "Please check the required fields.", errors);

            var now = DateTime.UtcNow;
            var tenantId = p.TenantId();
            var year = now.Year;
            var nextSeq = (await db.Requests.MaxAsync(r => (int?)r.Id) ?? 0) + 1;

            var entity = new ServiceRequest
            {
                Reference = $"SND-{year}-{nextSeq:D4}",
                TenantId = tenantId,
                TypeCode = body.TypeCode,
                TitleAr = string.IsNullOrWhiteSpace(body.TitleAr) ? body.TitleEn : body.TitleAr,
                TitleEn = string.IsNullOrWhiteSpace(body.TitleEn) ? body.TitleAr : body.TitleEn,
                DescriptionAr = string.IsNullOrWhiteSpace(body.DescriptionAr) ? body.DescriptionEn : body.DescriptionAr,
                DescriptionEn = string.IsNullOrWhiteSpace(body.DescriptionEn) ? body.DescriptionAr : body.DescriptionEn,
                Status = body.Submit ? RequestStatus.Submitted : RequestStatus.Draft,
                Priority = Enum.TryParse<RequestPriority>(body.Priority, true, out var pr) ? pr : RequestPriority.Normal,
                Amount = body.Amount,
                CreatedAt = now,
                UpdatedAt = now,
                SubmittedAt = body.Submit ? now : null,
                DueAt = body.Submit ? now.AddDays(SlaDays(body.Priority)) : null,
                RequesterId = p.UserId(),
                Items = (body.Items ?? []).Select(i => new RequestItem
                {
                    DescriptionAr = i.DescriptionAr, DescriptionEn = i.DescriptionEn,
                    Quantity = i.Quantity, UnitPrice = i.UnitPrice
                }).ToList()
            };

            db.Requests.Add(entity);
            await db.SaveChangesAsync();

            entity.Events.Add(new RequestEvent
            {
                RequestId = entity.Id, Type = body.Submit ? "submitted" : "draft_created",
                ActorNameAr = "مقدم الطلب", ActorNameEn = "Requester",
                NoteAr = body.Submit ? "تم إرسال الطلب للاعتماد." : "تم حفظ مسودة.",
                NoteEn = body.Submit ? "Request submitted for approval." : "Draft saved.",
                CreatedAt = now
            });
            await db.SaveChangesAsync();

            var created = await LoadScoped(db, p, entity.Id);
            return Results.Created($"/api/requests/{entity.Id}", ToDetail(created!));
        });

        group.MapPut("/{id:int}", async (int id, CreateRequestBody body, ClaimsPrincipal p, AppDbContext db) =>
        {
            var entity = await db.Requests.Include(r => r.Items).FirstOrDefaultAsync(r => r.Id == id && r.TenantId == p.TenantId());
            if (entity is null) return ApiResults.Problem(404, "not_found", "الطلب غير موجود.", "Request not found.");
            if (entity.RequesterId != p.UserId()) return ApiResults.Problem(403, "forbidden", "لا تملك صلاحية تعديل هذا الطلب.", "You cannot edit this request.");
            if (entity.Status != RequestStatus.Draft) return ApiResults.Problem(409, "not_editable", "لا يمكن تعديل طلب بعد إرساله.", "A submitted request cannot be edited.");

            entity.TitleAr = body.TitleAr; entity.TitleEn = body.TitleEn;
            entity.DescriptionAr = body.DescriptionAr; entity.DescriptionEn = body.DescriptionEn;
            entity.Amount = body.Amount;
            entity.UpdatedAt = DateTime.UtcNow;
            entity.Items.Clear();
            foreach (var i in body.Items ?? [])
                entity.Items.Add(new RequestItem { RequestId = entity.Id, DescriptionAr = i.DescriptionAr, DescriptionEn = i.DescriptionEn, Quantity = i.Quantity, UnitPrice = i.UnitPrice });

            await db.SaveChangesAsync();
            var updated = await LoadScoped(db, p, id);
            return Results.Ok(ToDetail(updated!));
        });

        group.MapPost("/{id:int}/submit", async (int id, ClaimsPrincipal p, AppDbContext db) =>
        {
            var entity = await db.Requests.FirstOrDefaultAsync(r => r.Id == id && r.TenantId == p.TenantId());
            if (entity is null) return ApiResults.Problem(404, "not_found", "الطلب غير موجود.", "Request not found.");
            if (entity.RequesterId != p.UserId()) return ApiResults.Problem(403, "forbidden", "لا تملك صلاحية إرسال هذا الطلب.", "You cannot submit this request.");
            if (entity.Status != RequestStatus.Draft) return ApiResults.Problem(409, "not_submittable", "الطلب مُرسل بالفعل.", "Request was already submitted.");

            var now = DateTime.UtcNow;
            entity.Status = RequestStatus.Submitted;
            entity.SubmittedAt = now;
            entity.UpdatedAt = now;
            entity.DueAt = now.AddDays(SlaDays(entity.Priority.ToString()));
            entity.Events.Add(new RequestEvent
            {
                RequestId = id, Type = "submitted", ActorNameAr = "مقدم الطلب", ActorNameEn = "Requester",
                NoteAr = "تم إرسال الطلب للاعتماد.", NoteEn = "Request submitted for approval.", CreatedAt = now
            });
            await db.SaveChangesAsync();
            var updated = await LoadScoped(db, p, id);
            return Results.Ok(ToDetail(updated!));
        });

        group.MapPost("/{id:int}/decision", async (int id, DecisionBody body, ClaimsPrincipal p, AppDbContext db) =>
        {
            if (!p.IsOfficer())
                return ApiResults.Problem(403, "forbidden", "الاعتماد متاح لموظفي المراجعة فقط.", "Only reviewing officers can decide on requests.");

            var decision = body.Decision?.Trim().ToLowerInvariant();
            if (decision is not ("approve" or "reject"))
                return ApiResults.Problem(422, "invalid_decision", "القرار يجب أن يكون اعتمادًا أو رفضًا.", "Decision must be approve or reject.");

            if (decision == "reject" && string.IsNullOrWhiteSpace(body.Comment))
                return ApiResults.Problem(422, "comment_required", "سبب الرفض مطلوب.", "A rejection reason is required.");

            var entity = await db.Requests.Include(r => r.Requester).Include(r => r.Assignee)
                .FirstOrDefaultAsync(r => r.Id == id && r.TenantId == p.TenantId());
            if (entity is null) return ApiResults.Problem(404, "not_found", "الطلب غير موجود.", "Request not found.");

            if (entity.Status is not (RequestStatus.Submitted or RequestStatus.InReview))
                return ApiResults.Problem(409, "already_decided", "تم اتخاذ قرار على هذا الطلب بالفعل.", "This request already has a decision.");

            var officer = await db.Users.FirstAsync(u => u.Id == p.UserId());
            var now = DateTime.UtcNow;
            entity.Status = decision == "approve" ? RequestStatus.Approved : RequestStatus.Rejected;
            entity.DecidedAt = now;
            entity.UpdatedAt = now;
            entity.DecisionComment = body.Comment;
            entity.AssigneeId ??= officer.Id;
            entity.Events.Add(new RequestEvent
            {
                RequestId = id,
                Type = decision == "approve" ? "approved" : "rejected",
                ActorNameAr = officer.FullNameAr, ActorNameEn = officer.FullNameEn,
                NoteAr = body.Comment, NoteEn = body.Comment, CreatedAt = now
            });
            await db.SaveChangesAsync();

            var updated = await LoadScoped(db, p, id);
            return Results.Ok(ToDetail(updated!));
        });

        group.MapPost("/{id:int}/cancel", async (int id, ClaimsPrincipal p, AppDbContext db) =>
        {
            var entity = await db.Requests.FirstOrDefaultAsync(r => r.Id == id && r.TenantId == p.TenantId());
            if (entity is null) return ApiResults.Problem(404, "not_found", "الطلب غير موجود.", "Request not found.");
            if (entity.RequesterId != p.UserId()) return ApiResults.Problem(403, "forbidden", "لا تملك صلاحية إلغاء هذا الطلب.", "You cannot cancel this request.");
            if (entity.Status is RequestStatus.Approved or RequestStatus.Rejected or RequestStatus.Cancelled)
                return ApiResults.Problem(409, "not_cancellable", "لا يمكن إلغاء طلب تم اعتماده أو رفضه.", "A decided request cannot be cancelled.");

            var now = DateTime.UtcNow;
            entity.Status = RequestStatus.Cancelled;
            entity.UpdatedAt = now;
            entity.Events.Add(new RequestEvent
            {
                RequestId = id, Type = "cancelled", ActorNameAr = "مقدم الطلب", ActorNameEn = "Requester",
                NoteAr = "تم إلغاء الطلب.", NoteEn = "Request cancelled.", CreatedAt = now
            });
            await db.SaveChangesAsync();
            var updated = await LoadScoped(db, p, id);
            return Results.Ok(ToDetail(updated!));
        });

        group.MapPost("/{id:int}/attachments", async (int id, HttpRequest request, ClaimsPrincipal p, AppDbContext db, IWebHostEnvironment env) =>
        {
            var entity = await db.Requests.FirstOrDefaultAsync(r => r.Id == id && r.TenantId == p.TenantId());
            if (entity is null) return ApiResults.Problem(404, "not_found", "الطلب غير موجود.", "Request not found.");

            if (!request.HasFormContentType)
                return ApiResults.Problem(400, "invalid_body", "الملف مطلوب.", "A file is required.");

            var form = await request.ReadFormAsync();
            var file = form.Files.FirstOrDefault();
            if (file is null || file.Length == 0)
                return ApiResults.Problem(400, "invalid_body", "الملف مطلوب.", "A file is required.");
            if (file.Length > 5 * 1024 * 1024)
                return ApiResults.Problem(413, "file_too_large", "حجم الملف يتجاوز 5 ميجابايت.", "File exceeds the 5 MB limit.");

            var allowed = new[] { "application/pdf", "image/png", "image/jpeg" };
            if (!allowed.Contains(file.ContentType))
                return ApiResults.Problem(415, "unsupported_type", "يُسمح بملفات PDF والصور فقط.", "Only PDF and image files are accepted.");

            var dir = Path.Combine(env.ContentRootPath, "App_Data", "uploads");
            Directory.CreateDirectory(dir);
            var safeName = $"{Guid.NewGuid():N}{Path.GetExtension(file.FileName)}";
            var path = Path.Combine(dir, safeName);
            await using (var stream = File.Create(path))
                await file.CopyToAsync(stream);

            var attachment = new RequestAttachment
            {
                RequestId = id, FileName = Path.GetFileName(file.FileName), ContentType = file.ContentType,
                SizeBytes = file.Length, StoragePath = path, UploadedAt = DateTime.UtcNow
            };
            db.RequestAttachments.Add(attachment);
            entity.UpdatedAt = DateTime.UtcNow;
            entity.Events.Add(new RequestEvent
            {
                RequestId = id, Type = "attachment_added", ActorNameAr = "مقدم الطلب", ActorNameEn = "Requester",
                NoteAr = file.FileName, NoteEn = file.FileName, CreatedAt = DateTime.UtcNow
            });
            await db.SaveChangesAsync();

            return Results.Ok(new AttachmentDto(attachment.Id, attachment.FileName, attachment.ContentType, attachment.SizeBytes, attachment.UploadedAt));
        }).DisableAntiforgery();

        group.MapDelete("/{id:int}/attachments/{attachmentId:int}", async (int id, int attachmentId, ClaimsPrincipal p, AppDbContext db) =>
        {
            var entity = await db.Requests.FirstOrDefaultAsync(r => r.Id == id && r.TenantId == p.TenantId());
            if (entity is null) return ApiResults.Problem(404, "not_found", "الطلب غير موجود.", "Request not found.");
            if (!p.IsOfficer() && entity.RequesterId != p.UserId())
                return ApiResults.Problem(403, "forbidden", "لا تملك صلاحية حذف هذا الملف.", "You cannot remove this attachment.");

            var attachment = await db.RequestAttachments.FirstOrDefaultAsync(a => a.Id == attachmentId && a.RequestId == id);
            if (attachment is null) return ApiResults.Problem(404, "not_found", "الملف غير موجود.", "File not found.");

            try
            {
                if (!string.IsNullOrWhiteSpace(attachment.StoragePath) && File.Exists(attachment.StoragePath))
                    File.Delete(attachment.StoragePath);
            }
            catch (IOException)
            {
                // A locked file must not block the record removal; the orphan is harmless.
            }

            db.RequestAttachments.Remove(attachment);
            entity.UpdatedAt = DateTime.UtcNow;
            entity.Events.Add(new RequestEvent
            {
                RequestId = id, Type = "attachment_removed", ActorNameAr = "مقدم الطلب", ActorNameEn = "Requester",
                NoteAr = attachment.FileName, NoteEn = attachment.FileName, CreatedAt = DateTime.UtcNow
            });
            await db.SaveChangesAsync();

            return Results.NoContent();
        });

        group.MapGet("/{id:int}/decision-letter", async (
            int id, ClaimsPrincipal p, AppDbContext db, DecisionLetter letter) =>
        {
            if (!p.IsOfficer())
                return ApiResults.Problem(403, "forbidden", "لا تملك صلاحية إصدار الخطاب.", "You cannot issue this letter.");

            var request = await db.Requests.AsNoTracking()
                .Include(r => r.Tenant)
                .Include(r => r.Assignee)
                .FirstOrDefaultAsync(r => r.Id == id && r.TenantId == p.TenantId());
            if (request is null) return ApiResults.Problem(404, "not_found", "الطلب غير موجود.", "Request not found.");
            if (!letter.IsDecided(request))
                return ApiResults.Problem(409, "not_decided", "الخطاب يُصدر بعد القرار فقط.", "The letter is issued after a decision.");
            if (!letter.CanRender(request))
                return ApiResults.Problem(
                    409,
                    "no_reason",
                    "لا يمكن إصدار الخطاب قبل كتابة أسباب القرار.",
                    "The officer must write the reason before the letter can be issued.");

            var officer = request.Assignee
                          ?? await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == p.UserId());
            if (officer is null) return ApiResults.Problem(404, "not_found", "الموظف غير موجود.", "Officer not found.");

            var pdf = letter.Render(request, officer);
            return Results.File(pdf, "application/pdf", $"{request.Reference}.pdf");
        });

        // Public verification: the reference, the decision and the date, and nothing else.
        app.MapGet("/api/verify/{reference}", async (string reference, AppDbContext db) =>
        {
            var request = await db.Requests.AsNoTracking()
                .FirstOrDefaultAsync(r => r.Reference == reference);
            if (request is null || request.Status is not (RequestStatus.Approved or RequestStatus.Rejected))
                return ApiResults.Problem(404, "not_found", "لا يوجد خطاب بهذا المرجع.", "No letter with that reference.");

            return Results.Ok(new
            {
                reference = request.Reference,
                decision = request.Status == RequestStatus.Approved ? "approved" : "rejected",
                decidedAt = (request.DecidedAt ?? request.UpdatedAt).ToString("yyyy-MM-dd"),
            });
        }).AllowAnonymous().WithTags("Requests");

        app.MapGet("/api/attachments/{id:int}", async (int id, ClaimsPrincipal p, AppDbContext db) =>
        {
            var attachment = await db.RequestAttachments.FirstOrDefaultAsync(a => a.Id == id);
            if (attachment is null) return ApiResults.Problem(404, "not_found", "الملف غير موجود.", "File not found.");

            var owner = await db.Requests.AsNoTracking().FirstOrDefaultAsync(r => r.Id == attachment.RequestId);
            if (owner is null || owner.TenantId != p.TenantId()) return ApiResults.Problem(404, "not_found", "الملف غير موجود.", "File not found.");
            if (!p.IsOfficer() && owner.RequesterId != p.UserId()) return ApiResults.Problem(403, "forbidden", "لا تملك صلاحية الوصول لهذا الملف.", "You cannot access this file.");
            if (!File.Exists(attachment.StoragePath)) return ApiResults.Problem(410, "gone", "الملف لم يعد متوفرًا.", "The file is no longer available.");

            return Results.File(attachment.StoragePath, attachment.ContentType, attachment.FileName);
        }).WithTags("Requests").RequireAuthorization();
    }

    private static IQueryable<ServiceRequest> ApplyFilters(
        AppDbContext db, ClaimsPrincipal p, string? status, string? type, string? priority,
        string? q, string? from, string? to, bool mine)
    {
        var query = db.Requests.AsNoTracking().Where(r => r.TenantId == p.TenantId());

        if (p.IsOfficer())
        {
            // Drafts are private to their owner; officers see work that reached them.
            query = query.Where(r => r.Status != RequestStatus.Draft);
            if (mine) query = query.Where(r => r.AssigneeId == p.UserId());
        }
        else
        {
            query = query.Where(r => r.RequesterId == p.UserId());
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var statuses = status.Split(',', StringSplitOptions.RemoveEmptyEntries)
                .Select(s => Enum.TryParse<RequestStatus>(s, true, out var v) ? v : (RequestStatus?)null)
                .Where(v => v.HasValue).Select(v => v!.Value).ToList();
            if (statuses.Count > 0) query = query.Where(r => statuses.Contains(r.Status));
        }

        if (!string.IsNullOrWhiteSpace(type))
        {
            var types = type.Split(',', StringSplitOptions.RemoveEmptyEntries);
            query = query.Where(r => types.Contains(r.TypeCode));
        }

        if (!string.IsNullOrWhiteSpace(priority))
        {
            var priorities = priority.Split(',', StringSplitOptions.RemoveEmptyEntries)
                .Select(s => Enum.TryParse<RequestPriority>(s, true, out var v) ? v : (RequestPriority?)null)
                .Where(v => v.HasValue).Select(v => v!.Value).ToList();
            if (priorities.Count > 0) query = query.Where(r => priorities.Contains(r.Priority));
        }

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(r => r.Reference.Contains(term) || r.TitleAr.Contains(term) || r.TitleEn.Contains(term));
        }

        if (DateTime.TryParse(from, out var fromDate))
            query = query.Where(r => (r.SubmittedAt ?? r.CreatedAt) >= fromDate);
        if (DateTime.TryParse(to, out var toDate))
            query = query.Where(r => (r.SubmittedAt ?? r.CreatedAt) <= toDate);

        return query;
    }

    private static (string Field, bool Desc) ParseSort(string? sort)
    {
        var parts = (sort ?? "submittedAt:desc").Split(':', StringSplitOptions.RemoveEmptyEntries);
        var field = parts.Length > 0 && SortableFields.Contains(parts[0], StringComparer.OrdinalIgnoreCase) ? parts[0] : "submittedAt";
        var desc = parts.Length < 2 || !parts[1].Equals("asc", StringComparison.OrdinalIgnoreCase);
        return (field.ToLowerInvariant(), desc);
    }

    private static IQueryable<ServiceRequest> ApplySort(IQueryable<ServiceRequest> query, string field, bool desc) => (field, desc) switch
    {
        ("createdat", false) => query.OrderBy(r => r.CreatedAt),
        ("createdat", true) => query.OrderByDescending(r => r.CreatedAt),
        ("updatedat", false) => query.OrderBy(r => r.UpdatedAt),
        ("updatedat", true) => query.OrderByDescending(r => r.UpdatedAt),
        ("amount", false) => query.OrderBy(r => r.Amount),
        ("amount", true) => query.OrderByDescending(r => r.Amount),
        ("priority", false) => query.OrderBy(r => r.Priority),
        ("priority", true) => query.OrderByDescending(r => r.Priority),
        ("status", false) => query.OrderBy(r => r.Status),
        ("status", true) => query.OrderByDescending(r => r.Status),
        ("reference", false) => query.OrderBy(r => r.Reference),
        ("reference", true) => query.OrderByDescending(r => r.Reference),
        ("dueat", false) => query.OrderBy(r => r.DueAt),
        ("dueat", true) => query.OrderByDescending(r => r.DueAt),
        (_, false) => query.OrderBy(r => r.SubmittedAt ?? r.CreatedAt),
        _ => query.OrderByDescending(r => r.SubmittedAt ?? r.CreatedAt)
    };

    private static Task<ServiceRequest?> LoadScoped(AppDbContext db, ClaimsPrincipal p, int id) =>
        db.Requests
            .Include(r => r.Requester).Include(r => r.Assignee)
            .Include(r => r.Items).Include(r => r.Attachments).Include(r => r.Events)
            .FirstOrDefaultAsync(r => r.Id == id && r.TenantId == p.TenantId() &&
                (p.IsOfficer() || r.RequesterId == p.UserId()));

    private static List<string> Validate(CreateRequestBody body)
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(body.TypeCode)) errors.Add("typeCode");
        if (string.IsNullOrWhiteSpace(body.TitleAr) && string.IsNullOrWhiteSpace(body.TitleEn)) errors.Add("title");
        if (body.TypeCode == "CLAIM" && (body.Items is null || body.Items.Count == 0)) errors.Add("items");
        if (body.Amount is < 0) errors.Add("amount");
        return errors;
    }

    private static int SlaDays(string priority) => priority.ToLowerInvariant() switch
    {
        "urgent" => 2, "high" => 5, "low" => 20, _ => 10
    };

    private static RequestSummaryDto ToSummary(ServiceRequest r) => new(
        r.Id, r.Reference, r.TypeCode, r.TitleAr, r.TitleEn,
        r.Status.ToString(), r.Priority.ToString(), r.Amount,
        r.CreatedAt, r.SubmittedAt, r.DueAt, r.DecidedAt,
        r.Requester?.FullNameAr ?? "", r.Requester?.FullNameEn ?? "",
        r.Assignee?.FullNameAr, r.Assignee?.FullNameEn);

    private static RequestDetailDto ToDetail(ServiceRequest r) => new(
        r.Id, r.Reference, r.TypeCode, r.TitleAr, r.TitleEn, r.DescriptionAr, r.DescriptionEn,
        r.Status.ToString(), r.Priority.ToString(), r.Amount,
        r.CreatedAt, r.SubmittedAt, r.DueAt, r.DecidedAt,
        r.Requester?.FullNameAr ?? "", r.Requester?.FullNameEn ?? "",
        r.Assignee?.FullNameAr, r.Assignee?.FullNameEn,
        r.DecisionComment,
        r.Items.Select(i => new RequestItemDto(i.Id, i.DescriptionAr, i.DescriptionEn, i.Quantity, i.UnitPrice)).ToList(),
        r.Attachments.OrderBy(a => a.Id).Select(a => new AttachmentDto(a.Id, a.FileName, a.ContentType, a.SizeBytes, a.UploadedAt)).ToList(),
        r.Events.OrderBy(e => e.CreatedAt).Select(e => new TimelineEventDto(e.Id, e.Type, e.ActorNameAr, e.ActorNameEn, e.NoteAr, e.NoteEn, e.CreatedAt)).ToList());
}
