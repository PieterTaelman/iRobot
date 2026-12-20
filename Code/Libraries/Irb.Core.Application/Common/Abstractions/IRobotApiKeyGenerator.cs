namespace Irb.Core.Application.Common.Abstractions;

/// <summary>
/// Creates random per-robot API keys and their SHA-256 hex digest for storage.
/// </summary>
public interface IRobotApiKeyGenerator
{
    (string PlaintextKey, string Hash) Generate();

    string ComputeHash(string plaintextKey);
}
