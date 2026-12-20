namespace Irb.Core.Application.Common.Exceptions;

/// <summary>
/// Thrown when an update carries a stale RowVersion. Mapped to HTTP 409 by the API.
/// </summary>
public sealed class ConcurrencyException(string message) : Exception(message);
