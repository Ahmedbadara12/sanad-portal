using Sanad.Api.Auth;
using Sanad.Api.Domain;

namespace Sanad.Api.Data;

public static class Seed
{
    /// <summary>
    /// Bumped whenever the demo content changes shape. A database seeded by an older version is
    /// rebuilt on boot, so the append-only timeline and audit log never carry a previous seed's
    /// entries. Raising this number is the whole reset procedure.
    /// </summary>
    public const int Version = 2;

    private static readonly (string Code, string[] Ar, string[] En)[] Catalog =
    [
        ("LICENSE_RENEWAL",
            ["تجديد رخصة نشاط تجاري — محل الأمانة للأدوات المنزلية", "تجديد رخصة إعلان لواجهة المقهى", "تجديد رخصة مهنة — عيادة النور للأسنان", "تجديد رخصة نشاط تجاري — مكتبة المعرفة"],
            ["Commercial licence renewal — Al-Amana hardware store", "Cafe shopfront advertising permit renewal", "Professional licence renewal — Al-Nour dental clinic", "Commercial licence renewal — Al-Maarefa bookshop"]),
        ("HR_LEAVE",
            ["طلب إجازة سنوية — ١٢ يومًا", "طلب إجازة مرضية مع تقرير طبي", "طلب إجازة بدون راتب — ٣ أسابيع", "طلب إجازة اضطرارية ليومين"],
            ["Annual leave request — 12 days", "Sick leave request with medical report", "Unpaid leave request — 3 weeks", "Emergency leave request — 2 days"]),
        ("CLAIM",
            ["مطالبة بمصاريف انتقالات شهر نوفمبر", "مطالبة بتعويض أضرار حادث مروري", "مطالبة بمصاريف تدريب خارجي", "مطالبة بمصاريف ضيافة اجتماع اللجنة"],
            ["November travel expense claim", "Traffic accident compensation claim", "External training expense claim", "Committee meeting hospitality claim"]),
        ("ATTESTATION",
            ["تصديق عقد إيجار سكني", "تصديق شهادة خبرة", "تصديق توكيل رسمي", "تصديق عقد عمل"],
            ["Residential lease attestation", "Experience certificate attestation", "Power of attorney attestation", "Employment contract attestation"]),
        ("MAINTENANCE",
            ["صيانة مكيفات الدور الثالث", "إصلاح تسريب مياه في المبنى الإداري", "صيانة مصعد المبنى الرئيسي", "استبدال إنارة ممر الطابق الأرضي"],
            ["Third floor air conditioning maintenance", "Water leak repair in the admin building", "Main lift servicing", "Ground floor corridor lighting replacement"])
    ];

    private static readonly string[] DescriptionsAr =
    [
        "أرجو التكرم بالموافقة على الطلب المرفق، وقد أُرفقت المستندات المطلوبة كاملة.",
        "تم استيفاء كافة الشروط المطلوبة، وأرفق تقرير المعاينة مع الطلب.",
        "الطلب مستعجل نظرًا لقرب انتهاء المدة النظامية، وأرجو سرعة الاعتماد.",
        "تم التواصل مع الجهة المختصة مسبقًا وتأكيد توفر المتطلبات."
    ];

    private static readonly string[] DescriptionsEn =
    [
        "Requesting approval for the attached submission; all required documents are included.",
        "All required conditions are met, and the inspection report is attached.",
        "This request is time-sensitive as the statutory deadline is approaching.",
        "The relevant department was contacted in advance and confirmed the requirements."
    ];

