namespace Sanad.Api.Common;

public record ApiError(string Code, string MessageAr, string MessageEn, object? Details = null);

public static class ApiResults
{
    public static IResult Problem(int status, string code, string ar, string en, object? details = null) =>
        Results.Json(new ApiError(code, ar, en, details), statusCode: status);
}
