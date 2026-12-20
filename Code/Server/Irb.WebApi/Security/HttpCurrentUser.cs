using System.Diagnostics;
using Irb.Core.Application.Common.Abstractions;

namespace Irb.WebApi.Security;

/// <summary>
/// Reads the current user from the HTTP request. Authentication is not set up yet, so it falls back to "anonymous".
/// </summary>
public sealed class HttpCurrentUser(IHttpContextAccessor httpContextAccessor) : ICurrentUser
{
    public const string AnonymousUserName = "anonymous";

    public string UserName =>
        httpContextAccessor.HttpContext?.User.Identity is { IsAuthenticated: true, Name: { Length: > 0 } name }
            ? name
            : AnonymousUserName;

    public string CorrelationId =>
        Activity.Current?.TraceId.ToString()
        ?? httpContextAccessor.HttpContext?.TraceIdentifier
        ?? string.Empty;
}
