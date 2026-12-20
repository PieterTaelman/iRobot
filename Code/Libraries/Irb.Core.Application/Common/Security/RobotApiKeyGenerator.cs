using System.Security.Cryptography;
using System.Text;
using Irb.Core.Application.Common.Abstractions;

namespace Irb.Core.Application.Common.Security;

internal sealed class RobotApiKeyGenerator : IRobotApiKeyGenerator
{
    public (string PlaintextKey, string Hash) Generate()
    {
        var bytes = RandomNumberGenerator.GetBytes(32);
        var plaintext = $"irb_{Convert.ToHexStringLower(bytes)}";
        return (plaintext, ComputeHash(plaintext));
    }

    public string ComputeHash(string plaintextKey) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(plaintextKey)));
}
