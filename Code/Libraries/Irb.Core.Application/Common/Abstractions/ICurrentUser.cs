namespace Irb.Core.Application.Common.Abstractions;

/// <summary>
/// Caller identity and request correlation id; keeps handlers decoupled from HttpContext.
/// </summary>
public interface ICurrentUser
{
    string UserName { get; }

    string CorrelationId { get; }
}
