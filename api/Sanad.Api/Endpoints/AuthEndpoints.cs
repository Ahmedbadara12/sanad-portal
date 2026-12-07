using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Sanad.Api.Auth;
using Sanad.Api.Common;
using Sanad.Api.Contracts;
using Sanad.Api.Data;
using Sanad.Api.Domain;

namespace Sanad.Api.Endpoints;

public static class AuthEndpoints
{
    public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/auth").WithTags("Auth");

        group.MapPost("/login", async (LoginBody body, AppDbContext db, TokenService tokens) =>
        {
            if (string.IsNullOrWhiteSpace(body.Email) || string.IsNullOrWhiteSpace(body.Password))
                return ApiResults.Problem(400, "invalid_body", "البريد الإلكتروني وكلمة المرور مطلوبان.", "Email and password are required.");

            var user = await db.Users.Include(u => u.Tenant)
                .FirstOrDefaultAsync(u => u.Email.ToLower() == body.Email.ToLower());

            // Same response for unknown user and wrong password: no account enumeration.
            if (user is null || !user.IsActive || !PasswordHasher.Verify(body.Password, user.PasswordHash))
                return ApiResults.Problem(401, "invalid_credentials", "بيانات الدخول غير صحيحة.", "Invalid email or password.");

            var (access, expiresIn) = tokens.CreateAccessToken(user);
            var (refresh, refreshHash, refreshExpires) = tokens.CreateRefreshToken();

            db.RefreshTokens.Add(new RefreshToken
            {
                UserId = user.Id, TokenHash = refreshHash, ExpiresAt = refreshExpires, CreatedAt = DateTime.UtcNow
            });
            await db.SaveChangesAsync();

            return Results.Ok(new AuthResponse(access, refresh, expiresIn, ToDto(user)));
        }).AllowAnonymous();

        group.MapPost("/refresh", async (RefreshBody body, AppDbContext db, TokenService tokens) =>
        {
            if (string.IsNullOrWhiteSpace(body.RefreshToken))
                return ApiResults.Problem(400, "invalid_body", "رمز التحديث مطلوب.", "Refresh token is required.");

            var hash = TokenService.HashRefreshToken(body.RefreshToken);
            var stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash);

            if (stored is null || stored.RevokedAt is not null || stored.ExpiresAt <= DateTime.UtcNow)
                return ApiResults.Problem(401, "invalid_refresh_token", "انتهت صلاحية الجلسة، يرجى تسجيل الدخول من جديد.", "Session expired, please sign in again.");

            var user = await db.Users.Include(u => u.Tenant).FirstOrDefaultAsync(u => u.Id == stored.UserId);
            if (user is null || !user.IsActive)
                return ApiResults.Problem(401, "invalid_refresh_token", "انتهت صلاحية الجلسة، يرجى تسجيل الدخول من جديد.", "Session expired, please sign in again.");

            // Rotation: the used refresh token is revoked and chained to its replacement.
            var (refresh, refreshHash, refreshExpires) = tokens.CreateRefreshToken();
            stored.RevokedAt = DateTime.UtcNow;
            stored.ReplacedByHash = refreshHash;
            db.RefreshTokens.Add(new RefreshToken
            {
                UserId = user.Id, TokenHash = refreshHash, ExpiresAt = refreshExpires, CreatedAt = DateTime.UtcNow
            });
            await db.SaveChangesAsync();

            var (access, expiresIn) = tokens.CreateAccessToken(user);
            return Results.Ok(new AuthResponse(access, refresh, expiresIn, ToDto(user)));
        }).AllowAnonymous();

        group.MapPost("/logout", async (RefreshBody body, AppDbContext db) =>
        {
            if (!string.IsNullOrWhiteSpace(body.RefreshToken))
            {
                var hash = TokenService.HashRefreshToken(body.RefreshToken);
                var stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash);
                if (stored is not null && stored.RevokedAt is null)
                {
                    stored.RevokedAt = DateTime.UtcNow;
                    await db.SaveChangesAsync();
                }
            }
            return Results.NoContent();
        }).AllowAnonymous();

        group.MapPut("/profile", async (UpdateProfileBody body, ClaimsPrincipal p, AppDbContext db) =>
        {
            var user = await db.Users.Include(u => u.Tenant).FirstOrDefaultAsync(u => u.Id == p.UserId());
            if (user is null) return ApiResults.Problem(401, "unauthenticated", "مطلوب تسجيل الدخول.", "Authentication required.");

            var ar = body.FullNameAr?.Trim() ?? "";
            var en = body.FullNameEn?.Trim() ?? "";
            if (ar.Length < 3 || en.Length < 3)
                return ApiResults.Problem(422, "invalid_name", "الاسم يجب أن يكون 3 أحرف على الأقل.", "Each name must be at least 3 characters.");
            if (ar.Length > 80 || en.Length > 80)
                return ApiResults.Problem(422, "invalid_name", "الاسم طويل جدًا.", "Each name must be at most 80 characters.");

            user.FullNameAr = ar;
            user.FullNameEn = en;
            await db.SaveChangesAsync();
            return Results.Ok(ToDto(user));
        }).RequireAuthorization();

        group.MapPost("/password", async (ChangePasswordBody body, ClaimsPrincipal p, AppDbContext db) =>
        {
            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == p.UserId());
            if (user is null) return ApiResults.Problem(401, "unauthenticated", "مطلوب تسجيل الدخول.", "Authentication required.");

            if (!PasswordHasher.Verify(body.CurrentPassword ?? "", user.PasswordHash))
                return ApiResults.Problem(422, "wrong_password", "كلمة المرور الحالية غير صحيحة.", "The current password is not correct.");

            var next = body.NewPassword ?? "";
            if (next.Length < 8 || !next.Any(char.IsLetter) || !next.Any(char.IsDigit))
                return ApiResults.Problem(422, "weak_password", "كلمة المرور يجب أن تكون 8 أحرف على الأقل وتحتوي حرفًا ورقمًا.", "The new password needs at least 8 characters, with a letter and a digit.");
            if (PasswordHasher.Verify(next, user.PasswordHash))
                return ApiResults.Problem(422, "same_password", "كلمة المرور الجديدة مطابقة للحالية.", "The new password matches the current one.");

            user.PasswordHash = PasswordHasher.Hash(next);
            var others = await db.RefreshTokens.Where(t => t.UserId == user.Id && t.RevokedAt == null).ToListAsync();
            foreach (var token in others) token.RevokedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
            return Results.NoContent();
        }).RequireAuthorization();

        group.MapGet("/me", async (ClaimsPrincipal p, AppDbContext db) =>
        {
            var user = await db.Users.Include(u => u.Tenant).FirstOrDefaultAsync(u => u.Id == p.UserId());
            return user is null
                ? ApiResults.Problem(401, "unauthenticated", "مطلوب تسجيل الدخول.", "Authentication required.")
                : Results.Ok(ToDto(user));
        }).RequireAuthorization();
    }

    private static UserDto ToDto(User u) => new(
        u.Id, u.Email, u.FullNameAr, u.FullNameEn, u.Role,
        new TenantDto(u.TenantId, u.Tenant?.Slug ?? "", u.Tenant?.NameAr ?? "", u.Tenant?.NameEn ?? ""));
}
