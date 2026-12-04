using System.Text.Json.Serialization;

namespace PrismPages.Api.Models;

public sealed class StoreDatabase
{
    public List<Book> Books { get; set; } = new();
    public List<UserAccount> Users { get; set; } = new();
    public List<OrderRecord> Orders { get; set; } = new();
    public List<string> NewsletterEmails { get; set; } = new();
    public List<ContactMessageRecord> ContactMessages { get; set; } = new();
}

public sealed class Book
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Author { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string CategoryLabel { get; set; } = string.Empty;
    public decimal Price { get; set; }
    public decimal? OldPrice { get; set; }
    public double Rating { get; set; }
    public int ReviewsCount { get; set; }
    public int Pages { get; set; }
    public int Year { get; set; }
    public string Publisher { get; set; } = string.Empty;
    public string Isbn { get; set; } = string.Empty;
    public string? Tag { get; set; }
    public bool InStock { get; set; }
    public bool Featured { get; set; }
    public List<string> Formats { get; set; } = new();
    public string CoverImage { get; set; } = string.Empty;
    public string Gradient { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string SampleText { get; set; } = string.Empty;
    public List<BookReview> Reviews { get; set; } = new();
}

public sealed class BookReview
{
    public string User { get; set; } = string.Empty;
    public int Rating { get; set; }
    public string Date { get; set; } = string.Empty;
    public string Comment { get; set; } = string.Empty;
}

public sealed class UserAccount
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string PasswordSalt { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
}

public sealed class OrderRecord
{
    public string OrderId { get; set; } = string.Empty;
    public string? UserId { get; set; }
    public string CreatedAt { get; set; } = string.Empty;
    public string Status { get; set; } = "Processing";
    public CustomerInfo Customer { get; set; } = new();
    public string PaymentMethod { get; set; } = string.Empty;
    public List<OrderItemRecord> Items { get; set; } = new();
    public OrderTotals Totals { get; set; } = new();
}

public sealed class CustomerInfo
{
    public string Name { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
}

public sealed class OrderItemRecord
{
    public int BookId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Format { get; set; } = string.Empty;
    public int Qty { get; set; }
    public decimal UnitPrice { get; set; }
}

public sealed class OrderTotals
{
    public decimal Subtotal { get; set; }
    public decimal Discount { get; set; }
    public decimal Shipping { get; set; }
    public decimal Total { get; set; }
}

public sealed class ContactMessageRecord
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Topic { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
}

/* Request / Response DTOs */
public sealed record ReviewCreateRequest(string User, int Rating, string Comment);
public sealed record LoginRequest(string Email, string Password);
public sealed record RegisterRequest(string Name, string Email, string Password);
public sealed record AuthResponse(string Id, string Name, string Email, string Token);
public sealed record NewsletterRequest(string Email);
public sealed record ContactRequest(string Name, string Email, string Topic, string Message);
public sealed record CreateOrderRequest(
    CustomerInfo Customer,
    string PaymentMethod,
    List<CreateOrderItem> Items,
    string? PromoCode
);
public sealed record CreateOrderItem(int BookId, string Format, int Qty);
