using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Sanad.Api.Common;
using Sanad.Api.Contracts;
using Sanad.Api.Data;
using Sanad.Api.Domain;

namespace Sanad.Api.Endpoints;

/// <summary>
/// The notification centre. Notifications are derived from request events rather than stored
/// twice, so the feed can never drift from the audit trail; only the read markers are stored.
/// </summary>
public static class NotificationsEndpoints
{
    /// <summary>How far back the feed reaches, newest first.</summary>
    private const int RecentLimit = 25;

    public static void MapNotificationsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/notifications").WithTags("Notifications").RequireAuthorization();

        group.MapGet("/", async (
            ClaimsPrincipal p, AppDbContext db,
            bool unreadOnly = false, int page = 1, int pageSize = 20) =>
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 5, 50);

            var items = await BuildFeed(db, p);
            var read = await ReadKeys(db, p);

            var withState = items
                .Select(n => n with { Unread = !read.Contains(n.Key) })
                .Where(n => !unreadOnly || n.Unread)
                .OrderByDescending(n => n.At)
                // The feed is recent activity, not an archive: a demo should not open on 92 badges.
                .Take(RecentLimit)
                .ToList();

            var total = withState.Count;
            var pageItems = withState.Skip((page - 1) * pageSize).Take(pageSize).ToList();
            var totalPages = total == 0 ? 0 : (int)Math.Ceiling(total / (double)pageSize);
            return Results.Ok(new PagedResult<NotificationDto>(pageItems, page, pageSize, total, totalPages));
        });

        group.MapGet("/count", async (ClaimsPrincipal p, AppDbContext db) =>
        {
            var items = await BuildFeed(db, p);
            var read = await ReadKeys(db, p);
            var unread = items
                .Select(n => n with { Unread = !read.Contains(n.Key) })
                .OrderByDescending(n => n.At)
                .Take(RecentLimit)
                .Count(n => n.Unread);
            return Results.Ok(new { unread, total = items.Count });
        });

        // Empty or omitted keys means "mark everything currently visible as read".
        group.MapPost("/read", async (ReadBody? body, ClaimsPrincipal p, AppDbContext db) =>
        {
            var read = await ReadKeys(db, p);
            var keys = body?.Keys is { Count: > 0 }
                ? body.Keys.Where(k => !read.Contains(k)).Distinct().ToList()
                : (await BuildFeed(db, p)).Select(n => n.Key).Where(k => !read.Contains(k)).ToList();

            if (keys.Count == 0) return Results.NoContent();

            var now = DateTime.UtcNow;
            foreach (var key in keys)
                db.NotificationReads.Add(new NotificationRead { UserId = p.UserId(), NotificationKey = key, ReadAt = now });
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        group.MapPost("/unread", async (ReadBody? body, ClaimsPrincipal p, AppDbContext db) =>
        {
            if (body?.Keys is not { Count: > 0 }) return Results.NoContent();
            var rows = await db.NotificationReads
                .Where(n => n.UserId == p.UserId() && body.Keys.Contains(n.NotificationKey))
                .ToListAsync();
            if (rows.Count == 0) return Results.NoContent();
            db.NotificationReads.RemoveRange(rows);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });
    }

    private static async Task<HashSet<string>> ReadKeys(AppDbContext db, ClaimsPrincipal p)
    {
        var keys = await db.NotificationReads.AsNoTracking()
            .Where(n => n.UserId == p.UserId())
            .Select(n => n.NotificationKey)
            .ToListAsync();
        return keys.ToHashSet();
    }

    /// <summary>
    /// Requesters are told what happened to their own requests; officers are told what arrived
    /// for them to decide. Drafts never surface to anyone but their owner.
    /// </summary>
    private static async Task<List<NotificationDto>> BuildFeed(AppDbContext db, ClaimsPrincipal p)
    {
        var requests = db.Requests.AsNoTracking().Where(r => r.TenantId == p.TenantId());
        var officer = p.IsOfficer();

        requests = officer
            ? requests.Where(r => r.Status != RequestStatus.Draft)
            : requests.Where(r => r.RequesterId == p.UserId());

        var joined = await (
            from e in db.RequestEvents.AsNoTracking()
            join r in requests on e.RequestId equals r.Id
            select new
            {
                e.Id,
                e.RequestId,
                e.Type,
                e.ActorNameAr,
                e.ActorNameEn,
                e.NoteAr,
                e.NoteEn,
                e.CreatedAt,
                r.Reference,
                r.TitleAr,
                r.TitleEn,
                r.Status,
            }).ToListAsync();

        var relevant = officer
            ? joined.Where(x => x.Type is "submitted" or "in_review")
            : joined.Where(x => x.Type is "approved" or "rejected");

        return relevant
            .Select(x => new NotificationDto(
                $"event:{x.Id}",
                x.RequestId,
                x.Reference,
                x.TitleAr,
                x.TitleEn,
                x.Type,
                x.ActorNameAr,
                x.ActorNameEn,
                x.NoteAr,
                x.NoteEn,
                x.CreatedAt,
                Unread: true))
            .ToList();
    }

    public record ReadBody(List<string>? Keys);
}

public record NotificationDto(
    string Key,
    int RequestId,
    string Reference,
    string TitleAr,
    string TitleEn,
    string Type,
    string ActorNameAr,
    string ActorNameEn,
    string? NoteAr,
    string? NoteEn,
    DateTime At,
    bool Unread);
