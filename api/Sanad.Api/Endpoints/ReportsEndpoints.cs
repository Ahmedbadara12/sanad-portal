using System.Globalization;
using System.Security.Claims;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Sanad.Api.Common;
using Sanad.Api.Contracts;
using Sanad.Api.Data;
using Sanad.Api.Domain;

namespace Sanad.Api.Endpoints;

/// <summary>
/// Reports over a date range: what came in, what was decided, how long it took, and where the
/// volume sits. The same range exports as CSV so a number in a meeting can be traced back.
/// </summary>
public static class ReportsEndpoints
{
    public static void MapReportsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/reports").WithTags("Reports").RequireAuthorization();

        group.MapGet("/", async (ClaimsPrincipal p, AppDbContext db, string? from, string? to) =>
            Results.Ok(await BuildAsync(db, p, from, to)));

        group.MapGet("/export.csv", async (ClaimsPrincipal p, AppDbContext db, string? from, string? to) =>
        {
            var (start, end) = Range(from, to);
            var rows = await Scoped(db, p, start, end)
                .OrderByDescending(r => r.SubmittedAt ?? r.CreatedAt)
                .Take(5000)
                .Select(r => new
                {
                    r.Reference,
                    r.TypeCode,
                    r.TitleAr,
                    r.TitleEn,
                    r.Status,
                    r.Priority,
                    r.Amount,
                    r.SubmittedAt,
                    r.DecidedAt,
                    RequesterAr = r.Requester!.FullNameAr,
                    RequesterEn = r.Requester!.FullNameEn,
                    r.DecisionComment,
                }).ToListAsync();

            var csv = new StringBuilder();
            csv.Append('\uFEFF');
            csv.AppendLine("reference,type,title_ar,title_en,status,priority,amount,submitted_at,decided_at,requester_ar,requester_en,decision_comment");
            foreach (var r in rows)
            {
                csv.AppendLine(string.Join(',', new[]
                {
                    Cell(r.Reference), Cell(r.TypeCode), Cell(r.TitleAr), Cell(r.TitleEn),
                    Cell(r.Status.ToString()), Cell(r.Priority.ToString()),
                    r.Amount?.ToString(CultureInfo.InvariantCulture) ?? "",
                    r.SubmittedAt?.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture) ?? "",
                    r.DecidedAt?.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture) ?? "",
                    Cell(r.RequesterAr), Cell(r.RequesterEn), Cell(r.DecisionComment),
                }));
            }

