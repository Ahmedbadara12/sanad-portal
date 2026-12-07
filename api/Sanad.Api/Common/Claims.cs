using System.Security.Claims;

namespace Sanad.Api.Common;

public static class ClaimsPrincipalExtensions
{
    public static int UserId(this ClaimsPrincipal p) =>
        int.TryParse(p.FindFirstValue(ClaimTypes.NameIdentifier) ?? p.FindFirstValue("sub"), out var id) ? id : 0;

    public static int TenantId(this ClaimsPrincipal p) =>
        int.TryParse(p.FindFirstValue("tenant_id"), out var id) ? id : 0;

    public static string Role(this ClaimsPrincipal p) => p.FindFirstValue(ClaimTypes.Role) ?? "Requester";

    public static bool IsOfficer(this ClaimsPrincipal p) => p.Role() is "Officer" or "Admin";
}
