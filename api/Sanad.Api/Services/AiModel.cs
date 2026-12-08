using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace Sanad.Api.Services;

/// <summary>The model call, behind an interface so tests can run without touching the network.</summary>
public interface IAiModel
{
    bool IsConfigured { get; }
    string Model { get; }
    int? LastUpstreamStatus { get; }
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
    /// <summary>
    /// Tried in order when GEMINI_MODEL is not set. Google retires Flash model names, so the
    /// newest name goes first and the older ones stay as fallbacks.
    /// </summary>
    private static readonly string[] DefaultCandidates =
    {
        "gemini-3.8-flash",
        "gemini-flash-latest",
        "gemini-2.5-flash",
    };

    private readonly IHttpClientFactory _factory;
    private readonly ILogger<GeminiModel> _logger;
    private readonly string _apiKey;
    private readonly string[] _candidates;

    public GeminiModel(IHttpClientFactory factory, IConfiguration configuration, ILogger<GeminiModel> logger)
    {
        _factory = factory;
        _logger = logger;
        _apiKey = (Environment.GetEnvironmentVariable("GEMINI_API_KEY")
                   ?? configuration["Gemini:ApiKey"]
                   ?? string.Empty).Trim();
        var configuredModel = (Environment.GetEnvironmentVariable("GEMINI_MODEL")
                               ?? configuration["Gemini:Model"]
                               ?? string.Empty).Trim();
        _candidates = configuredModel.Length > 0 ? new[] { configuredModel } : DefaultCandidates;
        Model = _candidates[0];
    }

    public bool IsConfigured => _apiKey.Length > 0;

    /// <summary>The model that last answered, or the first candidate before any call.</summary>
    public string Model { get; private set; }

    /// <summary>Status of the most recent upstream call. Status only, never a body.</summary>
    public int? LastUpstreamStatus { get; private set; }

    public async Task<string> CompleteJsonAsync(string instruction, string payload, CancellationToken ct)
    {
        if (!IsConfigured) throw new AiNotConfiguredException();

        var client = _factory.CreateClient("gemini");

        foreach (var candidate in _candidates)
        {
            // JSON response mode first; some model versions reject generationConfig, so a 400
            // falls back to plain text and the caller parses defensively.
            foreach (var jsonMode in new[] { true, false })
            {
                var body = new
                {
                    systemInstruction = new { parts = new[] { new { text = instruction } } },
                    contents = new[] { new { role = "user", parts = new[] { new { text = payload } } } },
                    generationConfig = jsonMode
                        ? (object)new { temperature = 0.2, responseMimeType = "application/json" }
                        : new { temperature = 0.2 },
                };

                using var request = new HttpRequestMessage(
                    HttpMethod.Post,
                    $"https://generativelanguage.googleapis.com/v1beta/models/{candidate}:generateContent");
                request.Headers.Add("x-goog-api-key", _apiKey);
                request.Content = JsonContent.Create(body);

                using var response = await client.SendAsync(request, ct);
                var text = await response.Content.ReadAsStringAsync(ct);
                LastUpstreamStatus = (int)response.StatusCode;

                if (response.IsSuccessStatusCode)
                {
                    Model = candidate;
                    return ReadText(text);
                }

                // Status only: an error body can echo the prompt, and the prompt carries tenant data.
                _logger.LogWarning(
                    "Assistant request to {Model} (json mode {JsonMode}) failed with status {Status}",
                    candidate, jsonMode, LastUpstreamStatus);

                // A rejected key or exhausted quota fails for every model; stop early.
                if (LastUpstreamStatus is 401 or 403 or 429) throw new AiUnavailableException(LastUpstreamStatus.Value);

                // Only a request-shape rejection is worth retrying without JSON mode.
                if (LastUpstreamStatus is not 400) break;
            }
        }

        throw new AiUnavailableException(LastUpstreamStatus ?? 502);
    }

    private static string ReadText(string text)
    {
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
