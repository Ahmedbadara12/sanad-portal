using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Sanad.Api.Auth;
using Sanad.Api.Common;
using Sanad.Api.Data;
using Sanad.Api.Endpoints;
using Sanad.Api.Services;

var builder = WebApplication.CreateBuilder(args);

// ---------- configuration ----------
var jwt = builder.Configuration.GetSection("Jwt").Get<JwtOptions>() ?? new JwtOptions();
jwt.SigningKey = Environment.GetEnvironmentVariable("JWT_SIGNING_KEY") ?? jwt.SigningKey;
if (string.IsNullOrWhiteSpace(jwt.SigningKey) || jwt.SigningKey.Length < 32)
    throw new InvalidOperationException("Jwt:SigningKey must be at least 32 characters (or set JWT_SIGNING_KEY).");
builder.Services.Configure<JwtOptions>(o =>
{
    o.Issuer = jwt.Issuer; o.Audience = jwt.Audience; o.SigningKey = jwt.SigningKey;
    o.AccessTokenMinutes = jwt.AccessTokenMinutes; o.RefreshTokenDays = jwt.RefreshTokenDays;
});
builder.Services.AddSingleton<TokenService>();
builder.Services.AddHttpClient();
builder.Services.AddSingleton<IAiModel, GeminiModel>();
builder.Services.AddScoped<AiAssistant>();
builder.Services.AddSingleton<DecisionLetter>();

// ---------- data ----------
var dbPath = Environment.GetEnvironmentVariable("DB_PATH");
if (string.IsNullOrWhiteSpace(dbPath))
{
    var dataDir = Path.Combine(builder.Environment.ContentRootPath, "App_Data");
    Directory.CreateDirectory(dataDir);
    dbPath = Path.Combine(dataDir, "sanad.db");
}
else
{
    Directory.CreateDirectory(Path.GetDirectoryName(dbPath)!);
}
builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite($"Data Source={dbPath}"));

// ---------- auth ----------
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = jwt.Issuer,
        ValidAudience = jwt.Audience,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.SigningKey)),
        ClockSkew = TimeSpan.FromSeconds(20)
    };
});
builder.Services.AddAuthorization();

// ---------- cors ----------
var origins = (Environment.GetEnvironmentVariable("CORS_ORIGINS") ?? builder.Configuration["Cors:Origins"] ?? "http://localhost:4200")
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
builder.Services.AddCors(o => o.AddDefaultPolicy(policy => policy
    .WithOrigins(origins)
    .AllowAnyHeader()
    .AllowAnyMethod()
    .WithExposedHeaders("Content-Disposition")));

// ---------- docs ----------
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "Sanad API", Version = "v1", Description = "Multi-tenant requests and approvals service." });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http, Scheme = "bearer", BearerFormat = "JWT", In = ParameterLocation.Header, Name = "Authorization"
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        [new OpenApiSecurityScheme { Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" } }] = Array.Empty<string>()
    });
});

builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
    o.SerializerOptions.Converters.Add(new UtcDateTimeConverter());
});

var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port)) builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

var app = builder.Build();

// ---------- pipeline ----------
app.UseExceptionHandler(errApp => errApp.Run(async ctx =>
{
    ctx.Response.StatusCode = 500;
    ctx.Response.ContentType = "application/json";
    await ctx.Response.WriteAsJsonAsync(new ApiError(
        "server_error", "حدث خطأ غير متوقع، يرجى المحاولة لاحقًا.", "Something went wrong on our side."));
}));

app.UseCors();
app.UseSwagger();
app.UseSwaggerUI(c => c.SwaggerEndpoint("/swagger/v1/swagger.json", "Sanad API v1"));
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health", () => Results.Ok(new { status = "ok", service = "sanad-api", at = DateTime.UtcNow })).AllowAnonymous();

