using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Runs.Commands.StartCleaningRun;
using Irb.Core.Domain.Common;
using Mediator;
using Microsoft.Extensions.Logging;

namespace Irb.Core.Application.UseCases.Schedules.Commands.RunDueSchedules;

public sealed record RunDueSchedulesCommand : ICommand<int>;

public sealed class RunDueSchedulesHandler(
    IScheduleRepository scheduleRepository,
    ISender sender,
    TimeProvider timeProvider,
    ILogger<RunDueSchedulesHandler> logger)
    : ICommandHandler<RunDueSchedulesCommand, int>
{
    private static readonly TimeZoneInfo BelgianTime = TimeZoneInfo.FindSystemTimeZoneById("Europe/Brussels");

    public async ValueTask<int> Handle(RunDueSchedulesCommand command, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var schedules = await scheduleRepository.GetEnabledAsync(cancellationToken);
        var started = 0;

        foreach (var schedule in schedules)
        {
            if (!schedule.IsDueAt(now, BelgianTime))
            {
                continue;
            }

            schedule.MarkTriggered(now);
            await scheduleRepository.UpdateAsync(schedule, cancellationToken);
            await scheduleRepository.SaveChangesAsync(cancellationToken);

            try
            {
                await sender.Send(
                    new StartCleaningRunCommand(schedule.RobotId, schedule.AreaIds, schedule.CleaningMotors),
                    cancellationToken);
                started++;
                logger.LogInformation(
                    "Started scheduled cleaning run {ScheduleName} ({ScheduleId}) for robot {RobotId}.",
                    schedule.Name,
                    schedule.Id,
                    schedule.RobotId);
            }
            catch (DomainException exception)
            {
                logger.LogWarning(
                    exception,
                    "Skipped scheduled run {ScheduleName} ({ScheduleId}): {Reason}",
                    schedule.Name,
                    schedule.Id,
                    exception.Message);
            }
        }

        return started;
    }
}
