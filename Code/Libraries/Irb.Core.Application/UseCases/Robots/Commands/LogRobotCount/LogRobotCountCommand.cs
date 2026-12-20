using Irb.Core.Application.Repositories;
using Mediator;
using Microsoft.Extensions.Logging;

namespace Irb.Core.Application.UseCases.Robots.Commands.LogRobotCount;

/// <summary>
/// Sent by the hourly Quartz job to verify the persistent scheduler and log how many robots exist.
/// </summary>
public sealed record LogRobotCountCommand : ICommand<int>;

public sealed class LogRobotCountHandler(
    IRobotRepository repository,
    ILogger<LogRobotCountHandler> logger)
    : ICommandHandler<LogRobotCountCommand, int>
{
    public async ValueTask<int> Handle(LogRobotCountCommand command, CancellationToken cancellationToken)
    {
        var count = await repository.CountAsync(cancellationToken);
        logger.LogInformation("Robot status audit: {RobotCount} registered robot(s).", count);
        return count;
    }
}
