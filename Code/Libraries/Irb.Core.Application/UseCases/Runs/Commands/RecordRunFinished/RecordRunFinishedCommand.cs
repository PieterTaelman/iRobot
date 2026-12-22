using FluentValidation;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Runs.Notifications;
using Irb.Core.Contracts.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Runs.Commands.RecordRunFinished;

public sealed record RecordRunFinishedCommand(
    Guid RunId,
    Guid RobotId,
    bool Aborted,
    string? AbortReason,
    double DistanceMm,
    int Bumps,
    double CoveragePercent,
    IReadOnlyList<PointDto>? Trail) : ICommand<Unit>;

public sealed class RecordRunFinishedValidator : AbstractValidator<RecordRunFinishedCommand>
{
    public RecordRunFinishedValidator()
    {
        RuleFor(x => x.RunId).NotEmpty();
        RuleFor(x => x.RobotId).NotEmpty();
    }
}

public sealed class RecordRunFinishedHandler(
    ICleaningRunRepository repository,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<RecordRunFinishedCommand, Unit>
{
    public async ValueTask<Unit> Handle(RecordRunFinishedCommand command, CancellationToken cancellationToken)
    {
        var run = await repository.GetByIdAsync(command.RunId, cancellationToken);
        if (run is null || run.RobotId != command.RobotId)
        {
            return Unit.Value;
        }

        var trail = command.Trail?.ToDomain();
        var now = timeProvider.GetUtcNow();

        if (command.Aborted)
        {
            run.Abort(command.AbortReason, command.DistanceMm, command.Bumps, command.CoveragePercent, trail, now, "robot");
        }
        else
        {
            run.Finish(command.DistanceMm, command.Bumps, command.CoveragePercent, trail, now, "robot");
        }

        await repository.UpdateAsync(run, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(
            new RunStatusChangedNotification(
                run.Id,
                run.RobotId,
                run.Status.ToString(),
                run.DistanceMm,
                run.Bumps,
                run.CoveragePercent,
                run.AbortReason),
            cancellationToken);

        return Unit.Value;
    }
}
