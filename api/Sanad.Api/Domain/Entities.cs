namespace Sanad.Api.Domain;

public enum RequestStatus { Draft, Submitted, InReview, Approved, Rejected, Cancelled }
public enum RequestPriority { Low, Normal, High, Urgent }

public class Tenant
{
    public int Id { get; set; }
    public string Slug { get; set; } = "";
    public string NameAr { get; set; } = "";
    public string NameEn { get; set; } = "";
    public string Accent { get; set; } = "teal";
}

public class User
{
    public int Id { get; set; }
    public string Email { get; set; } = "";
    public string FullNameAr { get; set; } = "";
    public string FullNameEn { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string Role { get; set; } = "Requester";
    public int TenantId { get; set; }
    public Tenant? Tenant { get; set; }
    public bool IsActive { get; set; } = true;
}

public class ServiceRequest
{
    public int Id { get; set; }
    public string Reference { get; set; } = "";
    public int TenantId { get; set; }
    public Tenant? Tenant { get; set; }
    public string TypeCode { get; set; } = "";
    public string TitleAr { get; set; } = "";
    public string TitleEn { get; set; } = "";
    public string DescriptionAr { get; set; } = "";
    public string DescriptionEn { get; set; } = "";
    public RequestStatus Status { get; set; } = RequestStatus.Draft;
    public RequestPriority Priority { get; set; } = RequestPriority.Normal;
    public decimal? Amount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? SubmittedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? DueAt { get; set; }
    public DateTime? DecidedAt { get; set; }
    public int RequesterId { get; set; }
    public User? Requester { get; set; }
    public int? AssigneeId { get; set; }
    public User? Assignee { get; set; }
    public string? DecisionComment { get; set; }
    public List<RequestItem> Items { get; set; } = new();
    public List<RequestAttachment> Attachments { get; set; } = new();
    public List<RequestEvent> Events { get; set; } = new();
    public List<RequestComment> Comments { get; set; } = new();
}

public class RequestComment
{
    public int Id { get; set; }
    public int RequestId { get; set; }
    public int TenantId { get; set; }
    public int? ParentId { get; set; }
    public int AuthorId { get; set; }
    public string AuthorNameAr { get; set; } = "";
    public string AuthorNameEn { get; set; } = "";
    public string AuthorRole { get; set; } = "Requester";
    public string Body { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}

public class RequestItem
{
    public int Id { get; set; }
    public int RequestId { get; set; }
    public string DescriptionAr { get; set; } = "";
    public string DescriptionEn { get; set; } = "";
    public int Quantity { get; set; } = 1;
    public decimal UnitPrice { get; set; }
}

public class RequestAttachment
{
    public int Id { get; set; }
    public int RequestId { get; set; }
    public string FileName { get; set; } = "";
    public string ContentType { get; set; } = "application/octet-stream";
    public long SizeBytes { get; set; }
    public string StoragePath { get; set; } = "";
    public DateTime UploadedAt { get; set; }
}

public class RequestEvent
{
    public int Id { get; set; }
    public int RequestId { get; set; }
    public string Type { get; set; } = "";
    public string ActorNameAr { get; set; } = "";
    public string ActorNameEn { get; set; } = "";
    public string? NoteAr { get; set; }
    public string? NoteEn { get; set; }
    public DateTime CreatedAt { get; set; }
}

/// <summary>A filter set a person named, so they can come back to the same list.</summary>
public class SavedView
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int TenantId { get; set; }
    public string Name { get; set; } = "";
    public string Query { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}

/// <summary>Per-user read marker for a derived notification (keyed by the event it comes from).</summary>
public class NotificationRead
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string NotificationKey { get; set; } = "";
    public DateTime ReadAt { get; set; }
}

public class RefreshToken
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string TokenHash { get; set; } = "";
    public DateTime ExpiresAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    public string? ReplacedByHash { get; set; }
}
