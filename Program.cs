using System.Text.Json;
using Microsoft.Extensions.FileProviders;
using PrismPages.Api.Data;
using PrismPages.Api.Models;
using PrismPages.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.WebHost.UseUrls("http://localhost:5000");

builder.Services.AddSingleton<StoreService>();
builder.Services.AddSingleton<AuthTokenService>();
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
});

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod());
});

var app = builder.Build();
app.UseCors();

// Serve the 5-page frontend directly from the project root directory
var frontendRoot = Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, ".."));
if (Directory.Exists(frontendRoot))
{
    var fileProvider = new PhysicalFileProvider(frontendRoot);
    app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = fileProvider });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = fileProvider });
}

var promoRates = new Dictionary<string, decimal>(StringComparer.OrdinalIgnoreCase)
{
    ["PRISM20"] = 0.20m,
    ["READ10"] = 0.10m
};

static decimal GetFormatPrice(decimal basePrice, string format) => format switch
{
    "eBook" => Math.Round(basePrice * 0.80m, 0, MidpointRounding.AwayFromZero),
    "Audiobook" => Math.Round(basePrice * 0.90m, 0, MidpointRounding.AwayFromZero),
    _ => basePrice
};

/* ==================== Health Check ==================== */
app.MapGet("/api/health", async (StoreService store) =>
{
    var summary = await store.ReadAsync(db => new
    {
        status = "ok",
        books = db.Books.Count,
        users = db.Users.Count,
        orders = db.Orders.Count,
        subscribers = db.NewsletterEmails.Count
    });
    return Results.Ok(summary);
});

/* ==================== Books Endpoints ==================== */
app.MapGet("/api/books", async (
    StoreService store,
    string? category,
    string? format,
    decimal? maxPrice,
    double? minRating,
    bool? inStock,
    bool? discounts,
    string? author,
    string? search,
    string? sort) =>
{
    var books = await store.ReadAsync(db =>
    {
        IEnumerable<Book> query = db.Books;

        if (!string.IsNullOrWhiteSpace(category) && !category.Equals("all", StringComparison.OrdinalIgnoreCase))
            query = query.Where(b => b.Category.Equals(category, StringComparison.OrdinalIgnoreCase));

        if (!string.IsNullOrWhiteSpace(format) && !format.Equals("all", StringComparison.OrdinalIgnoreCase))
            query = query.Where(b => b.Formats.Any(f => f.Equals(format, StringComparison.OrdinalIgnoreCase)));

        if (maxPrice.HasValue)
            query = query.Where(b => b.Price <= maxPrice.Value);

        if (minRating.HasValue)
            query = query.Where(b => b.Rating >= minRating.Value);

        if (inStock == true)
            query = query.Where(b => b.InStock);

        if (discounts == true)
            query = query.Where(b => b.OldPrice.HasValue && b.OldPrice > b.Price);

        if (!string.IsNullOrWhiteSpace(author))
            query = query.Where(b => b.Author.Equals(author, StringComparison.OrdinalIgnoreCase));

        if (!string.IsNullOrWhiteSpace(search))
        {
            var q = search.Trim();
            query = query.Where(b =>
                b.Title.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                b.Author.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                b.CategoryLabel.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                b.Description.Contains(q, StringComparison.OrdinalIgnoreCase));
        }

        query = sort switch
        {
            "rating" => query.OrderByDescending(b => b.Rating),
            "price-asc" => query.OrderBy(b => b.Price),
            "price-desc" => query.OrderByDescending(b => b.Price),
            "newest" => query.OrderByDescending(b => b.Year),
            _ => query.OrderByDescending(b => b.Featured).ThenByDescending(b => b.ReviewsCount)
        };

        return query.ToList();
    });

    return Results.Ok(books);
});

app.MapGet("/api/books/{id:int}", async (int id, StoreService store) =>
{
    var book = await store.ReadAsync(db => db.Books.FirstOrDefault(b => b.Id == id));
    return book is null ? Results.NotFound(new { error = "Book not found" }) : Results.Ok(book);
});

