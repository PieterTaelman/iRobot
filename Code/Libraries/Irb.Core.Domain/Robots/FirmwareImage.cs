using System.Buffers.Binary;
using System.Security.Cryptography;
using Irb.Core.Domain.Common;

namespace Irb.Core.Domain.Robots;

/// <summary>
/// A firmware.bin for the M5Stack Core2, checked before it is sent so a wrong or damaged file never reaches the robot.
/// </summary>
public sealed class FirmwareImage
{
    /// <summary>Size of one app partition on the Core2 (default_16MB.csv).</summary>
    public const int MaxBytes = 0x640000;

    public const int Sha256HexLength = 64;

    // Layout of an ESP32 image: header (24 bytes), first segment header (8 bytes), then the app description.
    private const byte ImageMagic = 0xE9;
    private const int ChipIdOffset = 12;
    private const ushort Esp32ChipId = 0;
    private const int AppDescriptionOffset = 32;
    private const uint AppDescriptionMagic = 0xABCD5432;

    private FirmwareImage(ReadOnlyMemory<byte> content, string sha256)
    {
        Content = content;
        Sha256 = sha256;
    }

    public ReadOnlyMemory<byte> Content { get; }

    /// <summary>Lowercase hex, the form in which it was signed.</summary>
    public string Sha256 { get; }

    public static FirmwareImage Create(ReadOnlyMemory<byte> content, string sha256)
    {
        if (content.Length > MaxBytes)
        {
            throw new DomainException("This file is too big for the M5Stack.");
        }

        var bytes = content.Span;
        // The app description is what sets firmware.bin apart from the bootloader and partition files next to it.
        if (bytes.Length < AppDescriptionOffset + sizeof(uint)
            || bytes[0] != ImageMagic
            || BinaryPrimitives.ReadUInt16LittleEndian(bytes[ChipIdOffset..]) != Esp32ChipId
            || BinaryPrimitives.ReadUInt32LittleEndian(bytes[AppDescriptionOffset..]) != AppDescriptionMagic)
        {
            throw new DomainException("This is not firmware for the M5Stack Core2. Choose the file firmware.bin.");
        }

        if (!string.Equals(Convert.ToHexStringLower(SHA256.HashData(bytes)), sha256, StringComparison.Ordinal))
        {
            throw new DomainException("The file was damaged on its way to the server. Try again.");
        }

        return new FirmwareImage(content, sha256);
    }
}
