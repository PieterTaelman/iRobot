using Irb.Core.Application.UseCases.Robots.Commands.LogRobotCount;
using Mediator;
using Quartz;

namespace Irb.Core.Infrastructure.Jobs;

/// <summary>
/// Hourly audit job that exercises the Quartz SQL Server store and logs how many robots are registered.
/// </summary>
public sealed class RobotStatusAuditJob(ISender sender) : IJob
{
    public async ValueTask Execute(IJobExecutionContext context, CancellationToken cancellationToken = default)
    {
        await sender.Send(new LogRobotCountCommand(), cancellationToken);
    }
}
