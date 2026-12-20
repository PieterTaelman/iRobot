using Irb.Core.Domain.Robots;
using Irb.Core.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Irb.Core.Infrastructure.Persistence.Configurations;

internal sealed class DbRobotConfiguration : IEntityTypeConfiguration<DbRobot>
{
    public void Configure(EntityTypeBuilder<DbRobot> builder)
    {
        builder.ToTable("Robot", "dbo");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();

        builder.Property(x => x.Name)
            .IsRequired()
            .HasMaxLength(Robot.NameMaxLength);

        builder.Property(x => x.ApiKeyHash)
            .IsRequired()
            .HasMaxLength(Robot.ApiKeyHashLength);

        builder.Property(x => x.FirmwareVersion)
            .HasMaxLength(Robot.FirmwareVersionMaxLength);

        builder.Property(x => x.DirectHost)
            .HasMaxLength(Robot.DirectHostMaxLength);

        builder.Property(x => x.CreatedBy)
            .IsRequired()
            .HasMaxLength(Robot.AuditUserMaxLength);

        builder.Property(x => x.ModifiedBy)
            .HasMaxLength(Robot.AuditUserMaxLength);

        builder.Property(x => x.RowVersion)
            .IsRowVersion();
    }
}
