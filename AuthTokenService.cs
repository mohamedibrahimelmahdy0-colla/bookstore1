using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace PrismPages.Api.Services;

public sealed class AuthTokenService
{
    private readonly byte[] _signingKey;

    public AuthTokenService(IConfiguration config, IWebHostEnvironment env)
    {
        var configured = config["Auth:SigningKey"];
        if (!string.IsNullOrWhiteSpace(configured))
        {
            _signingKey = Encoding.UTF8.GetBytes(configured);
            return;
        }

        // Persist a local dev signing key in backend/data/.secret.key so tokens survive restarts
        var dataDir = Path.Combine(env.ContentRootPath, "data");
        Directory.CreateDirectory(dataDir);
        var keyFile = Path.Combine(dataDir, ".secret.key");
        if (File.Exists(keyFile))
        {
            _signingKey = Convert.FromBase64String(File.ReadAllText(keyFile).Trim());
        }
        else
        {
            _signingKey = RandomNumberGenerator.GetBytes(32);
            File.WriteAllText(keyFile, Convert.ToBase64String(_signingKey));
        }
    }

    public static (string HashBase64, string SaltBase64) HashPassword(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(
            password,
            salt,
            100_000,
            HashAlgorithmName.SHA256,
            32
        );
        return (Convert.ToBase64String(hash), Convert.ToBase64String(salt));
    }

    public static bool VerifyPassword(string password, string storedHashBase64, string storedSaltBase64)
    {
        var salt = Convert.FromBase64String(storedSaltBase64);
        var expectedHash = Convert.FromBase64String(storedHashBase64);
        var actualHash = Rfc2898DeriveBytes.Pbkdf2(
            password,
            salt,
            100_000,
            HashAlgorithmName.SHA256,
            32
        );
        return CryptographicOperations.FixedTimeEquals(actualHash, expectedHash);
    }

    public string CreateToken(string userId, string email, string name)
    {
        var headerJson = JsonSerializer.Serialize(new { alg = "HS256", typ = "JWT" });
        var exp = DateTimeOffset.UtcNow.AddDays(7).ToUnixTimeSeconds();
        var payloadJson = JsonSerializer.Serialize(new { sub = userId, email, name, exp });

        var header = Base64UrlEncode(Encoding.UTF8.GetBytes(headerJson));
        var payload = Base64UrlEncode(Encoding.UTF8.GetBytes(payloadJson));
        var data = $"{header}.{payload}";

        using var hmac = new HMACSHA256(_signingKey);
        var sig = Base64UrlEncode(hmac.ComputeHash(Encoding.UTF8.GetBytes(data)));
        return $"{data}.{sig}";
    }

    public TokenClaims? ValidateToken(string? authHeader)
    {
        if (string.IsNullOrWhiteSpace(authHeader) || !authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            return null;

        var token = authHeader["Bearer ".Length..].Trim();
        var parts = token.Split('.');
        if (parts.Length != 3) return null;

        var data = $"{parts[0]}.{parts[1]}";
        using var hmac = new HMACSHA256(_signingKey);
        var expectedSig = Base64UrlEncode(hmac.ComputeHash(Encoding.UTF8.GetBytes(data)));

        if (!CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(expectedSig),
                Encoding.UTF8.GetBytes(parts[2])))
        {
            return null;
        }

        try
        {
            var payloadBytes = Base64UrlDecode(parts[1]);
            using var doc = JsonDocument.Parse(payloadBytes);
            var root = doc.RootElement;
            var exp = root.GetProperty("exp").GetInt64();
            if (DateTimeOffset.UtcNow.ToUnixTimeSeconds() > exp) return null;

            return new TokenClaims(
                root.GetProperty("sub").GetString() ?? string.Empty,
                root.GetProperty("email").GetString() ?? string.Empty,
                root.GetProperty("name").GetString() ?? string.Empty
            );
        }
        catch
        {
            return null;
        }
    }

    private static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] Base64UrlDecode(string input)
    {
        var padded = input.Replace('-', '+').Replace('_', '/');
        switch (padded.Length % 4)
        {
            case 2: padded += "=="; break;
            case 3: padded += "="; break;
        }
        return Convert.FromBase64String(padded);
    }
}

public sealed record TokenClaims(string UserId, string Email, string Name);
