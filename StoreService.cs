using System.Text.Json;
using PrismPages.Api.Models;

namespace PrismPages.Api.Data;

public sealed class StoreService
{
    private readonly string _dbFilePath;
    private readonly SemaphoreSlim _lock = new(1, 1);
    private readonly JsonSerializerOptions _jsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true
    };

    private StoreDatabase? _cache;

    public StoreService(IWebHostEnvironment env)
    {
        var dataDir = Path.Combine(env.ContentRootPath, "data");
        Directory.CreateDirectory(dataDir);
        _dbFilePath = Path.Combine(dataDir, "store.json");
    }

    public async Task<T> ReadAsync<T>(Func<StoreDatabase, T> reader)
    {
        await _lock.WaitAsync();
        try
        {
            var db = await LoadOrSeedUnlockedAsync();
            return reader(db);
        }
        finally
        {
            _lock.Release();
        }
    }

    public async Task<T> WriteAsync<T>(Func<StoreDatabase, T> mutator)
    {
        await _lock.WaitAsync();
        try
        {
            var db = await LoadOrSeedUnlockedAsync();
            var result = mutator(db);
            await SaveUnlockedAsync(db);
            return result;
        }
        finally
        {
            _lock.Release();
        }
    }

    private async Task<StoreDatabase> LoadOrSeedUnlockedAsync()
    {
        if (_cache is not null) return _cache;

        if (File.Exists(_dbFilePath))
        {
            var json = await File.ReadAllTextAsync(_dbFilePath);
            var parsed = JsonSerializer.Deserialize<StoreDatabase>(json, _jsonOptions);
            if (parsed is not null && parsed.Books.Count > 0)
            {
                _cache = parsed;
                return _cache;
            }
        }

        _cache = CreateSeedDatabase();
        await SaveUnlockedAsync(_cache);
        return _cache;
    }

    private async Task SaveUnlockedAsync(StoreDatabase db)
    {
        var tempFile = _dbFilePath + ".tmp";
        var json = JsonSerializer.Serialize(db, _jsonOptions);
        await File.WriteAllTextAsync(tempFile, json);
        File.Move(tempFile, _dbFilePath, overwrite: true);
    }

    private static StoreDatabase CreateSeedDatabase() => new()
    {
        Books = new List<Book>
        {
            new()
            {
                Id = 1, Title = "The Alchemist", Author = "Paulo Coelho",
                Category = "fiction", CategoryLabel = "Fiction & Lit",
                Price = 18, OldPrice = 24, Rating = 4.9, ReviewsCount = 312,
                Pages = 208, Year = 2014, Publisher = "HarperOne",
                Isbn = "9780062315007", Tag = "Bestseller", InStock = true, Featured = true,
                Formats = new() { "Hardcover", "eBook", "Audiobook" },
                CoverImage = "assets/covers/book-1.jpg",
                Gradient = "linear-gradient(135deg, #FF5A5F 0%, #FF8E53 100%)",
                Description = "A classic modern fable about a young Andalusian shepherd who travels across North Africa in search of treasure and personal purpose.",
                SampleText = "Bookstore Editorial Overview: This edition introduces readers to Santiago's journey from Spain to the Egyptian desert, highlighting themes of curiosity, resilience, and listening to one's intuition.",
                Reviews = new()
                {
                    new() { User = "Sophia Chen", Rating = 5, Date = "2026-10-12", Comment = "Timeless, uplifting, and quick to read in a single weekend." },
                    new() { User = "Liam Carter", Rating = 5, Date = "2026-09-28", Comment = "Beautiful anniversary cover and crisp print quality." }
                }
            },
            new()
            {
                Id = 2, Title = "Atomic Habits", Author = "James Clear",
                Category = "self-dev", CategoryLabel = "Self-Growth",
                Price = 22, OldPrice = 29, Rating = 4.9, ReviewsCount = 485,
                Pages = 320, Year = 2018, Publisher = "Avery",
                Isbn = "9780735211292", Tag = "Top Rated", InStock = true, Featured = true,
                Formats = new() { "Hardcover", "eBook", "Audiobook" },
                CoverImage = "assets/covers/book-2.jpg",
                Gradient = "linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)",
                Description = "A practical guide to forming lasting positive routines and breaking unproductive patterns through small daily adjustments.",
                SampleText = "Bookstore Editorial Overview: Breaks habit formation into four clear stages—cue, craving, response, and reward—offering actionable checklists for everyday life and work.",
                Reviews = new()
                {
                    new() { User = "Noah Bennett", Rating = 5, Date = "2026-11-02", Comment = "Clear frameworks that are easy to apply right away." }
                }
            },
            new()
            {
                Id = 3, Title = "Clean Code", Author = "Robert C. Martin",
                Category = "tech", CategoryLabel = "Science & Tech",
                Price = 38, OldPrice = 48, Rating = 4.8, ReviewsCount = 264,
                Pages = 464, Year = 2008, Publisher = "Prentice Hall",
                Isbn = "9780132350884", Tag = "Developer Pick", InStock = true, Featured = true,
                Formats = new() { "Hardcover", "eBook" },
                CoverImage = "assets/covers/book-3.jpg",
                Gradient = "linear-gradient(135deg, #00B4D8 0%, #4361EE 100%)",
                Description = "A software engineering handbook focused on writing readable, maintainable, and well-structured code across team projects.",
                SampleText = "Bookstore Editorial Overview: Covers naming conventions, concise function design, error handling, unit testing discipline, and refactoring case studies for working developers.",
                Reviews = new()
                {
                    new() { User = "Daniel Kim", Rating = 5, Date = "2026-10-19", Comment = "Essential reference for any software engineer's desk." }
                }
            },
            new()
            {
                Id = 4, Title = "Sapiens: A Brief History of Humankind", Author = "Yuval Noah Harari",
                Category = "history", CategoryLabel = "History & Art",
                Price = 26, OldPrice = 35, Rating = 4.8, ReviewsCount = 340,
                Pages = 464, Year = 2015, Publisher = "Harper",
                Isbn = "9780062316097", Tag = "Deluxe Edition", InStock = true, Featured = false,
                Formats = new() { "Hardcover", "eBook", "Audiobook" },
                CoverImage = "assets/covers/book-4.jpg",
                Gradient = "linear-gradient(135deg, #7209B7 0%, #3A0CA3 100%)",
                Description = "A sweeping look at human history from early foraging societies through the agricultural, scientific, and industrial revolutions.",
                SampleText = "Bookstore Editorial Overview: Connects biology, anthropology, and economics to examine how shared stories and cooperation shaped modern civilization."
            },
            new()
            {
                Id = 5, Title = "Meditations", Author = "Marcus Aurelius",
                Category = "philosophy", CategoryLabel = "Philosophy",
                Price = 16, OldPrice = null, Rating = 4.8, ReviewsCount = 290,
                Pages = 304, Year = 2006, Publisher = "Penguin Classics",
                Isbn = "9780140449334", Tag = "Classic", InStock = true, Featured = false,
                Formats = new() { "Hardcover", "eBook", "Audiobook" },
                CoverImage = "assets/covers/book-5.jpg",
                Gradient = "linear-gradient(135deg, #EC4899 0%, #8B5CF6 100%)",
                Description = "Personal philosophical notebooks written by Roman Emperor Marcus Aurelius on Stoic resilience, duty, and inner calm.",
                SampleText = "Bookstore Editorial Overview: Presents translated reflections organized across twelve short books, ideal for thoughtful daily reading."
            },
            new()
            {
                Id = 6, Title = "Zero to One", Author = "Peter Thiel",
                Category = "business", CategoryLabel = "Business",
                Price = 24, OldPrice = 30, Rating = 4.7, ReviewsCount = 215,
                Pages = 224, Year = 2014, Publisher = "Crown Currency",
                Isbn = "9780804139298", Tag = "Hot Deal", InStock = true, Featured = false,
                Formats = new() { "Hardcover", "eBook", "Audiobook" },
                CoverImage = "assets/covers/book-6.jpg",
                Gradient = "linear-gradient(135deg, #06D6A0 0%, #059669 100%)",
                Description = "Notes on startups, technology strategy, and how founders create genuinely new value instead of copying existing models.",
                SampleText = "Bookstore Editorial Overview: Explores product differentiation, startup team culture, distribution strategy, and long-term thinking in technology ventures."
            },
            new()
            {
                Id = 7, Title = "The Little Prince", Author = "Antoine de Saint-Exupéry",
                Category = "young", CategoryLabel = "Young Readers",
                Price = 15, OldPrice = 20, Rating = 5.0, ReviewsCount = 410,
                Pages = 96, Year = 2000, Publisher = "Mariner Books",
                Isbn = "9780156012195", Tag = "Illustrated", InStock = true, Featured = false,
                Formats = new() { "Hardcover", "Audiobook" },
                CoverImage = "assets/covers/book-7.jpg",
                Gradient = "linear-gradient(135deg, #FF9F1C 0%, #F72585 100%)",
                Description = "A beloved illustrated tale about friendship, imagination, and seeing the world with wonder, cherished by both children and adults.",
                SampleText = "Bookstore Editorial Overview: Features restored watercolor illustrations alongside the story of a stranded pilot who meets a young traveler from a distant asteroid."
            },
            new()
            {
                Id = 8, Title = "The Midnight Library", Author = "Matt Haig",
                Category = "fiction", CategoryLabel = "Fiction & Lit",
                Price = 20, OldPrice = 27, Rating = 4.7, ReviewsCount = 275,
                Pages = 304, Year = 2020, Publisher = "Viking",
                Isbn = "9780525559474", Tag = "Book Club Pick", InStock = true, Featured = false,
                Formats = new() { "Hardcover", "eBook", "Audiobook" },
                CoverImage = "assets/covers/book-8.jpg",
                Gradient = "linear-gradient(135deg, #4361EE 0%, #7209B7 100%)",
                Description = "A contemporary novel imagining a library between life and death where every volume reveals an alternate path a life could have taken.",
                SampleText = "Bookstore Editorial Overview: Follows Nora Seed as she explores different versions of her choices, discovering what truly gives ordinary days meaning."
            },
            new()
            {
                Id = 9, Title = "The Design of Everyday Things", Author = "Don Norman",
                Category = "tech", CategoryLabel = "Science & Tech",
                Price = 28, OldPrice = 36, Rating = 4.9, ReviewsCount = 198,
                Pages = 368, Year = 2013, Publisher = "Basic Books",
                Isbn = "9780465050659", Tag = "UX Classic", InStock = true, Featured = false,
                Formats = new() { "Hardcover", "eBook" },
                CoverImage = "assets/covers/book-9.jpg",
                Gradient = "linear-gradient(135deg, #06D6A0 0%, #00B4D8 100%)",
                Description = "The foundational book on human-centered design, explaining affordances, signifiers, feedback, and intuitive product usability.",
                SampleText = "Bookstore Editorial Overview: Uses everyday objects—from doors to digital interfaces—to show why great design makes complex tools feel natural."
            },
            new()
            {
                Id = 10, Title = "Deep Work", Author = "Cal Newport",
                Category = "self-dev", CategoryLabel = "Self-Growth",
                Price = 21, OldPrice = 28, Rating = 4.8, ReviewsCount = 240,
                Pages = 304, Year = 2016, Publisher = "Grand Central",
                Isbn = "9781455586691", Tag = "Focus Guide", InStock = true, Featured = false,
                Formats = new() { "Hardcover", "eBook", "Audiobook" },
                CoverImage = "assets/covers/book-10.jpg",
                Gradient = "linear-gradient(135deg, #8B5CF6 0%, #EC4899 100%)",
                Description = "Strategies for cultivating distraction-free concentration in order to master demanding skills and produce meaningful work.",
                SampleText = "Bookstore Editorial Overview: Combines research on attention with four practical scheduling philosophies for protecting uninterrupted creative hours."
            },
            new()
            {
                Id = 11, Title = "The Lean Startup", Author = "Eric Ries",
                Category = "business", CategoryLabel = "Business",
                Price = 25, OldPrice = null, Rating = 4.6, ReviewsCount = 185,
                Pages = 336, Year = 2011, Publisher = "Crown Business",
                Isbn = "9780307887894", Tag = "Essential", InStock = true, Featured = false,
                Formats = new() { "Hardcover", "eBook", "Audiobook" },
                CoverImage = "assets/covers/book-11.jpg",
                Gradient = "linear-gradient(135deg, #FF7A59 0%, #FFB703 100%)",
                Description = "A methodology for building products and companies using rapid experimentation, validated learning, and iterative releases.",
                SampleText = "Bookstore Editorial Overview: Introduces the Build-Measure-Learn feedback loop and explains how teams can test assumptions early with minimal waste."
            },
            new()
            {
                Id = 12, Title = "Harry Potter and the Sorcerer's Stone", Author = "J.K. Rowling",
                Category = "young", CategoryLabel = "Young Readers",
                Price = 19, OldPrice = 25, Rating = 4.9, ReviewsCount = 520,
                Pages = 320, Year = 1998, Publisher = "Scholastic",
                Isbn = "9780590353427", Tag = "Collector Pick", InStock = false, Featured = false,
                Formats = new() { "Hardcover", "Audiobook" },
                CoverImage = "assets/covers/book-12.jpg",
                Gradient = "linear-gradient(135deg, #3A0CA3 0%, #00B4D8 100%)",
                Description = "The opening chapter of the classic fantasy series following a young boy who discovers a hidden magical boarding school.",
                SampleText = "Bookstore Editorial Overview: Introduces Hogwarts, Quidditch, and the trio of friends whose curiosity leads them into an unforgettable first year."
            }
        }
    };
}
