namespace Irb.Core.Domain.Common;

/// <summary>
/// Thrown when a domain entity detects a broken business rule. Mapped to HTTP 400 by the API.
/// </summary>
public sealed class DomainException(string message) : Exception(message);
