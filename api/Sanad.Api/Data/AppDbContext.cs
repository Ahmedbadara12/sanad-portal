using Microsoft.EntityFrameworkCore;
using Sanad.Api.Domain;

namespace Sanad.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Tenant> Tenants => Set<Tenant>();
    public DbSet<User> Users => Set<User>();
    public DbSet<ServiceRequest> Requests => Set<ServiceRequest>();
    public DbSet<RequestItem> RequestItems => Set<RequestItem>();
    public DbSet<RequestAttachment> RequestAttachments => Set<RequestAttachment>();
    public DbSet<RequestEvent> RequestEvents => Set<RequestEvent>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<NotificationRead> NotificationReads => Set<NotificationRead>();
    public DbSet<SavedView> SavedViews => Set<SavedView>();
    public DbSet<RequestComment> RequestComments => Set<RequestComment>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Tenant>().HasIndex(t => t.Slug).IsUnique();
        b.Entity<User>().HasIndex(u => u.Email).IsUnique();
        b.Entity<ServiceRequest>().HasIndex(r => r.Reference).IsUnique();
        b.Entity<ServiceRequest>().HasIndex(r => new { r.TenantId, r.Status, r.SubmittedAt });
        b.Entity<RefreshToken>().HasIndex(t => t.TokenHash);
        b.Entity<NotificationRead>().HasIndex(n => new { n.UserId, n.NotificationKey }).IsUnique();
        b.Entity<SavedView>().HasIndex(v => new { v.UserId, v.Name }).IsUnique();
        b.Entity<RequestComment>().HasIndex(c => new { c.RequestId, c.ParentId });

        b.Entity<ServiceRequest>()
            .HasMany(r => r.Items).WithOne().HasForeignKey(i => i.RequestId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<ServiceRequest>()
            .HasMany(r => r.Attachments).WithOne().HasForeignKey(a => a.RequestId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<ServiceRequest>()
            .HasMany(r => r.Events).WithOne().HasForeignKey(e => e.RequestId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<ServiceRequest>()
            .HasOne(r => r.Requester).WithMany().HasForeignKey(r => r.RequesterId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<ServiceRequest>()
            .HasOne(r => r.Assignee).WithMany().HasForeignKey(r => r.AssigneeId).OnDelete(DeleteBehavior.Restrict);

        // SQLite stores enums as ints; keep status/priority readable in the API layer only.
        b.Entity<ServiceRequest>().Property(r => r.Amount).HasPrecision(12, 2);
    }
}
