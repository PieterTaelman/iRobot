using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Runs.Notifications;
using Irb.Core.Contracts.Runs;
using Irb.Core.Domain.Common;
using Irb.Core.Domain.Runs;
using Mediator;

namespace Irb.Core.Application.UseCases.Runs.Commands.StartCleaningRun;

public sealed record StartCleaningRunCommand(
    Guid RobotId,
    IReadOnlyList<Guid> AreaIds,
    bool CleaningMotors) : ICommand<CleaningRunDetailResponse>;

public sealed class StartCleaningRunValidator : AbstractValidator<StartCleaningRunCommand>
{
    public StartCleaningRunValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
        RuleFor(x => x.AreaIds).NotEmpty().WithMessage("Select at least one work area.");
    }
}

public sealed class StartCleaningRunHandler(
    IRobotRepository robotRepository,
    IMapRepository mapRepository,
    ICleaningRunRepository runRepository,
    IRobotGateway gateway,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<StartCleaningRunCommand, CleaningRunDetailResponse>
{
    public async ValueTask<CleaningRunDetailResponse> Handle(
        StartCleaningRunCommand command,
        CancellationToken cancellationToken)
    {
        var robot = await robotRepository.GetByIdAsync(command.RobotId, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{command.RobotId}' was not found.");

        if (robot.ActiveMapId is null)
        {
            throw new DomainException("There is no map to clean with. Create a map first.");
        }

        var map = await mapRepository.GetByIdAsync(robot.ActiveMapId.Value, cancellationToken)
            ?? throw new DomainException("The robot's active map could not be found.");

        var validAreaIds = map.WorkAreas.Select(a => a.Id).ToHashSet();
        var missing = command.AreaIds.Where(id => !validAreaIds.Contains(id)).ToList();
        if (missing.Count > 0)
        {
            throw new DomainException("One or more selected work areas do not belong to the active map.");
        }

        if (!gateway.IsConnected(robot.Id))
        {
            throw new DomainException("Robot is not connected.");
        }

        var run = CleaningRun.Request(
            robot.Id,
            map.Id,
            map.Version,
            command.AreaIds,
            command.CleaningMotors,
            timeProvider.GetUtcNow(),
            currentUser.UserName);

        await runRepository.AddAsync(run, cancellationToken);
        await runRepository.SaveChangesAsync(cancellationToken);

        // Make sure the robot has the latest map before starting the run.
        await gateway.SyncMapAsync(robot.Id, map, cancellationToken);
        await gateway.StartRunAsync(robot.Id, run.Id, run.AreaIds, run.CleaningMotors, cancellationToken);

        await publisher.Publish(
            new RunStatusChangedNotification(run.Id, run.RobotId, run.Status.ToString(), 0, 0, 0),
            cancellationToken);

        var saved = await runRepository.GetByIdAsync(run.Id, cancellationToken) ?? run;
        return saved.ToDetail();
    }
}
