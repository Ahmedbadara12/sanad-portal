using Microsoft.EntityFrameworkCore;
using Sanad.Api.Contracts;
using Sanad.Api.Data;

namespace Sanad.Api.Endpoints;

public static class MetaEndpoints
{
    public static readonly RequestTypeDto[] RequestTypes =
    [
        new("LICENSE_RENEWAL", "تجديد رخصة", "Licence renewal", true, false,
            "تجديد رخصة نشاط تجاري أو إعلان أو مهنة، مع إرفاق المستندات السارية.",
            "Renew a commercial, advertising or professional licence, with current documents attached."),
        new("HR_LEAVE", "طلب إجازة", "Leave request", false, false,
            "طلب إجازة سنوية أو مرضية أو بدون راتب لموظفي الجهة.",
            "Annual, sick or unpaid leave for the organisation's staff."),
        new("CLAIM", "مطالبة مالية", "Financial claim", true, true,
            "مطالبة بمصاريف أو تعويض، تُدخل بنودها واحدًا واحدًا.",
            "Expense or compensation claim, entered line by line."),
        new("ATTESTATION", "تصديق مستند", "Document attestation", false, false,
            "تصديق عقد أو شهادة أو توكيل رسمي.",
            "Attest a contract, certificate or power of attorney."),
        new("MAINTENANCE", "طلب صيانة", "Maintenance request", false, false,
            "بلاغ صيانة لمبنى أو تجهيز داخل مقر الجهة.",
            "Maintenance report for a building or asset on site.")
    ];

    public static void MapMetaEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/meta/request-types", () => Results.Ok(RequestTypes))
            .WithTags("Meta").RequireAuthorization();

        app.MapGet("/api/tenants", async (AppDbContext db) =>
                Results.Ok(await db.Tenants.OrderBy(t => t.Id)
                    .Select(t => new TenantDto(t.Id, t.Slug, t.NameAr, t.NameEn)).ToListAsync()))
            .WithTags("Meta").RequireAuthorization();
    }
}
