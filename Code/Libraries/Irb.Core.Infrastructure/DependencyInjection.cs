using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Infrastructure.Firmware;
using Irb.Core.Infrastructure.Jobs;
using Irb.Core.Infrastructure.Persistence;
using Irb.Core.Infrastructure.Repositories;
using Irb.Core.Infrastructure.State;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Irb.Core.Infrastructure;

/// <summary>
/// Registers EF Core, repositories, live robot state cache, database readiness check and Quartz background jobs.
/// </summary>
public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString(IRobotDbContext.ConnectionStringName)
            ?? throw new InvalidOperationException(
                $"Connection string '{IRobotDbContext.ConnectionStringName}' is missing. Start the app through the AppHost.");

        services.AddDbContext<IRobotDbContext>(options =>
            options.UseSqlServer(connectionString, sql => sql.EnableRetryOnFailure()));

        services.AddScoped<IRobotRepository, RobotRepository>();
        services.AddScoped<IMapRepository, MapRepository>();
        services.AddScoped<ICleaningRunRepository, CleaningRunRepository>();
        services.AddScoped<IScheduleRepository, ScheduleRepository>();
        services.AddSingleton<IRobotStateCache, InMemoryRobotStateCache>();
        services.AddSingleton<IFirmwareReleaseSource, FirmwareReleaseFolder>();

        // "ready" tag: the API only reports ready once the database answers.
        services.AddHealthChecks().AddDbContextCheck<IRobotDbContext>("database", tags: ["ready"]);

        if (configuration.GetValue("Jobs:Enabled", defaultValue: true))
        {
            services.AddScheduledJobs(connectionString);
        }

        return services;
    }
}
