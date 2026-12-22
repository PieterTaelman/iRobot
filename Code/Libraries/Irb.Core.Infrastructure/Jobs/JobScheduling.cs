using Microsoft.Extensions.DependencyInjection;
using Quartz;

namespace Irb.Core.Infrastructure.Jobs;

/// <summary>
/// Registers Quartz.NET with every scheduled job against the SQL Server job store (QRTZ_* tables).
/// </summary>
public static class JobScheduling
{
    public static TimeZoneInfo BelgianTime { get; } = TimeZoneInfo.FindSystemTimeZoneById("Europe/Brussels");

    public static IReadOnlyList<ScheduledJob> Jobs { get; } =
    [
        // Quartz cron: seconds first, '?' in one day field. Hourly heartbeat check.
        ScheduledJob.For<RobotStatusAuditJob>(
            "0 0 * * * ?",
            CronTriggerMisfireInstruction.DoNothing),
        // Every minute in Belgian time: start due weekly cleaning schedules.
        ScheduledJob.For<StartScheduledRunsJob>(
            "0 * * * * ?",
            CronTriggerMisfireInstruction.DoNothing),
    ];

    public static IServiceCollection AddScheduledJobs(this IServiceCollection services, string connectionString)
    {
        services.AddQuartz(quartz =>
        {
            // Schema comes from the SSDT project; Quartz validates the QRTZ_* tables at startup.
            quartz.UsePersistentStore(store => store.UseSqlServer(connectionString));

            foreach (var job in Jobs)
            {
                job.Register(quartz);
            }
        });

        // Keeps a trigger's last fire time across restarts so missed schedules still count as misfires.
        services.Configure<QuartzOptions>(options => options.Scheduling.ScheduleTriggerRelativeToReplacedTrigger = true);
        services.AddQuartzHostedService(options => options.WaitForJobsToComplete = true);

        return services;
    }
}

public sealed class ScheduledJob
{
    private readonly Action<IQuartzBuilder> _register;

    private ScheduledJob(Type type, string cron, CronTriggerMisfireInstruction misfire, Action<IQuartzBuilder> register)
    {
        Type = type;
        Cron = cron;
        Misfire = misfire;
        _register = register;
    }

    public Type Type { get; }

    public string Cron { get; }

    public CronTriggerMisfireInstruction Misfire { get; }

    public string Name => Type.Name;

    public static ScheduledJob For<TJob>(string cron, CronTriggerMisfireInstruction misfire)
        where TJob : IJob
    {
        var name = typeof(TJob).Name;

        return new ScheduledJob(
            typeof(TJob),
            cron,
            misfire,
            quartz => quartz.ScheduleJob<TJob>(
                trigger => trigger
                    .WithIdentity(name)
                    .WithCronSchedule(
                        cron,
                        schedule => schedule.InTimeZone(JobScheduling.BelgianTime).WithMisfireInstruction(misfire)),
                job => job.WithIdentity(name).DisallowConcurrentExecution()));
    }

    public void Register(IQuartzBuilder quartz) => _register(quartz);
}
