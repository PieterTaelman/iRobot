using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Commands.DeleteMap;

public sealed record DeleteMapCommand(Guid Id) : ICommand<Unit>;

public sealed class DeleteMapValidator : AbstractValidator<DeleteMapCommand>
{
    public DeleteMapValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}

public sealed class DeleteMapHandler(
    IMapRepository mapRepository,
    IRobotRepository robotRepository,
    IRobotGateway gateway,
    IRobotStateCache stateCache,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<DeleteMapCommand, Unit>
{
    public async ValueTask<Unit> Handle(DeleteMapCommand command, CancellationToken cancellationToken)
    {
        var map = await mapRepository.GetByIdAsync(command.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Map '{command.Id}' was not found.");

        var robot = await robotRepository.GetByIdAsync(map.RobotId, cancellationToken);
        var wasActive = robot is not null && robot.ActiveMapId == map.Id;
        Map? nextMap = null;

        if (robot is not null && wasActive)
        {
            await StopRunningCleanAsync(robot.Id, cancellationToken);

            // Another map takes over, because the app has no screen to choose the map to clean with.
            var maps = await mapRepository.GetByRobotIdAsync(robot.Id, cancellationToken);
            nextMap = maps.FirstOrDefault(m => m.Id != map.Id);
            robot.SetActiveMap(nextMap?.Id, timeProvider.GetUtcNow(), currentUser.UserName);
            await robotRepository.UpdateAsync(robot, cancellationToken);
        }

        // Both repositories share one DbContext, so this saves the robot and the deletion together.
        await mapRepository.DeleteAsync(map.Id, cancellationToken);
        await mapRepository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(
            new MapChangedNotification(map.Id, map.RobotId, map.Version, MapChangeKind.Deleted),
            cancellationToken);

        if (wasActive)
        {
            await publisher.Publish(
                new RobotChangedNotification(map.RobotId, RobotChangeKind.ActiveMapChanged),
                cancellationToken);
        }

        if (nextMap is not null)
        {
            await publisher.Publish(
                new MapChangedNotification(nextMap.Id, map.RobotId, nextMap.Version, MapChangeKind.Activated),
                cancellationToken);
        }

        return Unit.Value;
    }

    /// <summary>The robot takes its forbidden areas from this map, so it may not keep cleaning without it.</summary>
    private async ValueTask StopRunningCleanAsync(Guid robotId, CancellationToken cancellationToken)
    {
        var run = stateCache.GetStatus(robotId)?.Telemetry?.Run;
        if (run is not null && gateway.IsConnected(robotId))
        {
            await gateway.StopRunAsync(robotId, run.RunId ?? Guid.Empty, cancellationToken);
        }
    }
}
