using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Sanad.Api.Contracts;
using Sanad.Api.Domain;

namespace Sanad.Api.Services;

public sealed record AssistResult(
    string DraftReply,
    string SuggestedType,
    string SuggestedPriority,
    string Reason,
    List<string> MissingDocuments);

public sealed record ReportsAnswer(string Answer, string Window, List<string> Figures);

/// <summary>
/// Builds the prompts and reads the model's JSON back. Kept apart from the endpoints so the
/// prompt shape and the parsing are testable without a web host.
/// </summary>
public sealed class AiAssistant
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    private readonly IAiModel _model;

    public AiAssistant(IAiModel model) => _model = model;

    public bool IsConfigured => _model.IsConfigured;

    public string ModelName => _model.Model;

    public int? LastUpstreamStatus => _model.LastUpstreamStatus;

    public Task<IReadOnlyList<string>> ListModelsAsync(CancellationToken ct) => _model.ListModelsAsync(ct);

    public Task<(int Status, string Message)> ProbeAsync(string model, CancellationToken ct) =>
        _model.ProbeAsync(model, ct);

    public async Task<AssistResult> AssistAsync(ServiceRequest request, string language, CancellationToken ct)
    {
        var arabic = language.StartsWith("ar", StringComparison.OrdinalIgnoreCase);
        var instruction = arabic
            ? """
              أنت مساعد لموظف اعتماد في منصة طلبات حكومية. اقرأ الطلب والمرفقات وسجل المحادثة، ثم أعد رداً رسمياً موجزاً بصيغة JSON فقط بالمفاتيح:
              draftReply (نص الرد بالعربية بأسلوب الموظف، بدون توقيع)، suggestedType (رمز النوع الأنسب)،
              suggestedPriority (Low أو Normal أو High أو Urgent)، reason (سطر واحد يشرح اقتراح النوع والأولوية)،
              missingDocuments (مصفوفة بأسماء المستندات الناقصة، فارغة إن لم ينقص شيء).
              لا تخترع مستندات غير مذكورة في الطلب، ولا تخرج أي نص خارج JSON.
              """
            : """
              You assist an approvals officer in a government requests portal. Read the request, its attachments and the conversation, then answer with JSON only, keys:
              draftReply (a concise formal reply in the officer's voice, no signature), suggestedType (the best fitting type code),
              suggestedPriority (Low, Normal, High or Urgent), reason (one line explaining the type and priority suggestion),
              missingDocuments (array of document names that are missing, empty when nothing is missing).
              Do not invent documents that the request never mentions, and output nothing outside the JSON.
              """;

        var text = await _model.CompleteJsonAsync(instruction, Payload(request, arabic), ct);
        var parsed = Parse<AssistResult>(text);
        return parsed with
        {
            MissingDocuments = parsed.MissingDocuments ?? [],
        };
    }

    public async Task<ReportsAnswer> AnswerAsync(
        ReportDto report, string question, string language, CancellationToken ct)
    {
        var arabic = language.StartsWith("ar", StringComparison.OrdinalIgnoreCase);
        var instruction = arabic
            ? """
              أنت مساعد تحليلي. أجب عن سؤال المستخدم اعتماداً على الأرقام المرفقة فقط، ولا تحسب رقماً غير موجود ولا تخمّنه.
              أعد JSON فقط بالمفاتيح: answer (الإجابة بالعربية في جملتين أو ثلاث)، window (الفترة المستخدمة كما وردت في البيانات)،
              figures (مصفوفة بالأرقام التي استندت إليها كما هي مكتوبة في البيانات). إن لم تكفِ البيانات، قل ذلك في answer وأعد figures فارغة.
              """
            : """
              You are an analytics assistant. Answer only from the figures provided; never compute or guess a number that is not there.
              Return JSON only, keys: answer (two or three sentences), window (the period used, exactly as given in the data),
              figures (array of the figures you relied on, exactly as written in the data). If the data cannot answer it, say so in answer and return an empty figures array.
              """;

        var text = await _model.CompleteJsonAsync(instruction, ReportsPayload(report, question, arabic), ct);
        var parsed = Parse<ReportsAnswer>(text);
        return parsed with
        {
            Window = string.IsNullOrWhiteSpace(parsed.Window) ? $"{report.From} → {report.To}" : parsed.Window,
            Figures = parsed.Figures ?? [],
        };
    }

    public IAsyncEnumerable<string> StreamAssistAsync(
        ServiceRequest request, string language, CancellationToken ct, string? model = null)
    {
        var arabic = language.StartsWith("ar", StringComparison.OrdinalIgnoreCase);
        var instruction = arabic
            ? """
              أنت مساعد لموظف اعتماد في منصة طلبات حكومية. اقرأ الطلب والمرفقات وسجل المحادثة، ثم أعد رداً رسمياً موجزاً بصيغة JSON فقط بالمفاتيح:
              draftReply (نص الرد بالعربية بأسلوب الموظف، بدون توقيع)، suggestedType (رمز النوع الأنسب)،
              suggestedPriority (Low أو Normal أو High أو Urgent)، reason (سطر واحد يشرح اقتراح النوع والأولوية)،
              missingDocuments (مصفوفة بأسماء المستندات الناقصة، فارغة إن لم ينقص شيء).
              ابدأ بالرد نفسه في أول المفاتيح حتى يظهر للمستخدم أثناء الكتابة، ولا تخرج أي نص خارج JSON.
              """
            : """
              You assist an approvals officer in a government requests portal. Read the request, its attachments and the conversation, then answer with JSON only, keys:
              draftReply (a concise formal reply in the officer's voice, no signature), suggestedType (the best fitting type code),
              suggestedPriority (Low, Normal, High or Urgent), reason (one line explaining the type and priority suggestion),
              missingDocuments (array of document names that are missing, empty when nothing is missing).
              Put draftReply first so the reply can be shown while it is still being written, and output nothing outside the JSON.
              """;
        return _model.StreamAsync(instruction, Payload(request, arabic), ct, model);
    }

    /// <summary>The fields a draft actually needs. The full timeline made the model read for
    /// twenty seconds before its first word, so only the last two entries go in.</summary>
    private static string Payload(ServiceRequest request, bool arabic)
    {
        static string Clip(string? value, int max) =>
            string.IsNullOrWhiteSpace(value) ? "none"
            : value.Length <= max ? value : value[..max] + "…";

        var items = request.Items.Count == 0
            ? "none"
            : string.Join("; ", request.Items.Select(i =>
                $"{i.DescriptionAr} x{i.Quantity} = {(i.Quantity * i.UnitPrice).ToString(CultureInfo.InvariantCulture)}"));
        var itemTotal = request.Items.Sum(i => i.Quantity * i.UnitPrice);

        var lines = new List<string>
        {
            $"reference: {request.Reference}",
            $"status: {request.Status}",
            $"current_type: {request.TypeCode}",
            $"current_priority: {request.Priority}",
            $"title_ar: {request.TitleAr}",
            $"title_en: {request.TitleEn}",
            $"description_ar: {Clip(request.DescriptionAr, 500)}",
            $"description_en: {Clip(request.DescriptionEn, 500)}",
            $"amount: {(request.Amount.HasValue ? request.Amount.Value.ToString(CultureInfo.InvariantCulture) : "none")}",
            $"due_at: {request.DueAt?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "none"}",
            "attachments: " + (request.Attachments.Count == 0
                ? "none"
                : string.Join("; ", request.Attachments.Select(a => a.FileName))),
            $"line_items: {items}",
            $"line_items_total: {itemTotal.ToString(CultureInfo.InvariantCulture)}",
        };

        var recent = request.Events
            .OrderBy(e => e.CreatedAt)
            .TakeLast(2)
            .Select(e => $"- {e.CreatedAt:yyyy-MM-dd HH:mm} {e.Type}: {Clip(arabic ? e.NoteAr : e.NoteEn, 160)}")
            .ToList();
        var recentComments = request.Comments
            .OrderBy(c => c.CreatedAt)
            .TakeLast(2)
            .Select(c => $"- {c.CreatedAt:yyyy-MM-dd HH:mm} {c.AuthorRole}: {Clip(c.Body, 160)}")
            .ToList();

        lines.Add("recent_timeline:");
        lines.AddRange(recent.Count == 0 ? ["- none"] : recent);
        lines.Add("recent_comments:");
        lines.AddRange(recentComments.Count == 0 ? ["- none"] : recentComments);
        lines.Add($"ui_language: {(arabic ? "ar" : "en")}");
        return string.Join('\n', lines);
    }

    private static string ReportsPayload(ReportDto report, string question, bool arabic)
    {
        var lines = new List<string>
        {
            $"window_from: {report.From}",
            $"window_to: {report.To}",
            $"total_requests: {report.Total}",
            $"decided: {report.Decided}",
            $"open_requests: {report.Total - report.Decided}",
            $"average_completion_hours: {report.AvgDecisionHours.ToString(CultureInfo.InvariantCulture)}",
            $"approved: {report.Approved}",
            $"rejected: {report.Rejected}",
            $"approval_rate_percent: {report.ApprovalRate.ToString(CultureInfo.InvariantCulture)}",
            $"average_decision_hours: {report.AvgDecisionHours.ToString(CultureInfo.InvariantCulture)}",
            $"median_decision_hours: {report.MedianDecisionHours.ToString(CultureInfo.InvariantCulture)}",
            $"total_amount: {report.Amount.ToString(CultureInfo.InvariantCulture)}",
            "by_status: " + string.Join(", ", report.ByStatus.Select(row => $"{row.Status}={row.Count}")),
            "by_type: " + string.Join(", ", report.ByType.Select(row => $"{row.Status}={row.Count}")),
            "by_priority: " + string.Join(", ", report.ByPriority.Select(row => $"{row.Status}={row.Count}")),
            "top_requesters: " + string.Join(", ", report.TopRequesters.Select(row => $"{row.NameEn}={row.Count}")),
            "daily_volume: " + string.Join(", ", report.DailyVolume.Select(day => $"{day.Date} submitted={day.Submitted} decided={day.Decided}")),
            $"question: {question}",
            $"ui_language: {(arabic ? "ar" : "en")}",
        };
        return string.Join('\n', lines);
    }

    /// <summary>Reads the model's JSON, tolerating a fenced block and stray prose around it.</summary>
    private static T Parse<T>(string text)
    {
        var cleaned = Regex.Replace(text ?? string.Empty, "```(?:json)?", string.Empty).Trim();
        var start = cleaned.IndexOf('{');
        var end = cleaned.LastIndexOf('}');
        if (start < 0 || end <= start) throw new AiUnavailableException(502);
        var json = cleaned[start..(end + 1)];
        try
        {
            return JsonSerializer.Deserialize<T>(json, JsonOptions) ?? throw new AiUnavailableException(502);
        }
        catch (JsonException)
        {
            // A truncated or malformed object still carries usable text. Hand the raw answer
            // back instead of failing the whole request; nothing is invented on our side.
            var prose = cleaned.Trim();
            if (typeof(T) == typeof(ReportsAnswer))
                return (T)(object)new ReportsAnswer(prose, string.Empty, new List<string>());
            if (typeof(T) == typeof(AssistResult))
                return (T)(object)new AssistResult(prose, string.Empty, string.Empty, string.Empty, new List<string>());
            throw new AiUnavailableException(502);
        }
    }
}