app.MapAuthEndpoints();
app.MapMetaEndpoints();
app.MapRequestsEndpoints();
app.MapDashboardEndpoints();
app.MapNotificationsEndpoints();
app.MapUsersEndpoints();
app.MapAuditEndpoints();
app.MapReportsEndpoints();
app.MapAiEndpoints();
app.MapBulkEndpoints();
app.MapCommentEndpoints();

// ---------- migrate + seed ----------
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.EnsureCreated();
    // Demo content is versioned: when the seed version moves on, the database is rebuilt so no
    // stale seeded rows survive in the audit log or a request timeline.
    const string seedState =
        "CREATE TABLE IF NOT EXISTS \"SeedState\" (\"Id\" INTEGER NOT NULL CONSTRAINT \"PK_SeedState\" PRIMARY KEY, \"Version\" INTEGER NOT NULL, \"AppliedAt\" TEXT NOT NULL);";
    db.Database.ExecuteSqlRaw(seedState);
    var seededVersion = db.Database
        .SqlQueryRaw<int>("SELECT COALESCE(MAX(\"Version\"), 0) AS \"Value\" FROM \"SeedState\"")
        .FirstOrDefault();
    if (seededVersion < Seed.Version)
    {
        db.Database.EnsureDeleted();
        db.Database.EnsureCreated();
        db.Database.ExecuteSqlRaw(seedState);
        db.Database.ExecuteSqlRaw(
            "INSERT INTO \"SeedState\" (\"Id\", \"Version\", \"AppliedAt\") VALUES (1, {0}, {1});",
            Seed.Version, DateTime.UtcNow.ToString("o"));
    }
    // EnsureCreated only builds missing tables on a fresh database; add later tables explicitly.
    db.Database.ExecuteSqlRaw(
        "CREATE TABLE IF NOT EXISTS \"NotificationReads\" (\"Id\" INTEGER NOT NULL CONSTRAINT \"PK_NotificationReads\" PRIMARY KEY AUTOINCREMENT, \"UserId\" INTEGER NOT NULL, \"NotificationKey\" TEXT NOT NULL, \"ReadAt\" TEXT NOT NULL);");
    db.Database.ExecuteSqlRaw(
        "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_NotificationReads_UserId_NotificationKey\" ON \"NotificationReads\" (\"UserId\", \"NotificationKey\");");
    db.Database.ExecuteSqlRaw(
        "CREATE TABLE IF NOT EXISTS \"SavedViews\" (\"Id\" INTEGER NOT NULL CONSTRAINT \"PK_SavedViews\" PRIMARY KEY AUTOINCREMENT, \"UserId\" INTEGER NOT NULL, \"TenantId\" INTEGER NOT NULL, \"Name\" TEXT NOT NULL, \"Query\" TEXT NOT NULL, \"CreatedAt\" TEXT NOT NULL);");
    db.Database.ExecuteSqlRaw(
        "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_SavedViews_UserId_Name\" ON \"SavedViews\" (\"UserId\", \"Name\");");
    db.Database.ExecuteSqlRaw(
        "CREATE TABLE IF NOT EXISTS \"RequestComments\" (\"Id\" INTEGER NOT NULL CONSTRAINT \"PK_RequestComments\" PRIMARY KEY AUTOINCREMENT, \"RequestId\" INTEGER NOT NULL, \"TenantId\" INTEGER NOT NULL, \"ParentId\" INTEGER NULL, \"AuthorId\" INTEGER NOT NULL, \"AuthorNameAr\" TEXT NOT NULL, \"AuthorNameEn\" TEXT NOT NULL, \"AuthorRole\" TEXT NOT NULL, \"Body\" TEXT NOT NULL, \"CreatedAt\" TEXT NOT NULL);");
    db.Database.ExecuteSqlRaw(
        "CREATE INDEX IF NOT EXISTS \"IX_RequestComments_RequestId_ParentId\" ON \"RequestComments\" (\"RequestId\", \"ParentId\");");
    Seed.Run(db);
}

app.Run();
