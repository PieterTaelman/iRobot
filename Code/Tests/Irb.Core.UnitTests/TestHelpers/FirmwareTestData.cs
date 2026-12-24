using System.Buffers.Binary;
using System.Security.Cryptography;

namespace Irb.Core.UnitTests.TestHelpers;

internal static class FirmwareTestData
{
    /// <summary>The smallest file that looks like an ESP32 app image.</summary>
    public static byte[] CreateImage(int length = 64)
    {
        var image = new byte[length];
        image[0] = 0xE9;
        BinaryPrimitives.WriteUInt32LittleEndian(image.AsSpan(32), 0xABCD5432);
        return image;
    }

    public static string Hash(byte[] image) => Convert.ToHexStringLower(SHA256.HashData(image));
}
