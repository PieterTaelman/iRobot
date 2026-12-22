using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Runs.Notifications;
using Irb.Core.Contracts.Runs;
using Mediator;

namespace Irb.Core.Application.UseCases.Runs.Commands.StopCleaningRun;

public sealed record StopCleaningRunCommand(Guid RunId, string? Reason = null) : ICommand<CleaningRunDetailResponse>;

public sealed class StopCleaningRunValidator : AbstractValidator<StopCleaningRunCommand>
{
    public StopCleaningRunValidator()
    {
        RuleFor(x => x.RunId).NotEmpty();
    }
}

public sealed class StopCleaningRunHandler(
    ICleaningRunRepository repository,
    IRobotGateway gateway,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<StopCleaningRunCommand, CleaningRunDetailResponse>
{
    public async ValueTask<CleaningRunDetailResponse> Handle(
        StopCleaningRunCommand command,
        CancellationToken cancellationToken)
    {
        var run = await repository.GetByIdAsync(command.RunId, cancellationToken)
            ?? throw new KeyNotFoundException($"Cleaning run '{command.RunId}' was not found.");

        if (gateway.IsConnected(run.RobotId))
        {
            await gateway.StopRunAsync(run.RobotId, run.Id, cancellationToken);
        }

        run.Abort(
            command.Reason ?? "Stopped by user",
            run.DistanceMm,
            run.Bumps,
            run.CoveragePercent,
            run.Trail,
            timeProvider.GetUtcNow(),
            currentUser.UserName);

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

        var updated = await repository.GetByIdAsync(run.Id, cancellationToken) ?? run;
        return updated.ToDetail();
    }
}
