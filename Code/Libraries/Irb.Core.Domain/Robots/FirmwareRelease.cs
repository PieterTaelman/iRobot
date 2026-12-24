using System.Security.Cryptography;
using System.Text;
using Irb.Core.Domain.Common;

namespace Irb.Core.Domain.Robots;

/// <summary>
/// The newest firmware for the M5Stack, delivered together with the server, and the password that signs it.
/// </summary>
public sealed class FirmwareRelease
{
    public const int PasswordMinLength = 16;

    private readonly byte[] _password;

    private FirmwareRelease(string version, FirmwareImage image, byte[] password)
    {
        Version = version;
        Image = image;
        _password = password;
    }

    public string Version { get; }

    public FirmwareImage Image { get; }

    public static FirmwareRelease Create(string version, ReadOnlyMemory<byte> content, string password)
    {
        if (!System.Version.TryParse(version, out _))
        {
            throw new DomainException("The update on the server has no valid version number.");
        }

        if (password.Length < PasswordMinLength)
        {
            throw new DomainException("The update on the server has no valid update password.");
        }

        var passwordBytes = Encoding.UTF8.GetBytes(password);
        // With another password inside, the M5Stack would refuse every later update that is not sent over the cable.
        if (content.Span.IndexOf(passwordBytes) < 0)
        {
            throw new DomainException("The update on the server was built with another update password.");
        }

        var image = FirmwareImage.Create(content, Convert.ToHexStringLower(SHA256.HashData(content.Span)));
        return new FirmwareRelease(version, image, passwordBytes);
    }

    /// <summary>
    /// True when <paramref name="version"/> is higher than <paramref name="installed"/>. An unknown version is never
    /// newer, so a robot is not offered an update it may not need.
    /// </summary>
    public static bool IsNewer(string? version, string? installed) =>
        System.Version.TryParse(version, out var candidate)
        && System.Version.TryParse(installed, out var current)
        && candidate > current;

    /// <summary>The signature the M5Stack checks: HMAC-SHA256(password, nonce + hash of the file).</summary>
    public string Sign(string nonce) =>
        Convert.ToHexStringLower(HMACSHA256.HashData(_password, Encoding.UTF8.GetBytes(nonce + Image.Sha256)));
}
