using Irb.Core.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;

namespace Irb.Core.Infrastructure.Persistence;

public sealed class IRobotDbContext(DbContextOptions<IRobotDbContext> options) : DbContext(options)
{
    public const string ConnectionStringName = "IRobotDatabase";

    public DbSet<DbRobot> Robots => Set<DbRobot>();

    public DbSet<DbMap> Maps => Set<DbMap>();

    public DbSet<DbWorkArea> WorkAreas => Set<DbWorkArea>();

    public DbSet<DbNoGoZone> NoGoZones => Set<DbNoGoZone>();

    public DbSet<DbChannel> Channels => Set<DbChannel>();

    public DbSet<DbCleaningRun> CleaningRuns => Set<DbCleaningRun>();

    public DbSet<DbSchedule> Schedules => Set<DbSchedule>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(IRobotDbContext).Assembly);
    }
}