app.MapPost("/api/books/{id:int}/reviews", async (int id, ReviewCreateRequest req, StoreService store) =>
{
    if (string.IsNullOrWhiteSpace(req.User) || string.IsNullOrWhiteSpace(req.Comment))
        return Results.BadRequest(new { error = "Name and review comment are required" });

    var rating = Math.Clamp(req.Rating, 1, 5);

    var result = await store.WriteAsync<(Book? Book, BookReview? Review)>(db =>
    {
        var book = db.Books.FirstOrDefault(b => b.Id == id);
        if (book is null) return (null, null);

        var review = new BookReview
        {
            User = req.User.Trim(),
            Rating = rating,
            Date = DateTime.UtcNow.ToString("yyyy-MM-dd"),
            Comment = req.Comment.Trim()
        };

        book.Reviews.Insert(0, review);
        book.ReviewsCount += 1;

        var sum = book.Reviews.Sum(r => r.Rating);
        var avg = (book.Rating * 3 + sum) / (3 + book.Reviews.Count);
        book.Rating = Math.Round(avg, 1);

        return (book, review);
    });

    return result.Book is null
        ? Results.NotFound(new { error = "Book not found" })
        : Results.Created($"/api/books/{id}", new { book = result.Book, review = result.Review });
});

/* ==================== Auth Endpoints ==================== */
app.MapPost("/api/auth/register", async (RegisterRequest req, StoreService store, AuthTokenService tokens) =>
{
    if (string.IsNullOrWhiteSpace(req.Name) || string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.Password) || req.Password.Length < 6)
        return Results.BadRequest(new { error = "Name, valid email, and password (min 6 chars) are required" });

    var email = req.Email.Trim().ToLowerInvariant();
    var (hash, salt) = AuthTokenService.HashPassword(req.Password);

    var created = await store.WriteAsync<UserAccount?>(db =>
    {
        if (db.Users.Any(u => u.Email.Equals(email, StringComparison.OrdinalIgnoreCase)))
            return null;

        var account = new UserAccount
        {
            Id = "usr_" + Guid.NewGuid().ToString("N")[..10],
            Name = req.Name.Trim(),
            Email = email,
            PasswordHash = hash,
            PasswordSalt = salt,
            CreatedAtUtc = DateTime.UtcNow
        };
        db.Users.Add(account);
        return account;
    });

    if (created is null)
        return Results.Conflict(new { error = "An account with this email already exists" });

    var token = tokens.CreateToken(created.Id, created.Email, created.Name);
    return Results.Created("/api/auth/me", new AuthResponse(created.Id, created.Name, created.Email, token));
});

app.MapPost("/api/auth/login", async (LoginRequest req, StoreService store, AuthTokenService tokens) =>
{
    if (string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.Password))
        return Results.BadRequest(new { error = "Email and password are required" });

    var email = req.Email.Trim().ToLowerInvariant();
    var account = await store.ReadAsync(db =>
        db.Users.FirstOrDefault(u => u.Email.Equals(email, StringComparison.OrdinalIgnoreCase)));

    if (account is null || !AuthTokenService.VerifyPassword(req.Password, account.PasswordHash, account.PasswordSalt))
        return Results.Json(new { error = "Invalid email or password" }, statusCode: 401);

    var token = tokens.CreateToken(account.Id, account.Email, account.Name);
    return Results.Ok(new AuthResponse(account.Id, account.Name, account.Email, token));
});

app.MapGet("/api/auth/me", (HttpRequest request, AuthTokenService tokens) =>
{
    var claims = tokens.ValidateToken(request.Headers.Authorization);
    if (claims is null) return Results.Unauthorized();
    return Results.Ok(new { id = claims.UserId, name = claims.Name, email = claims.Email });
});

