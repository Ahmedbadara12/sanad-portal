using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace Sanad.Api.Services;

/// <summary>The model call, behind an interface so tests can run without touching the network.</summary>
public interface IAiModel
{
    bool IsConfigured { get; }
    string Model { get; }
    Task<string> CompleteJsonAsync(string instruction, string payload, CancellationToken ct);
}

public sealed class AiNotConfiguredException : Exception
{
    public AiNotConfiguredException() : base("The assistant is not configured on this server.") { }
}

public sealed class AiUnavailableException : Exception
{
    public AiUnavailableException(int statusCode) : base("The model service did not answer.") =>
        StatusCode = statusCode;

    public int StatusCode { get; }
}

/// <summary>
/// Gemini over the REST API. The key is read from the server environment only, sent as a
/// header (never in a URL or a log line), and the request body is never logged because it
/// carries the tenant's request content.
/// </summary>
public sealed class GeminiModel : IAiModel
{
    private readonly IHttpClientFactory _factory;
    private readonly ILogger<GeminiModel> _logger;
    private readonly string _apiKey;

    public GeminiModel(IHttpClientFactory factory, IConfiguration configuration, ILogger<GeminiModel> logger)
    {
        _factory = factory;
        _logger = logger;
        _apiKey = (Environment.GetEnvironmentVariable("GEMINI_API_KEY")
                   ?? configuration["Gemini:ApiKey"]
                   ?? string.Empty).Trim();
        Model = (Environment.GetEnvironmentVariable("GEMINI_MODEL")
                 ?? configuration["Gemini:Model"]
                 ?? "gemini-2.5-flash").Trim();
    }

    public bool IsConfigured => _apiKey.Length > 0;

    public string Model { get; }

    public async Task<string> CompleteJsonAsync(string instruction, string payload, CancellationToken ct)
    {
        if (!IsConfigured) throw new AiNotConfiguredException();

        var client = _factory.CreateClient("gemini");
        var body = new
        {
            systemInstruction = new { parts = new[] { new { text = instruction } } },
            contents = new[] { new { role = "user", parts = new[] { new { text = payload } } } },
            generationConfig = new { temperature = 0.2, responseMimeType = "application/json" },
        };

        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"https://generativelanguage.googleapis.com/v1beta/models/{Model}:generateContent");
        request.Headers.Add("x-goog-api-key", _apiKey);
        request.Content = JsonContent.Create(body);

        using var response = await client.SendAsync(request, ct);
        var text = await response.Content.ReadAsStringAsync(ct);
        if (!response.IsSuccessStatusCode)
        {
            // Status only: an error body can echo the prompt, and the prompt carries tenant data.
            _logger.LogWarning("Assistant request failed with status {Status}", (int)response.StatusCode);
            throw new AiUnavailableException((int)response.StatusCode);
        }

        using var document = JsonDocument.Parse(text);
        if (!document.RootElement.TryGetProperty("candidates", out var candidates) ||
            candidates.GetArrayLength() == 0)
        {
            throw new AiUnavailableException(502);
        }

        var parts = candidates[0].GetProperty("content").GetProperty("parts");
        var builder = new StringBuilder();
        foreach (var part in parts.EnumerateArray())
        {
            if (part.TryGetProperty("text", out var piece)) builder.Append(piece.GetString());
        }

        return builder.ToString();
    }
}
