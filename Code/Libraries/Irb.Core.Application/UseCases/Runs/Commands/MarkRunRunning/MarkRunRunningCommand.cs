using FluentValidation;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Runs.Notifications;
using Mediator;

namespace Irb.Core.Application.UseCases.Runs.Commands.MarkRunRunning;

public sealed record MarkRunRunningCommand(Guid RunId, Guid RobotId) : ICommand<Unit>;

public sealed class MarkRunRunningValidator : AbstractValidator<MarkRunRunningCommand>
{
    public MarkRunRunningValidator()
    {
        RuleFor(x => x.RunId).NotEmpty();
        RuleFor(x => x.RobotId).NotEmpty();
    }
}

public sealed class MarkRunRunningHandler(
    ICleaningRunRepository repository,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<MarkRunRunningCommand, Unit>
{
    public async ValueTask<Unit> Handle(MarkRunRunningCommand command, CancellationToken cancellationToken)
    {
        var run = await repository.GetByIdAsync(command.RunId, cancellationToken);
        if (run is null || run.RobotId != command.RobotId)
        {
            return Unit.Value;
        }

        if (run.Status == Domain.Runs.CleaningRunStatus.Requested)
        {
            run.MarkRunning(timeProvider.GetUtcNow(), "robot");
            await repository.UpdateAsync(run, cancellationToken);
            await repository.SaveChangesAsync(cancellationToken);

            await publisher.Publish(
                new RunStatusChangedNotification(
                    run.Id,
                    run.RobotId,
                    run.Status.ToString(),
                    run.DistanceMm,
                    run.Bumps,
                    run.CoveragePercent),
                cancellationToken);
        }

        return Unit.Value;
    }
}
