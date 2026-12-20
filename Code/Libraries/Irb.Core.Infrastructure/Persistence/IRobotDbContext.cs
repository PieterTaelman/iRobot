using Irb.Core.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;

namespace Irb.Core.Infrastructure.Persistence;

public sealed class IRobotDbContext(DbContextOptions<IRobotDbContext> options) : DbContext(options)
{
    public const string ConnectionStringName = "IRobotDatabase";

    public DbSet<DbRobot> Robots => Set<DbRobot>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(IRobotDbContext).Assembly);
    }
}
