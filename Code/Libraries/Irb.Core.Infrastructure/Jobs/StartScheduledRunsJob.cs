using Irb.Core.Application.UseCases.Schedules.Commands.RunDueSchedules;
using Mediator;
using Quartz;

namespace Irb.Core.Infrastructure.Jobs;

/// <summary>
/// Checks weekly cleaning schedules once a minute (Belgian time) and starts any due runs.
/// </summary>
public sealed class StartScheduledRunsJob(ISender sender) : IJob
{
    public async ValueTask Execute(IJobExecutionContext context, CancellationToken cancellationToken = default)
    {
        await sender.Send(new RunDueSchedulesCommand(), cancellationToken);
    }
}