/* ==================== Orders Endpoints ==================== */
app.MapPost("/api/orders", async (CreateOrderRequest req, HttpRequest httpReq, StoreService store, AuthTokenService tokens) =>
{
    if (req.Items is null || req.Items.Count == 0)
        return Results.BadRequest(new { error = "Order must contain at least one item" });

    if (req.Customer is null || string.IsNullOrWhiteSpace(req.Customer.Name) || string.IsNullOrWhiteSpace(req.Customer.Address))
        return Results.BadRequest(new { error = "Customer name and shipping address are required" });

    var claims = tokens.ValidateToken(httpReq.Headers.Authorization);

    var outcome = await store.WriteAsync<(OrderRecord? Order, string? Error)>(db =>
    {
        var orderItems = new List<OrderItemRecord>();
        decimal subtotal = 0;

        foreach (var item in req.Items)
        {
            if (item.Qty <= 0) return (null, "Item quantity must be at least 1");

            var book = db.Books.FirstOrDefault(b => b.Id == item.BookId);
            if (book is null) return (null, $"Book #{item.BookId} not found");
            if (!book.InStock) return (null, $"'{book.Title}' is currently out of stock");

            var chosenFormat = book.Formats.Contains(item.Format) ? item.Format : book.Formats[0];
            var unitPrice = GetFormatPrice(book.Price, chosenFormat);
            subtotal += unitPrice * item.Qty;

            orderItems.Add(new OrderItemRecord
            {
                BookId = book.Id,
                Title = book.Title,
                Format = chosenFormat,
                Qty = item.Qty,
                UnitPrice = unitPrice
            });
        }

        decimal discountRate = 0;
        if (!string.IsNullOrWhiteSpace(req.PromoCode) && promoRates.TryGetValue(req.PromoCode.Trim(), out var rate))
            discountRate = rate;

        var discount = Math.Round(subtotal * discountRate, 0, MidpointRounding.AwayFromZero);
        var afterDiscount = subtotal - discount;
        var hasPhysical = orderItems.Any(i => i.Format == "Hardcover");
        var shipping = (!hasPhysical || afterDiscount >= 50m) ? 0m : 6m;

        var order = new OrderRecord
        {
            OrderId = "PRM-" + Random.Shared.Next(100000, 999999),
            UserId = claims?.UserId,
            CreatedAt = DateTime.UtcNow.ToString("MMM dd, yyyy"),
            Status = "Processing",
            Customer = new CustomerInfo
            {
                Name = req.Customer.Name.Trim(),
                Phone = req.Customer.Phone.Trim(),
                City = req.Customer.City.Trim(),
                Address = req.Customer.Address.Trim()
            },
            PaymentMethod = string.IsNullOrWhiteSpace(req.PaymentMethod) ? "Credit / Debit Card" : req.PaymentMethod.Trim(),
            Items = orderItems,
            Totals = new OrderTotals
            {
                Subtotal = subtotal,
                Discount = discount,
                Shipping = shipping,
                Total = afterDiscount + shipping
            }
        };

        db.Orders.Insert(0, order);
        return (order, null);
    });

    if (outcome.Error is not null)
        return Results.BadRequest(new { error = outcome.Error });

    return Results.Created($"/api/orders/{outcome.Order!.OrderId}", outcome.Order);
});

app.MapGet("/api/orders", async (HttpRequest httpReq, StoreService store, AuthTokenService tokens) =>
{
    var claims = tokens.ValidateToken(httpReq.Headers.Authorization);
    var orders = await store.ReadAsync(db =>
    {
        if (claims is not null)
            return db.Orders.Where(o => o.UserId == claims.UserId || o.UserId is null).ToList();
        return db.Orders.Where(o => o.UserId is null).ToList();
    });
    return Results.Ok(orders);
});

/* ==================== Newsletter & Contact ==================== */
app.MapPost("/api/newsletter", async (NewsletterRequest req, StoreService store) =>
{
    if (string.IsNullOrWhiteSpace(req.Email) || !req.Email.Contains('@'))
        return Results.BadRequest(new { error = "Valid email address is required" });

    var email = req.Email.Trim().ToLowerInvariant();
    await store.WriteAsync(db =>
    {
        if (!db.NewsletterEmails.Contains(email))
            db.NewsletterEmails.Add(email);
        return true;
    });

    return Results.Ok(new { ok = true, email });
});

app.MapPost("/api/contact", async (ContactRequest req, StoreService store) =>
{
    if (string.IsNullOrWhiteSpace(req.Name) || string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.Message))
        return Results.BadRequest(new { error = "Name, email, and message are required" });

    var saved = await store.WriteAsync(db =>
    {
        var msg = new ContactMessageRecord
        {
            Id = "MSG-" + Random.Shared.Next(10000, 99999),
            Name = req.Name.Trim(),
            Email = req.Email.Trim(),
            Topic = string.IsNullOrWhiteSpace(req.Topic) ? "General" : req.Topic.Trim(),
            Message = req.Message.Trim(),
            CreatedAtUtc = DateTime.UtcNow
        };
        db.ContactMessages.Insert(0, msg);
        return msg;
    });

    return Results.Created($"/api/contact/{saved.Id}", saved);
});

app.Run();
