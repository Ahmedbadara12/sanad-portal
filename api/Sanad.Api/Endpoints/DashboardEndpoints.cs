using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Sanad.Api.Common;
using Sanad.Api.Contracts;
using Sanad.Api.Data;
using Sanad.Api.Domain;

namespace Sanad.Api.Endpoints;

public record DecidedRow(DateTime? SubmittedAt, DateTime? DecidedAt);

public static class DashboardEndpoints
{
    public static void MapDashboardEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/dashboard").WithTags("Dashboard").RequireAuthorization();

        group.MapGet("/summary", async (ClaimsPrincipal p, AppDbContext db) =>
        {
            var now = DateTime.UtcNow;
            var todayStart = now.Date;
            var query = Scoped(db, p);

            var byStatus = (await query.GroupBy(r => r.Status)
                    .Select(g => new { Key = g.Key, Count = g.Count() }).ToListAsync())
                .Select(x => new StatusCountDto(x.Key.ToString(), x.Count)).ToList();
            var byPriority = (await query.GroupBy(r => r.Priority)
                    .Select(g => new { Key = g.Key, Count = g.Count() }).ToListAsync())
                .Select(x => new StatusCountDto(x.Key.ToString(), x.Count)).ToList();

            var decidedList = await query.Where(r => r.DecidedAt != null && r.SubmittedAt != null)
                .OrderByDescending(r => r.DecidedAt).Take(500)
                .Select(r => new DecidedRow(r.SubmittedAt, r.DecidedAt)).ToListAsync();
            var avgHours = decidedList.Count == 0 ? 0
                : Math.Round(decidedList.Average(d => (d.DecidedAt!.Value - d.SubmittedAt!.Value).TotalHours), 1);

            var summary = new DashboardSummaryDto(
                Total: byStatus.Sum(s => s.Count),
                Open: byStatus.Where(s => s.Status is "Submitted" or "InReview").Sum(s => s.Count),
                AwaitingDecision: byStatus.Where(s => s.Status is "Submitted" or "InReview").Sum(s => s.Count),
                DecidedToday: await query.CountAsync(r => r.DecidedAt >= todayStart),
                BreachingSla: await query.CountAsync(r => r.DueAt < now && (r.Status == RequestStatus.Submitted || r.Status == RequestStatus.InReview)),
                AvgDecisionHours: avgHours,
                ByStatus: byStatus,
                ByPriority: byPriority);

            return Results.Ok(summary);
        });

        group.MapGet("/throughput", async (ClaimsPrincipal p, AppDbContext db, int days = 14) =>
        {
            days = Math.Clamp(days, 7, 30);
            var start = DateTime.UtcNow.Date.AddDays(-(days - 1));
            var query = Scoped(db, p);

            var created = (await query.Where(r => (r.SubmittedAt ?? r.CreatedAt) >= start)
                .Select(r => r.SubmittedAt ?? r.CreatedAt).ToListAsync()).ToList();
            var decided = (await query.Where(r => r.DecidedAt >= start)
                .Select(r => r.DecidedAt).ToListAsync()).Where(x => x.HasValue).Select(x => x!.Value).ToList();

            var points = new List<ThroughputPointDto>();
            for (var i = 0; i < days; i++)
            {
                var day = start.AddDays(i);
                var next = day.AddDays(1);
                points.Add(new ThroughputPointDto(
                    day.ToString("yyyy-MM-dd"),
                    created.Count(c => c >= day && c < next),
                    decided.Count(x => x >= day && x < next)));
            }
            return Results.Ok(points);
        });
    }

    private static IQueryable<ServiceRequest> Scoped(AppDbContext db, ClaimsPrincipal p)
    {
        var q = db.Requests.AsNoTracking().Where(r => r.TenantId == p.TenantId());
        return p.IsOfficer() ? q.Where(r => r.Status != RequestStatus.Draft) : q.Where(r => r.RequesterId == p.UserId());
    }
}
