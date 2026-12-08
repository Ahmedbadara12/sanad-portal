namespace Sanad.Api.Contracts;

public record TenantDto(int Id, string Slug, string NameAr, string NameEn);

public record UserDto(int Id, string Email, string FullNameAr, string FullNameEn, string Role, TenantDto Tenant);

public record AuthResponse(string AccessToken, string RefreshToken, int ExpiresIn, UserDto User);

public record LoginBody(string Email, string Password);

public record RefreshBody(string RefreshToken);

public record RequestItemDto(int Id, string DescriptionAr, string DescriptionEn, int Quantity, decimal UnitPrice);

public record AttachmentDto(int Id, string FileName, string ContentType, long SizeBytes, DateTime UploadedAt);

public record TimelineEventDto(int Id, string Type, string ActorNameAr, string ActorNameEn, string? NoteAr, string? NoteEn, DateTime CreatedAt);

public record RequestSummaryDto(
    int Id, string Reference, string TypeCode, string TitleAr, string TitleEn,
    string Status, string Priority, decimal? Amount,
    DateTime CreatedAt, DateTime? SubmittedAt, DateTime? DueAt, DateTime? DecidedAt,
    string RequesterNameAr, string RequesterNameEn, string? AssigneeNameAr, string? AssigneeNameEn);

public record RequestDetailDto(
    int Id, string Reference, string TypeCode, string TitleAr, string TitleEn,
    string DescriptionAr, string DescriptionEn, string Status, string Priority, decimal? Amount,
    DateTime CreatedAt, DateTime? SubmittedAt, DateTime? DueAt, DateTime? DecidedAt,
    string RequesterNameAr, string RequesterNameEn, string? AssigneeNameAr, string? AssigneeNameEn,
    string? DecisionComment, List<RequestItemDto> Items, List<AttachmentDto> Attachments, List<TimelineEventDto> Events);

public record ItemBody(string DescriptionAr, string DescriptionEn, int Quantity, decimal UnitPrice);

public record CreateRequestBody(
    string TypeCode, string TitleAr, string TitleEn, string DescriptionAr, string DescriptionEn,
    string Priority, decimal? Amount, List<ItemBody>? Items, bool Submit);

public record DecisionBody(string Decision, string? Comment);

public record RequestTypeDto(string Code, string NameAr, string NameEn, bool RequiresAmount, bool RequiresItems, string DescriptionAr, string DescriptionEn);

public record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total, int TotalPages);

public record StatusCountDto(string Status, int Count);

public record DashboardSummaryDto(
    int Total, int Open, int AwaitingDecision, int DecidedToday, int BreachingSla,
    double AvgDecisionHours, List<StatusCountDto> ByStatus, List<StatusCountDto> ByPriority);

public record ThroughputPointDto(string Date, int Created, int Decided);

public record UpdateProfileBody(string FullNameAr, string FullNameEn);
public record ChangePasswordBody(string CurrentPassword, string NewPassword);

public record UserRowDto(int Id, string Email, string FullNameAr, string FullNameEn, string Role, bool IsActive);
public record UserCountsDto(int Total, int Active, int Requesters, int Officers, int Admins);
public record UsersPageDto(
    IReadOnlyList<UserRowDto> Items, int Page, int PageSize, int Total, int TotalPages,
    UserCountsDto Counts, string ViewerRole);

public record AuditRowDto(
    int Id, DateTime At, string Type, string Reference, int RequestId,
    string TitleAr, string TitleEn, string ActorAr, string ActorEn, string? NoteAr, string? NoteEn);

public record AuditPageDto(
    IReadOnlyList<AuditRowDto> Items, int Page, int PageSize, int Total, int TotalPages,
    List<StatusCountDto> ByType);

public record RequesterCountDto(string NameAr, string NameEn, int Count);

public record ReportDto(
    string From, string To, int Total, int Decided, int Approved, int Rejected, double ApprovalRate,
    double AvgDecisionHours, double MedianDecisionHours, decimal Amount,
    List<StatusCountDto> ByStatus, List<StatusCountDto> ByPriority, List<StatusCountDto> ByType,
    List<RequesterCountDto> TopRequesters, List<DailyVolumeDto> DailyVolume);

/// <summary>One day of the window: how many requests came in, and how many decisions landed.</summary>
public record DailyVolumeDto(string Date, int Submitted, int Decided);

public record BulkSkipDto(int Id, string Reason);
public record BulkResultDto(List<int> Applied, List<BulkSkipDto> Skipped);
public record SavedViewDto(int Id, string Name, string Query, DateTime CreatedAt);

public record CommentDto(
    int Id,
    int RequestId,
    int? ParentId,
    int AuthorId,
    string AuthorNameAr,
    string AuthorNameEn,
    string AuthorRole,
    string Body,
    DateTime CreatedAt,
    bool CanDelete);
