using System.Globalization;
using System.Security.Claims;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Sanad.Api.Common;
using Sanad.Api.Contracts;
using Sanad.Api.Data;

namespace Sanad.Api.Endpoints;

/// <summary>
/// The audit log. Every row is a request event, which is the record the portal already keeps of
/// who did what and when, so the log cannot be edited away from the requests it describes.
/// </summary>
public static class AuditEndpoints
{
    public static void MapAuditEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/audit").WithTags("Audit").RequireAuthorization();

        group.MapGet("/", async (
            ClaimsPrincipal p, AppDbContext db,
            string? type, string? actor, string? from, string? to,
            int page = 1, int pageSize = 25) =>
        {
            if (!p.IsOfficer()) return Results.Forbid();
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 5, 100);

            var query = Filter(db, p, type, actor, from, to);
            var total = await query.CountAsync();

            var rows = await query
                .OrderByDescending(x => x.At).ThenByDescending(x => x.Id)
                .Skip((page - 1) * pageSize).Take(pageSize)
                .Select(x => new AuditRowDto(x.Id, x.At, x.Type, x.Reference, x.RequestId, x.TitleAr, x.TitleEn, x.ActorAr, x.ActorEn, x.NoteAr, x.NoteEn))
                .ToListAsync();

            var totalPages = total == 0 ? 0 : (int)Math.Ceiling(total / (double)pageSize);
            var counts = await Filter(db, p, type, actor, from, to)
                .GroupBy(x => x.Type)
                .Select(g => new StatusCountDto(g.Key, g.Count()))
                .ToListAsync();

            return Results.Ok(new AuditPageDto(rows, page, pageSize, total, totalPages, counts));
        });

        // The same filters, straight to a file: what an auditor asks for first.
        group.MapGet("/export.csv", async (
            ClaimsPrincipal p, AppDbContext db,
            string? type, string? actor, string? from, string? to) =>
        {
            if (!p.IsOfficer()) return Results.Forbid();

            var rows = await Filter(db, p, type, actor, from, to)
                .OrderByDescending(x => x.At).ThenByDescending(x => x.Id)
                .Take(5000)
                .ToListAsync();

            var csv = new StringBuilder();
            csv.Append('\uFEFF'); // a BOM keeps Arabic readable when the file opens in Excel
            csv.AppendLine("occurred_at,event,reference,title_ar,title_en,actor_ar,actor_en,note_ar,note_en");
            foreach (var row in rows)
            {
                csv.AppendLine(string.Join(',', new[]
                {
                    row.At.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
                    Cell(row.Type),
                    Cell(row.Reference),
                    Cell(row.TitleAr),
                    Cell(row.TitleEn),
                    Cell(row.ActorAr),
                    Cell(row.ActorEn),
                    Cell(row.NoteAr),
                    Cell(row.NoteEn),
                }));
            }

            var bytes = Encoding.UTF8.GetBytes(csv.ToString());
            return Results.File(bytes, "text/csv; charset=utf-8", $"sanad-audit-{DateTime.UtcNow:yyyyMMdd-HHmm}.csv");
        });
    }

    private static string Cell(string? value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        var clean = value.Replace("\r", " ").Replace("\n", " ").Trim();
        return clean.Contains(',') || clean.Contains('"') ? $"\"{clean.Replace("\"", "\"\"")}\"" : clean;
    }

    private static IQueryable<AuditProjection> Filter(
        AppDbContext db, ClaimsPrincipal p, string? type, string? actor, string? from, string? to)
    {
        var requests = db.Requests.AsNoTracking().Where(r => r.TenantId == p.TenantId());

        var query =
            from e in db.RequestEvents.AsNoTracking()
            join r in requests on e.RequestId equals r.Id
            select new AuditProjection
            {
                Id = e.Id,
                At = e.CreatedAt,
                Type = e.Type,
                Reference = r.Reference,
                RequestId = r.Id,
                TitleAr = r.TitleAr,
                TitleEn = r.TitleEn,
                ActorAr = e.ActorNameAr,
                ActorEn = e.ActorNameEn,
                NoteAr = e.NoteAr,
                NoteEn = e.NoteEn,
            };

        if (!string.IsNullOrWhiteSpace(type)) query = query.Where(x => x.Type == type);
        if (!string.IsNullOrWhiteSpace(actor))
        {
            var term = actor.Trim();
            query = query.Where(x => x.ActorAr.Contains(term) || x.ActorEn.Contains(term));
        }
        if (DateTime.TryParse(from, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var fromDate))
            query = query.Where(x => x.At >= fromDate.Date);
        if (DateTime.TryParse(to, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var toDate))
        {
            var end = toDate.Date.AddDays(1);
            query = query.Where(x => x.At < end);
        }

        return query;
    }

    private sealed class AuditProjection
    {
        public int Id { get; set; }
        public DateTime At { get; set; }
        public string Type { get; set; } = "";
        public string Reference { get; set; } = "";
        public int RequestId { get; set; }
        public string TitleAr { get; set; } = "";
        public string TitleEn { get; set; } = "";
        public string ActorAr { get; set; } = "";
        public string ActorEn { get; set; } = "";
        public string? NoteAr { get; set; }
        public string? NoteEn { get; set; }
    }
}