    public static void Run(AppDbContext db)
    {
        if (db.Tenants.Any()) return;

        var tenants = new List<Tenant>
        {
            new() { Slug = "municipality", NameAr = "أمانة منطقة القاهرة", NameEn = "Cairo Municipality Authority", Accent = "teal" },
            new() { Slug = "health", NameAr = "مستشفى النيل التخصصي", NameEn = "Nile Specialist Hospital", Accent = "indigo" },
            new() { Slug = "housing", NameAr = "هيئة الإسكان والتعمير", NameEn = "Housing & Development Authority", Accent = "amber" }
        };
        db.Tenants.AddRange(tenants);
        db.SaveChanges();

        var password = PasswordHasher.Hash("Sanad!2026");
        var users = new List<User>
        {
            new() { Email = "ahmed@sanad.demo", FullNameAr = "أحمد بدر", FullNameEn = "Ahmed Badr", PasswordHash = password, Role = "Requester", TenantId = tenants[0].Id },
            new() { Email = "sara@sanad.demo", FullNameAr = "سارة المصري", FullNameEn = "Sara Al-Masri", PasswordHash = password, Role = "Officer", TenantId = tenants[0].Id },
            new() { Email = "admin@sanad.demo", FullNameAr = "منال عبد الرحمن", FullNameEn = "Manal Abdelrahman", PasswordHash = password, Role = "Admin", TenantId = tenants[0].Id },
            new() { Email = "mona@sanad.demo", FullNameAr = "منى شعبان", FullNameEn = "Mona Shaaban", PasswordHash = password, Role = "Requester", TenantId = tenants[1].Id },
            new() { Email = "khaled@sanad.demo", FullNameAr = "خالد فتحي", FullNameEn = "Khaled Fathy", PasswordHash = password, Role = "Officer", TenantId = tenants[1].Id },
            new() { Email = "hoda@sanad.demo", FullNameAr = "هدى كامل", FullNameEn = "Hoda Kamel", PasswordHash = password, Role = "Requester", TenantId = tenants[2].Id },
            new() { Email = "tarek@sanad.demo", FullNameAr = "طارق سليم", FullNameEn = "Tarek Selim", PasswordHash = password, Role = "Officer", TenantId = tenants[2].Id }
        };
        db.Users.AddRange(users);
        db.SaveChanges();

        var rng = new Random(20261207);
        var now = DateTime.UtcNow;
        var counter = 0;

        foreach (var tenant in tenants)
        {
            var requesters = users.Where(u => u.TenantId == tenant.Id && u.Role == "Requester").ToList();
            var officers = users.Where(u => u.TenantId == tenant.Id && u.Role is "Officer" or "Admin").ToList();
            var count = tenant.Id == tenants[0].Id ? 46 : 24;

            for (var i = 0; i < count; i++)
            {
                counter++;
                var catalog = Catalog[rng.Next(Catalog.Length)];
                var variant = rng.Next(catalog.Ar.Length);
                var requester = requesters[rng.Next(requesters.Count)];
                var officer = officers[rng.Next(officers.Count)];
                var submittedDaysAgo = rng.Next(0, 90);
                var submittedAt = now.AddDays(-submittedDaysAgo).AddHours(-rng.Next(0, 12));
                var priority = (RequestPriority)rng.Next(0, 4);

                var roll = rng.Next(100);
                var status = roll switch
                {
                    < 8 => RequestStatus.Draft,
                    < 30 => RequestStatus.Submitted,
                    < 40 => RequestStatus.InReview,
                    < 74 => RequestStatus.Approved,
                    < 94 => RequestStatus.Rejected,
                    _ => RequestStatus.Cancelled
                };
                if (submittedDaysAgo == 0 && status == RequestStatus.Draft) status = RequestStatus.Submitted;

                var decided = status is RequestStatus.Approved or RequestStatus.Rejected;
                var decidedAt = decided ? submittedAt.AddHours(rng.Next(2, 120)) : (DateTime?)null;
                if (decidedAt > now) decidedAt = now.AddHours(-rng.Next(1, 8));

                var amount = catalog.Code is "CLAIM" or "LICENSE_RENEWAL"
                    ? (decimal?)Math.Round(rng.Next(450, 42000) / 10m, 2) * 10
                    : null;

                var entity = new ServiceRequest
                {
                    Reference = $"SND-{now.Year}-{counter:D4}",
                    TenantId = tenant.Id,
                    TypeCode = catalog.Code,
                    TitleAr = catalog.Ar[variant],
                    TitleEn = catalog.En[variant],
                    DescriptionAr = DescriptionsAr[rng.Next(DescriptionsAr.Length)],
                    DescriptionEn = DescriptionsEn[rng.Next(DescriptionsEn.Length)],
                    Status = status,
                    Priority = priority,
                    Amount = amount,
                    CreatedAt = submittedAt.AddHours(-rng.Next(1, 30)),
                    SubmittedAt = status == RequestStatus.Draft ? null : submittedAt,
                    UpdatedAt = decidedAt ?? submittedAt,
                    DueAt = status == RequestStatus.Draft ? null : submittedAt.AddDays(priority switch
                    {
                        RequestPriority.Urgent => 2, RequestPriority.High => 5, RequestPriority.Low => 20, _ => 10
                    }),
                    DecidedAt = decidedAt,
                    RequesterId = requester.Id,
                    AssigneeId = status == RequestStatus.Draft ? null : officer.Id,
                    DecisionComment = status == RequestStatus.Rejected
                        ? "المستندات المرفقة غير مكتملة، يرجى إعادة الإرسال مع صورة واضحة للهوية."
                        : status == RequestStatus.Approved ? "تم الاعتماد بعد مراجعة المستندات." : null
                };

                if (catalog.Code == "CLAIM")
                {
                    var lines = rng.Next(1, 4);
                    for (var l = 0; l < lines; l++)
                    {
                        entity.Items.Add(new RequestItem
                        {
                            DescriptionAr = l == 0 ? "انتقالات داخلية" : l == 1 ? "إقامة فندقية" : "مواد مكتبية",
                            DescriptionEn = l == 0 ? "Local transport" : l == 1 ? "Hotel accommodation" : "Office supplies",
                            Quantity = rng.Next(1, 5),
                            UnitPrice = Math.Round(rng.Next(120, 3800) / 10m, 2) * 10
                        });
                    }
                }

                entity.Events.Add(new RequestEvent
                {
                    Type = status == RequestStatus.Draft ? "draft_created" : "submitted",
                    ActorNameAr = requester.FullNameAr, ActorNameEn = requester.FullNameEn,
                    NoteAr = "تم إنشاء الطلب.", NoteEn = "Request created.", CreatedAt = entity.CreatedAt
                });
                if (status != RequestStatus.Draft)
                    entity.Events.Add(new RequestEvent
                    {
                        Type = "submitted", ActorNameAr = requester.FullNameAr, ActorNameEn = requester.FullNameEn,
                        NoteAr = "تم إرسال الطلب للاعتماد.", NoteEn = "Submitted for approval.", CreatedAt = submittedAt
                    });
                if (status == RequestStatus.InReview)
                    entity.Events.Add(new RequestEvent
                    {
                        Type = "in_review", ActorNameAr = officer.FullNameAr, ActorNameEn = officer.FullNameEn,
                        NoteAr = "الطلب قيد المراجعة.", NoteEn = "Under review.", CreatedAt = submittedAt.AddHours(4)
                    });
                if (decided && decidedAt is not null)
                    entity.Events.Add(new RequestEvent
                    {
                        Type = status == RequestStatus.Approved ? "approved" : "rejected",
                        ActorNameAr = officer.FullNameAr, ActorNameEn = officer.FullNameEn,
                        NoteAr = entity.DecisionComment, NoteEn = entity.DecisionComment, CreatedAt = decidedAt.Value
                    });
                if (status == RequestStatus.Cancelled)
                    entity.Events.Add(new RequestEvent
                    {
                        Type = "cancelled", ActorNameAr = requester.FullNameAr, ActorNameEn = requester.FullNameEn,
                        NoteAr = "تم إلغاء الطلب من مقدمه.", NoteEn = "Cancelled by the requester.", CreatedAt = submittedAt.AddHours(6)
                    });

                // A short, realistic conversation so the detail page reads like a working desk.
                var thread = new List<(string Body, bool FromOfficer, int HoursLater)>();
                if (status == RequestStatus.InReview)
                    thread.Add(("تم استلام الطلب، وسيتم التحقق من المستندات المرفقة وإفادتكم خلال يومي عمل.", true, 5));
                if (status == RequestStatus.Approved)
                {
                    thread.Add(("تم التحقق من المستندات وتطابقها مع المتطلبات، والطلب في طور الاعتماد النهائي.", true, 6));
                    thread.Add(("مرفق ما يثبت سداد الرسوم المقررة، وأي مستند إضافي تحتاجونه أرسله فورًا.", false, 9));
                    thread.Add(("شكرًا لسرعة الاستجابة، وسننتظر إشعار الاعتماد.", false, 13));
                }
                if (status == RequestStatus.Rejected)
                {
                    thread.Add(("المستندات المرفقة غير مكتملة، يرجى إعادة الإرسال مع صورة واضحة للهوية.", true, 7));
                    thread.Add(("تم إعادة إرسال المستندات المطلوبة بصورة أوضح.", false, 11));
                }
                foreach (var (body, fromOfficer, hoursLater) in thread)
                {
                    var author = fromOfficer ? officer : requester;
                    entity.Comments.Add(new RequestComment
                    {
                        TenantId = tenant.Id,
                        AuthorId = author.Id,
                        AuthorNameAr = author.FullNameAr,
                        AuthorNameEn = author.FullNameEn,
                        AuthorRole = fromOfficer ? "Officer" : "Requester",
                        Body = body,
                        CreatedAt = (entity.SubmittedAt ?? entity.CreatedAt).AddHours(hoursLater)
                    });
                }

                db.Requests.Add(entity);
            }
        }

        db.SaveChanges();
    }
}
