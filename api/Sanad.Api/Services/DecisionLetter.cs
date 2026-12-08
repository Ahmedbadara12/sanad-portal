using System.Globalization;
using QRCoder;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using Sanad.Api.Domain;

namespace Sanad.Api.Services;

/// <summary>
/// The official decision letter: one page, Arabic, right to left, with a QR that opens the
/// public verification page. QuestPDF draws through SkiaSharp and HarfBuzz, which shapes Arabic
/// properly instead of leaving the letters unconnected.
/// </summary>
public sealed class DecisionLetter
{
    private static readonly object FontGate = new();
    private static bool _fontsReady;

    private readonly IWebHostEnvironment _env;
    private readonly IConfiguration _configuration;

    public DecisionLetter(IWebHostEnvironment env, IConfiguration configuration)
    {
        _env = env;
        _configuration = configuration;
    }

    public bool IsDecided(ServiceRequest request) =>
        request.Status is RequestStatus.Approved or RequestStatus.Rejected;

    /// <summary>
    /// A letter prints the officer's written reason. Without one there is no letter: a generic
    /// sentence in the place of the reason is the sentence people quote back at you in a dispute.
    /// </summary>
    public bool CanRender(ServiceRequest request) =>
        IsDecided(request) && !string.IsNullOrWhiteSpace(request.DecisionComment);

    public byte[] Render(ServiceRequest request, User officer)
    {
        EnsureFonts();

        var arabic = CultureInfo.GetCultureInfo("ar-EG");
        var reference = request.Reference;
        var approved = request.Status == RequestStatus.Approved;
        var decision = approved ? "قبول الطلب" : "رفض الطلب";
        var decidedAt = request.DecidedAt ?? request.UpdatedAt;
        var organisation = request.Tenant?.NameAr ?? "الجهة";
        var verificationUrl = VerificationUrl(reference);

        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(verificationUrl, QRCodeGenerator.ECCLevel.Q);
        var qr = new PngByteQRCode(data).GetGraphic(12);

        return Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(2.2f, Unit.Centimetre);
                page.DefaultTextStyle(style => style.FontFamily("Amiri").FontSize(12).LineHeight(1.6f));
                page.ContentFromRightToLeft();

                page.Header().Column(header =>
                {
                    header.Item().Row(row =>
                    {
                        row.RelativeItem().Column(text =>
                        {
                            text.Item().Text(organisation).FontSize(15).Bold();
                            text.Item().Text("منصة سند للطلبات والاعتمادات").FontSize(9).FontColor(Colors.Grey.Darken1);
                        });
                        row.ConstantItem(64).Height(64).Image(qr).FitArea();
                    });
                    header.Item().PaddingTop(6).LineHorizontal(1.2f).LineColor(Colors.Grey.Medium);
                });

                page.Content().PaddingVertical(18).Column(column =>
                {
                    column.Spacing(10);
                    column.Item().AlignCenter().Text("خطاب قرار").FontSize(20).Bold();
                    column.Item().AlignCenter().Text($"المرجع: {reference}").FontSize(11);

                    column.Item().PaddingTop(6).Text(text =>
                    {
                        text.Span("التاريخ: ").Bold();
                        text.Span(decidedAt.ToString("d MMMM yyyy", arabic));
                    });

                    column.Item().Text(text =>
                    {
                        text.Span("الموضوع: ").Bold();
                        text.Span(request.TitleAr);
                    });

                    column.Item().PaddingTop(4).Text(text =>
                    {
                        text.Span("القرار: ").Bold();
                        text.Span(decision).Bold().FontColor(approved ? Colors.Green.Darken2 : Colors.Red.Darken2);
                    });

                    if (!string.IsNullOrWhiteSpace(request.DecisionComment))
                    {
                        column.Item().Text(text =>
                        {
                            text.Span("الأسباب: ").Bold();
                            text.Span(request.DecisionComment);
                        });
                    }

                    column.Item().PaddingTop(10).Text(text =>
                    {
                        text.Span("صادر عن: ").Bold();
                        text.Span($"{officer.FullNameAr} — {RoleName(officer.Role)}");
                    });

                    column.Item().PaddingTop(18).Text("يمكن التحقق من صحة هذا الخطاب بمسح الرمز أعلاه أو بزيارة صفحة التحقق وإدخال المرجع.")
                        .FontSize(9).FontColor(Colors.Grey.Darken1);
                });

                page.Footer().AlignCenter().Text(text =>
                {
                    text.DefaultTextStyle(style => style.FontSize(8).FontColor(Colors.Grey.Darken1));
                    text.Span(verificationUrl);
                });
            });
        }).GeneratePdf();
    }

    public string VerificationUrl(string reference)
    {
        var baseUrl = (_configuration["PublicSiteUrl"] ?? "https://sanad-portal-phi.vercel.app").TrimEnd('/');
        return $"{baseUrl}/verify?ref={Uri.EscapeDataString(reference)}";
    }

    private static string RoleName(string role) => role switch
    {
        "Admin" => "مسؤول الجهة",
        "Officer" => "موظف اعتماد",
        _ => "مقدم الطلب",
    };

    private void EnsureFonts()
    {
        QuestPDF.Settings.License = LicenseType.Community;

        if (_fontsReady) return;
        lock (FontGate)
        {
            if (_fontsReady) return;
            var dir = Path.Combine(_env.ContentRootPath, "Assets", "fonts");
            foreach (var file in new[] { "Amiri-Regular.ttf", "Amiri-Bold.ttf" })
            {
                var path = Path.Combine(dir, file);
                if (!File.Exists(path)) continue;
                using var stream = File.OpenRead(path);
                QuestPDF.Drawing.FontManager.RegisterFont(stream);
            }
            _fontsReady = true;
        }
    }
}
