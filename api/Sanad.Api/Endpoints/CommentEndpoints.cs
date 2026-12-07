using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Sanad.Api.Common;
using Sanad.Api.Contracts;
using Sanad.Api.Data;
using Sanad.Api.Domain;

namespace Sanad.Api.Endpoints;

/// <summary>
/// Threaded conversation on a request: anyone who can see the request can read and add to it,
/// replies hang off their parent comment, and only the author or an admin can remove one.
/// </summary>
public static class CommentEndpoints
{
    public static void MapCommentEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/requests/{requestId:int}/comments").WithTags("Comments").RequireAuthorization();

        group.MapGet("/", async (int requestId, ClaimsPrincipal p, AppDbContext db) =>
        {
            if (!await CanSee(db, p, requestId)) return Results.NotFound();
            var rows = await Comments(db, p).Where(c => c.RequestId == requestId)
                .OrderBy(c => c.CreatedAt).ThenBy(c => c.Id).ToListAsync();
            return Results.Ok(rows);
        });

        group.MapPost("/", async (int requestId, CommentBody body, ClaimsPrincipal p, AppDbContext db) =>
        {
            if (!await CanSee(db, p, requestId)) return Results.NotFound();

            var text = (body.Body ?? "").Trim();
            if (text.Length is < 1 or > 2000)
                return ApiResults.Problem(422, "invalid_body", "التعليق يجب أن يكون بين حرف و٢٠٠٠ حرف.", "A comment must be 1 to 2000 characters.");

            if (body.ParentId is int parentId)
            {
                var parent = await db.RequestComments.AsNoTracking()
                    .FirstOrDefaultAsync(c => c.Id == parentId && c.RequestId == requestId);
                if (parent is null)
                    return ApiResults.Problem(422, "invalid_parent", "التعليق الأصلي غير موجود.", "The comment being replied to no longer exists.");
            }

            var author = await db.Users.FirstAsync(u => u.Id == p.UserId());
            var now = DateTime.UtcNow;
            var comment = new RequestComment
            {
                RequestId = requestId,
                TenantId = p.TenantId(),
                ParentId = body.ParentId,
                AuthorId = author.Id,
                AuthorNameAr = author.FullNameAr,
                AuthorNameEn = author.FullNameEn,
                AuthorRole = author.Role,
                Body = text,
                CreatedAt = now,
            };
            db.RequestComments.Add(comment);
            db.RequestEvents.Add(new RequestEvent
            {
                RequestId = requestId,
                Type = "commented",
                ActorNameAr = author.FullNameAr,
                ActorNameEn = author.FullNameEn,
                NoteAr = text.Length > 140 ? text[..140] + "…" : text,
                NoteEn = text.Length > 140 ? text[..140] + "…" : text,
                CreatedAt = now,
            });
            await db.SaveChangesAsync();

            var dto = (await Comments(db, p).Where(c => c.Id == comment.Id).ToListAsync()).Single();
            return Results.Ok(dto);
        });

        app.MapDelete("/api/comments/{id:int}", async (int id, ClaimsPrincipal p, AppDbContext db) =>
        {
            var comment = await db.RequestComments.FirstOrDefaultAsync(c => c.Id == id && c.TenantId == p.TenantId());
            if (comment is null) return Results.NotFound();
            if (comment.AuthorId != p.UserId() && p.Role() != "Admin")
                return ApiResults.Problem(403, "forbidden", "يمكنك حذف تعليقاتك فقط.", "You can only delete your own comments.");

            // Replies are kept and re-parented so a thread is not silently lost.
            var replies = await db.RequestComments.Where(c => c.ParentId == id).ToListAsync();
            foreach (var reply in replies) reply.ParentId = comment.ParentId;

            db.RequestComments.Remove(comment);
            await db.SaveChangesAsync();
            return Results.NoContent();
        }).WithTags("Comments").RequireAuthorization();
    }

    private static Task<bool> CanSee(AppDbContext db, ClaimsPrincipal p, int requestId) =>
        db.Requests.AnyAsync(r => r.Id == requestId && r.TenantId == p.TenantId() &&
            (p.IsOfficer() || r.RequesterId == p.UserId()));

    private static IQueryable<CommentDto> Comments(AppDbContext db, ClaimsPrincipal p) =>
        db.RequestComments.AsNoTracking()
            .Where(c => c.TenantId == p.TenantId())
            .Select(c => new CommentDto(
                c.Id, c.RequestId, c.ParentId, c.AuthorId, c.AuthorNameAr, c.AuthorNameEn,
                c.AuthorRole, c.Body, c.CreatedAt, c.AuthorId == p.UserId() || p.Role() == "Admin"));

    public record CommentBody(string? Body, int? ParentId);
}
