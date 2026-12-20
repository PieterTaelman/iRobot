using System.Diagnostics;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Common.Telemetry;
using Mediator;
using Microsoft.Extensions.Logging;

namespace Irb.Core.Application.Common.Behaviors;

/// <summary>
/// Wraps every message in a trace span and logs how long it took, so slow use cases are easy to find.
/// </summary>
public sealed class LoggingBehavior<TMessage, TResponse>(
    ILogger<LoggingBehavior<TMessage, TResponse>> logger,
    ICurrentUser currentUser)
    : IPipelineBehavior<TMessage, TResponse>
    where TMessage : IMessage
{
    public async ValueTask<TResponse> Handle(
        TMessage message,
        MessageHandlerDelegate<TMessage, TResponse> next,
        CancellationToken cancellationToken)
    {
        var messageName = typeof(TMessage).Name;

        using var activity = ApplicationTelemetry.ActivitySource.StartActivity(messageName);
        activity?.SetTag("irobot.user", currentUser.UserName);
        activity?.SetTag("irobot.correlation_id", currentUser.CorrelationId);

        var startedAt = Stopwatch.GetTimestamp();

        try
        {
            var response = await next(message, cancellationToken);

            logger.LogInformation(
                "Handled {MessageName} for {UserName} in {ElapsedMs:0} ms",
                messageName,
                currentUser.UserName,
                Stopwatch.GetElapsedTime(startedAt).TotalMilliseconds);

            return response;
        }
        catch (Exception exception)
        {
            activity?.SetStatus(ActivityStatusCode.Error, exception.Message);

            // Warning, not error: most failures here are validation or not-found, which are expected.
            logger.LogWarning(
                "Failed {MessageName} for {UserName} after {ElapsedMs:0} ms: {ErrorType}",
                messageName,
                currentUser.UserName,
                Stopwatch.GetElapsedTime(startedAt).TotalMilliseconds,
                exception.GetType().Name);

            throw;
        }
    }
}
