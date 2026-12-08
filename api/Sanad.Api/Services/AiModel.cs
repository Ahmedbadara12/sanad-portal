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
    Task<IReadOnlyList<string>> ListModelsAsync(CancellationToken ct);

    /// <summary>Diagnostic: one call with a fixed prompt, returning the upstream status and message.</summary>
    Task<(int Status, string Message)> ProbeAsync(string model, CancellationToken ct);

    /// <summary>Same prompt as CompleteJsonAsync, streamed: yields text pieces as they arrive.</summary>
    IAsyncEnumerable<string> StreamAsync(string instruction, string payload, CancellationToken ct, string? model = null);
    Task<string> CompleteJsonAsync(
        string instruction, string payload, CancellationToken ct, byte[]? fileBytes = null, string? fileMime = null);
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
    /// Tried in order when GEMINI_MODEL is not set. Google retires Flash names, so if every
    /// one of these is refused the class asks the API what the key can actually call.
    /// </summary>
    private static readonly string[] DefaultCandidates =
    {
        // Measured on the same request: preview answered in 8.4s while the other three sat at
        // 32-35s under load; warm, both preview and 3.5-flash land at 4-5s.
        "gemini-3-flash-preview",
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-3.8-flash",
        "gemini-flash-latest",
    };

    /// <summary>Names that are not general text models; they reject a plain generateContent ask.</summary>
    private static readonly string[] NonTextMarkers =
    {
        "tts", "image", "lyria", "robotics", "computer-use", "antigravity",
        "deep-research", "embedding", "aqa", "nano-banana", "omni", "transcribe", "veo", "imagen",
    };

    /// <summary>The model that last answered, kept for the life of the process so a normal call
    /// goes straight to a name we know works instead of walking the whole chain again.</summary>
    private static string? _lastGoodModel;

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
        // A configured name is a preference, not a lock: if Google refuses or throttles it,
        // the defaults below still get a chance before the assistant gives up.
        if (configuredModel.Length > 0)
        {
            var all = new List<string> { configuredModel };
            foreach (var fallback in DefaultCandidates)
            {
                if (!string.Equals(fallback, configuredModel, StringComparison.OrdinalIgnoreCase))
                    all.Add(fallback);
            }
            _candidates = all.ToArray();
        }
        else
        {
            _candidates = DefaultCandidates;
        }
        Model = _candidates[0];
    }

    public bool IsConfigured => _apiKey.Length > 0;

    /// <summary>The model that last answered, or the first candidate before any call.</summary>
    public string Model { get; private set; }

    /// <summary>Status of the most recent upstream call. Status only, never a body.</summary>
    public int? LastUpstreamStatus { get; private set; }

    /// <summary>Model names this key can call with generateContent. Names only, never the key.</summary>
    public async Task<IReadOnlyList<string>> ListModelsAsync(CancellationToken ct)
    {
        if (!IsConfigured) throw new AiNotConfiguredException();

        var client = _factory.CreateClient("gemini");
        using var request = new HttpRequestMessage(
            HttpMethod.Get, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200");
        request.Headers.Add("x-goog-api-key", _apiKey);

        using var response = await client.SendAsync(request, ct);
        LastUpstreamStatus = (int)response.StatusCode;
        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning("Model list request failed with status {Status}", LastUpstreamStatus);
            throw new AiUnavailableException(LastUpstreamStatus.Value);
        }

        var text = await response.Content.ReadAsStringAsync(ct);
        using var document = JsonDocument.Parse(text);
        var names = new List<string>();
        if (!document.RootElement.TryGetProperty("models", out var models)) return names;

        foreach (var model in models.EnumerateArray())
        {
            if (!model.TryGetProperty("supportedGenerationMethods", out var methods)) continue;
            var supportsGenerate = false;
            foreach (var method in methods.EnumerateArray())
            {
                if (string.Equals(method.GetString(), "generateContent", StringComparison.OrdinalIgnoreCase))
                {
                    supportsGenerate = true;
                    break;
                }
            }
            if (!supportsGenerate) continue;
            if (!model.TryGetProperty("name", out var nameElement)) continue;

            var name = nameElement.GetString() ?? string.Empty;
            if (name.StartsWith("models/", StringComparison.Ordinal)) name = name[7..];
            if (name.Length > 0) names.Add(name);
        }

        return names;
    }

    public async Task<string> CompleteJsonAsync(
        string instruction, string payload, CancellationToken ct, byte[]? fileBytes = null, string? fileMime = null)
    {
        if (!IsConfigured) throw new AiNotConfiguredException();

        // The officer asked for this file to be read, so it goes inline with the prompt.
        object[] parts = fileBytes is { Length: > 0 }
            ? new object[]
            {
                new { text = payload },
                new { inlineData = new { mimeType = fileMime ?? "application/octet-stream", data = Convert.ToBase64String(fileBytes) } },
            }
            : new object[] { new { text = payload } };

        var client = _factory.CreateClient("gemini");
        var order = new List<string>();
        if (!string.IsNullOrEmpty(_lastGoodModel)) order.Add(_lastGoodModel);
        foreach (var name in _candidates)
        {
            if (!order.Contains(name, StringComparer.OrdinalIgnoreCase)) order.Add(name);
        }
        var pending = new Queue<string>(order);
        var askedForModels = false;

        while (pending.Count > 0)
        {
            var candidate = pending.Dequeue();
            var rejectedShape = false;

            // JSON response mode first; some model versions reject generationConfig, so a 400
            // falls back to plain text and the caller parses defensively.
            foreach (var jsonMode in new[] { true, false })
            {
                var body = new
                {
                    systemInstruction = new { parts = new[] { new { text = instruction } } },
                    contents = new[] { new { role = "user", parts } },
                    generationConfig = jsonMode
                        ? (object)new { temperature = 0.2, maxOutputTokens = 2048, responseMimeType = "application/json" }
                        : new { temperature = 0.2, maxOutputTokens = 2048 },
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
                    _lastGoodModel = candidate;
                    return ReadText(text);
                }

                // Status only: an error body can echo the prompt, and the prompt carries tenant data.
                _logger.LogWarning(
                    "Assistant request to {Model} (json mode {JsonMode}) failed with status {Status}",
                    candidate, jsonMode, LastUpstreamStatus);

                // A rejected key or a disabled API fails for every model. Quota (429), overload
                // (503) and retired names (404) are per model, so the next candidate still runs.
                if (LastUpstreamStatus is 401 or 403)
                    throw new AiUnavailableException(LastUpstreamStatus.Value);

                if (LastUpstreamStatus is 400) rejectedShape = true;
                else break;
            }

            // The name itself is not served: ask the API once what this key can call.
            if (!askedForModels && (LastUpstreamStatus is 404 or 503 || rejectedShape))
            {
                askedForModels = true;
                try
                {
                    var available = await ListModelsAsync(ct);
                    foreach (var name in Rank(available)) pending.Enqueue(name);
                }
                catch (AiUnavailableException)
                {
                    // Keep the original failure; the status is already recorded.
                }
            }
        }

        throw new AiUnavailableException(LastUpstreamStatus ?? 502);
    }

    /// <summary>Preferred names first, then other Flash models, then the rest. Small cap.</summary>
    private static IEnumerable<string> Rank(IReadOnlyList<string> available)
    {
        var picked = new List<string>();
        foreach (var preferred in DefaultCandidates)
        {
            foreach (var name in available)
            {
                if (string.Equals(name, preferred, StringComparison.OrdinalIgnoreCase) && !picked.Contains(name))
                    picked.Add(name);
            }
        }
        foreach (var name in available)
        {
            if (picked.Count >= 5) break;
            if (!name.Contains("flash", StringComparison.OrdinalIgnoreCase)) continue;
            if (IsNonText(name) || picked.Contains(name)) continue;
            picked.Add(name);
        }
        return picked.Count > 4 ? picked.GetRange(0, 4) : picked;
    }

    /// <summary>
    /// One call with a constant prompt, so the upstream error message can be read without any
    /// tenant data leaving the server. Used by the admin diagnostic only.
    /// </summary>
    public async Task<(int Status, string Message)> ProbeAsync(string model, CancellationToken ct)
    {
        if (!IsConfigured) throw new AiNotConfiguredException();

        var client = _factory.CreateClient("gemini");
        var body = new
        {
            contents = new[] { new { role = "user", parts = new[] { new { text = "ping" } } } },
            generationConfig = new { temperature = 0.0, responseMimeType = "application/json" },
        };

        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent");
        request.Headers.Add("x-goog-api-key", _apiKey);
        request.Content = JsonContent.Create(body);

        using var response = await client.SendAsync(request, ct);
        var text = await response.Content.ReadAsStringAsync(ct);
        LastUpstreamStatus = (int)response.StatusCode;

        var message = string.Empty;
        try
        {
            using var document = JsonDocument.Parse(text);
            if (document.RootElement.TryGetProperty("error", out var error) &&
                error.TryGetProperty("message", out var messageElement))
            {
                message = messageElement.GetString() ?? string.Empty;
            }
        }
        catch (JsonException)
        {
            // Non-JSON error body: the status is enough.
        }

        if (message.Length > 300) message = message[..300];
        return (LastUpstreamStatus.Value, message);
    }

    public async IAsyncEnumerable<string> StreamAsync(
        string instruction, string payload, [System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken ct,
        string? model = null)
    {
        if (!IsConfigured) throw new AiNotConfiguredException();

        var client = _factory.CreateClient("gemini");
        var order = new List<string>();
        if (!string.IsNullOrWhiteSpace(model)) order.Add(model.Trim());
        else if (!string.IsNullOrEmpty(_lastGoodModel)) order.Add(_lastGoodModel);
        foreach (var name in _candidates)
        {
            if (!order.Contains(name, StringComparer.OrdinalIgnoreCase)) order.Add(name);
        }

        var body = new
        {
            systemInstruction = new { parts = new[] { new { text = instruction } } },
            contents = new[] { new { role = "user", parts = new[] { new { text = payload } } } },
            generationConfig = new { temperature = 0.2, maxOutputTokens = 2048, responseMimeType = "application/json" },
        };

        foreach (var candidate in order)
        {
            using var request = new HttpRequestMessage(
                HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{candidate}:streamGenerateContent?alt=sse");
            request.Headers.Add("x-goog-api-key", _apiKey);
            request.Content = JsonContent.Create(body);

            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            LastUpstreamStatus = (int)response.StatusCode;
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("Stream to {Model} failed with status {Status}", candidate, LastUpstreamStatus);
                if (LastUpstreamStatus is 401 or 403) throw new AiUnavailableException(LastUpstreamStatus.Value);
                continue;
            }

            Model = candidate;
            _lastGoodModel = candidate;

            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var reader = new StreamReader(stream);
            while (!reader.EndOfStream)
            {
                var line = await reader.ReadLineAsync(ct);
                if (line is null) break;
                if (!line.StartsWith("data:", StringComparison.Ordinal)) continue;

                var json = line[5..].Trim();
                if (json.Length == 0 || json == "[DONE]") continue;

                var piece = ExtractText(json);
                if (piece.Length > 0) yield return piece;
            }

            yield break;
        }

        throw new AiUnavailableException(LastUpstreamStatus ?? 502);
    }

    private static string ExtractText(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            if (!document.RootElement.TryGetProperty("candidates", out var candidates) || candidates.GetArrayLength() == 0)
                return string.Empty;
            if (!candidates[0].TryGetProperty("content", out var content) ||
                !content.TryGetProperty("parts", out var parts)) return string.Empty;

            var builder = new StringBuilder();
            foreach (var part in parts.EnumerateArray())
            {
                if (part.TryGetProperty("text", out var piece)) builder.Append(piece.GetString());
            }
            return builder.ToString();
        }
        catch (JsonException)
        {
            return string.Empty;
        }
    }

    private static bool IsNonText(string name)
    {
        foreach (var marker in NonTextMarkers)
        {
            if (name.Contains(marker, StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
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