            var bytes = Encoding.UTF8.GetBytes(csv.ToString());
            return Results.File(bytes, "text/csv; charset=utf-8",
                $"sanad-report-{start:yyyyMMdd}-{end:yyyyMMdd}.csv");
        });
    }

    /// <summary>
    /// The report numbers. The JSON endpoint and the reports copilot both read from here, so the
    /// assistant can only ever quote the same figures the charts show.
    /// </summary>
    public static async Task<ReportDto> BuildAsync(AppDbContext db, ClaimsPrincipal p, string? from, string? to)
    {
            var (start, end) = Range(from, to);
            var query = Scoped(db, p, start, end);

            var rows = await query.Select(r => new
                {
                    r.Status,
                    r.Priority,
                    r.TypeCode,
                    r.Amount,
                    r.SubmittedAt,
                    r.CreatedAt,
                    r.DecidedAt,
                    RequesterAr = r.Requester!.FullNameAr,
                    RequesterEn = r.Requester!.FullNameEn,
                }).ToListAsync();

            var byStatus = rows.GroupBy(r => r.Status.ToString())
                .Select(g => new StatusCountDto(g.Key, g.Count())).OrderByDescending(x => x.Count).ToList();
            var byPriority = rows.GroupBy(r => r.Priority.ToString())
                .Select(g => new StatusCountDto(g.Key, g.Count())).OrderByDescending(x => x.Count).ToList();
            var byType = rows.GroupBy(r => r.TypeCode)
                .Select(g => new StatusCountDto(g.Key, g.Count())).OrderByDescending(x => x.Count).ToList();

            var decided = rows.Where(r => r.DecidedAt is not null && r.SubmittedAt is not null).ToList();
            var approved = rows.Count(r => r.Status == RequestStatus.Approved);
            var rejected = rows.Count(r => r.Status == RequestStatus.Rejected);
            var decidedCount = approved + rejected;

            var avgHours = decided.Count == 0
                ? 0
                : Math.Round(decided.Average(r => (r.DecidedAt!.Value - r.SubmittedAt!.Value).TotalHours), 1);
            var medianHours = Median(decided.Select(r => (r.DecidedAt!.Value - r.SubmittedAt!.Value).TotalHours).ToList());

            var topRequesters = rows
                .GroupBy(r => new { r.RequesterAr, r.RequesterEn })
                .Select(g => new RequesterCountDto(g.Key.RequesterAr, g.Key.RequesterEn, g.Count()))
                .OrderByDescending(x => x.Count).Take(5).ToList();

            var amount = rows.Where(r => r.Amount is not null).Sum(r => r.Amount ?? 0);

            // One point per day of the requested window, gaps filled with zero so the line is
            // continuous and an empty window reads as a flat line rather than a missing chart.
            var submittedByDay = rows.Where(r => r.SubmittedAt is not null)
                .GroupBy(r => r.SubmittedAt!.Value.Date)
                .ToDictionary(g => g.Key, g => g.Count());
            var decidedByDay = rows.Where(r => r.DecidedAt is not null)
                .GroupBy(r => r.DecidedAt!.Value.Date)
                .ToDictionary(g => g.Key, g => g.Count());
            var dayCount = Math.Clamp((end - start).Days + 1, 1, 400);
            var dailyVolume = Enumerable.Range(0, dayCount)
                .Select(offset => start.AddDays(offset))
                .Select(day => new DailyVolumeDto(
                    day.ToString("yyyy-MM-dd"),
                    submittedByDay.GetValueOrDefault(day, 0),
                    decidedByDay.GetValueOrDefault(day, 0)))
                .ToList();

            return new ReportDto(
                start.ToString("yyyy-MM-dd"), end.ToString("yyyy-MM-dd"),
                Total: rows.Count,
                Decided: decidedCount,
                Approved: approved,
                Rejected: rejected,
                ApprovalRate: decidedCount == 0 ? 0 : Math.Round(approved * 100.0 / decidedCount, 1),
                AvgDecisionHours: avgHours,
                MedianDecisionHours: medianHours,
                Amount: amount,
                ByStatus: byStatus,
                ByPriority: byPriority,
                ByType: byType,
                TopRequesters: topRequesters,
                DailyVolume: dailyVolume);
    }

    private static (DateTime Start, DateTime End) Range(string? from, string? to)
    {
        var end = DateTime.TryParse(to, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var t)
            ? t.Date
            : DateTime.UtcNow.Date;
        var start = DateTime.TryParse(from, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var f)
            ? f.Date
            : end.AddDays(-29);
        if (start > end) (start, end) = (end, start);
        return (start, end);
    }

    private static IQueryable<ServiceRequest> Scoped(AppDbContext db, ClaimsPrincipal p, DateTime start, DateTime end)
    {
        var next = end.AddDays(1);
        var q = db.Requests.AsNoTracking()
            .Where(r => r.TenantId == p.TenantId())
            .Where(r => (r.SubmittedAt ?? r.CreatedAt) >= start && (r.SubmittedAt ?? r.CreatedAt) < next);
        return p.IsOfficer() ? q.Where(r => r.Status != RequestStatus.Draft) : q.Where(r => r.RequesterId == p.UserId());
    }

    private static double Median(List<double> values)
    {
        if (values.Count == 0) return 0;
        values.Sort();
        var mid = values.Count / 2;
        var median = values.Count % 2 == 0 ? (values[mid - 1] + values[mid]) / 2 : values[mid];
        return Math.Round(median, 1);
    }

    private static string Cell(string? value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        var clean = value.Replace("\r", " ").Replace("\n", " ").Trim();
        return clean.Contains(',') || clean.Contains('"') ? $"\"{clean.Replace("\"", "\"\"")}\"" : clean;
    }
}
