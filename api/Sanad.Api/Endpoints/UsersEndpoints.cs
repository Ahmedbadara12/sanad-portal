using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Sanad.Api.Common;
using Sanad.Api.Contracts;
using Sanad.Api.Data;

namespace Sanad.Api.Endpoints;

/// <summary>
/// People and permissions inside one tenant. Officers may read the roster to know who decides
/// what; only an admin may change a role or switch an account off, and never their own.
/// </summary>
public static class UsersEndpoints
{
    private static readonly string[] Roles = ["Requester", "Officer", "Admin"];

    public static void MapUsersEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/users").WithTags("Users").RequireAuthorization();

        group.MapGet("/", async (
            ClaimsPrincipal p, AppDbContext db,
            string? search, string? role, string? status,
            string sort = "name", string dir = "asc",
            int page = 1, int pageSize = 20) =>
        {
            if (!p.IsOfficer()) return Results.Forbid();
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 5, 50);

            var query = db.Users.AsNoTracking().Where(u => u.TenantId == p.TenantId());

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim();
                query = query.Where(u =>
                    u.FullNameAr.Contains(term) || u.FullNameEn.Contains(term) || u.Email.Contains(term));
            }

            if (!string.IsNullOrWhiteSpace(role) && Roles.Contains(role)) query = query.Where(u => u.Role == role);
            if (status == "active") query = query.Where(u => u.IsActive);
            if (status == "inactive") query = query.Where(u => !u.IsActive);

            var desc = string.Equals(dir, "desc", StringComparison.OrdinalIgnoreCase);
            query = sort switch
            {
                "email" => desc ? query.OrderByDescending(u => u.Email) : query.OrderBy(u => u.Email),
                "role" => desc ? query.OrderByDescending(u => u.Role).ThenBy(u => u.FullNameEn) : query.OrderBy(u => u.Role).ThenBy(u => u.FullNameEn),
                _ => desc ? query.OrderByDescending(u => u.FullNameEn) : query.OrderBy(u => u.FullNameEn),
            };

            var total = await query.CountAsync();
            var rows = await query.Skip((page - 1) * pageSize).Take(pageSize)
                .Select(u => new UserRowDto(u.Id, u.Email, u.FullNameAr, u.FullNameEn, u.Role, u.IsActive))
                .ToListAsync();

            var counts = await db.Users.AsNoTracking()
                .Where(u => u.TenantId == p.TenantId())
                .GroupBy(u => u.Role)
                .Select(g => new { Role = g.Key, Count = g.Count(), Active = g.Count(u => u.IsActive) })
                .ToListAsync();

            var totalPages = total == 0 ? 0 : (int)Math.Ceiling(total / (double)pageSize);
            return Results.Ok(new UsersPageDto(
                rows, page, pageSize, total, totalPages,
                new UserCountsDto(
                    counts.Sum(c => c.Count),
                    counts.Sum(c => c.Active),
                    counts.FirstOrDefault(c => c.Role == "Requester")?.Count ?? 0,
                    counts.FirstOrDefault(c => c.Role == "Officer")?.Count ?? 0,
                    counts.FirstOrDefault(c => c.Role == "Admin")?.Count ?? 0),
                p.Role()));
        });

        group.MapPatch("/{id:int}/role", async (int id, RoleBody body, ClaimsPrincipal p, AppDbContext db) =>
        {
            if (p.Role() != "Admin") return Results.Forbid();
            if (!Roles.Contains(body.Role)) return ApiResults.Problem(400, "invalid_role", "دور غير معروف.", "Unknown role.");
            if (id == p.UserId())
                return ApiResults.Problem(400, "invalid_role", "لا يمكنك تغيير دورك أنت.", "You cannot change your own role.");

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id && u.TenantId == p.TenantId());
            if (user is null) return Results.NotFound();

            // A tenant with no admin left cannot be administered, so the last one stays put.
            if (user.Role == "Admin" && body.Role != "Admin")
            {
                var admins = await db.Users.CountAsync(u => u.TenantId == p.TenantId() && u.Role == "Admin" && u.IsActive);
                if (admins <= 1)
                    return ApiResults.Problem(400, "invalid_role", "لا يمكن ترك الجهة بدون مدير.", "A tenant must keep at least one admin.");
            }

            user.Role = body.Role;
            await db.SaveChangesAsync();
            return Results.Ok(new UserRowDto(user.Id, user.Email, user.FullNameAr, user.FullNameEn, user.Role, user.IsActive));
        });

        group.MapPatch("/{id:int}/status", async (int id, StatusBody body, ClaimsPrincipal p, AppDbContext db) =>
        {
            if (p.Role() != "Admin") return Results.Forbid();
            if (id == p.UserId())
                return ApiResults.Problem(400, "invalid_status", "لا يمكنك تعطيل حسابك أنت.", "You cannot deactivate your own account.");

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id && u.TenantId == p.TenantId());
            if (user is null) return Results.NotFound();

            if (!body.IsActive && user.Role == "Admin")
            {
                var admins = await db.Users.CountAsync(u => u.TenantId == p.TenantId() && u.Role == "Admin" && u.IsActive);
                if (admins <= 1)
                    return ApiResults.Problem(400, "invalid_status", "لا يمكن تعطيل آخر مدير.", "The last admin cannot be deactivated.");
            }

            user.IsActive = body.IsActive;
            await db.SaveChangesAsync();
            return Results.Ok(new UserRowDto(user.Id, user.Email, user.FullNameAr, user.FullNameEn, user.Role, user.IsActive));
        });
    }

    public record RoleBody(string Role);
    public record StatusBody(bool IsActive);
}
