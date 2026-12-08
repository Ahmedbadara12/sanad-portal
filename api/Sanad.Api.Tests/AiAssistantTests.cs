using Sanad.Api.Contracts;
using Sanad.Api.Domain;
using Sanad.Api.Services;

namespace Sanad.Api.Tests;

public class AiAssistantTests
{
    private sealed class FakeModel : IAiModel
    {
        private readonly string _reply;

        public FakeModel(string reply = "", bool configured = true)
        {
            _reply = reply;
            IsConfigured = configured;
        }

        public bool IsConfigured { get; }
        public string Model => "test-model";
        public int? LastUpstreamStatus => null;

        public Task<IReadOnlyList<string>> ListModelsAsync(CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<string>>(new List<string>());

        public Task<(int Status, string Message)> ProbeAsync(string model, CancellationToken ct) =>
            Task.FromResult((200, string.Empty));

        public async IAsyncEnumerable<string> StreamAsync(string instruction, string payload, CancellationToken ct, string? model = null)
        {
            yield return string.Empty;
            await Task.CompletedTask;
        }
        public string LastInstruction { get; private set; } = "";
        public string LastPayload { get; private set; } = "";

        public Task<string> CompleteJsonAsync(string instruction, string payload, CancellationToken ct, byte[]? fileBytes = null, string? fileMime = null)
        {
            if (!IsConfigured) throw new AiNotConfiguredException();
            LastInstruction = instruction;
            LastPayload = payload;
            return Task.FromResult(_reply);
        }
    }

    private static ServiceRequest Request() => new()
    {
        Id = 28,
        Reference = "SND-2026-0028",
        TypeCode = "MAINTENANCE",
        TitleAr = "صيانة مكيفات الدور الثالث",
        TitleEn = "Third floor air conditioning maintenance",
        DescriptionAr = "أرجو الموافقة على صيانة المكيفات",
        DescriptionEn = "Requesting approval for the AC maintenance",
        Status = RequestStatus.Submitted,
        Priority = RequestPriority.Normal,
        Amount = 4200m,
        SubmittedAt = new DateTime(2026, 12, 1, 9, 0, 0),
        Requester = new User { FullNameAr = "أحمد بدر", FullNameEn = "Ahmed Badr" },
        Attachments = [new RequestAttachment { FileName = "quote.pdf", ContentType = "application/pdf", SizeBytes = 2048 }],
        Items = [new RequestItem { DescriptionAr = "قطع غيار", Quantity = 2, UnitPrice = 500m }],
        Events = [new RequestEvent { Type = "Submitted", ActorNameAr = "أحمد بدر", ActorNameEn = "Ahmed Badr", NoteAr = "تم الإرسال", CreatedAt = new DateTime(2026, 12, 1, 9, 0, 0) }],
        Comments = [new RequestComment { AuthorRole = "Requester", AuthorNameAr = "أحمد بدر", AuthorNameEn = "Ahmed Badr", Body = "أرفقت عرض السعر", CreatedAt = new DateTime(2026, 12, 1, 10, 0, 0) }],
    };

    private static ReportDto Report() => new(
        "2026-11-09", "2026-12-08", 16, 12, 8, 4, 66.7, 37.8, 29, 113144m,
        [new StatusCountDto("Approved", 8)], [new StatusCountDto("Normal", 9)], [new StatusCountDto("MAINTENANCE", 5)],
        [new RequesterCountDto("أحمد بدر", "Ahmed Badr", 6)],
        [new DailyVolumeDto("2026-11-09", 2, 0), new DailyVolumeDto("2026-11-10", 1, 1)]);

    [Fact]
    public async Task Assist_parses_the_draft_and_grounds_the_prompt_in_the_request()
    {
        var model = new FakeModel("""
            ```json
            {"draftReply":"شكراً لك، تم استلام الطلب.","suggestedType":"MAINTENANCE","suggestedPriority":"High","reason":"الأعمال تمس مبنى قائماً.","missingDocuments":["عرض سعر معتمد"]}
            ```
            """);
        var assistant = new AiAssistant(model);

        var result = await assistant.AssistAsync(Request(), "ar", CancellationToken.None);

        Assert.Equal("شكراً لك، تم استلام الطلب.", result.DraftReply);
        Assert.Equal("High", result.SuggestedPriority);
        Assert.Single(result.MissingDocuments);
        Assert.Contains("SND-2026-0028", model.LastPayload);
        Assert.Contains("quote.pdf", model.LastPayload);
        Assert.Contains("أرفقت عرض السعر", model.LastPayload);
        Assert.Contains("ui_language: ar", model.LastPayload);
    }

    [Fact]
    public async Task Assist_is_unavailable_when_the_key_is_missing()
    {
        var assistant = new AiAssistant(new FakeModel(configured: false));

        Assert.False(assistant.IsConfigured);
        await Assert.ThrowsAsync<AiNotConfiguredException>(
            () => assistant.AssistAsync(Request(), "ar", CancellationToken.None));
    }

    [Fact]
    public async Task Assist_treats_a_malformed_reply_as_unavailable()
    {
        var assistant = new AiAssistant(new FakeModel("I am afraid I cannot do that."));

        await Assert.ThrowsAsync<AiUnavailableException>(
            () => assistant.AssistAsync(Request(), "en", CancellationToken.None));
    }

    [Fact]
    public async Task Reports_answer_keeps_the_window_and_never_adds_figures()
    {
        var model = new FakeModel("""{"answer":"تم استلام 16 طلباً.","window":"","figures":[]}""");
        var assistant = new AiAssistant(model);

        var result = await assistant.AnswerAsync(Report(), "كم عدد الطلبات؟", "ar", CancellationToken.None);

        Assert.Equal("تم استلام 16 طلباً.", result.Answer);
        Assert.Equal("2026-11-09 → 2026-12-08", result.Window);
        Assert.Empty(result.Figures);
    }

    [Fact]
    public async Task Reports_prompt_carries_the_computed_numbers_only()
    {
        var model = new FakeModel("""{"answer":"ok","window":"x","figures":["16"]}""");
        var assistant = new AiAssistant(model);

        await assistant.AnswerAsync(Report(), "أي يوم كان الأعلى؟", "ar", CancellationToken.None);

        Assert.Contains("total_requests: 16", model.LastPayload);
        Assert.Contains("2026-11-09 submitted=2 decided=0", model.LastPayload);
        Assert.Contains("question: أي يوم كان الأعلى؟", model.LastPayload);
        Assert.DoesNotContain("apikey", model.LastPayload, StringComparison.OrdinalIgnoreCase);
    }
}
