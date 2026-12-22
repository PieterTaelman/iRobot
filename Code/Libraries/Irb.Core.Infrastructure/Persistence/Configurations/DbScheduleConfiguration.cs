using Irb.Core.Domain.Schedules;
using Irb.Core.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Irb.Core.Infrastructure.Persistence.Configurations;

internal sealed class DbScheduleConfiguration : IEntityTypeConfiguration<DbSchedule>
{
    public void Configure(EntityTypeBuilder<DbSchedule> builder)
    {
        builder.ToTable("Schedule", "dbo");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Name).HasMaxLength(Schedule.NameMaxLength).IsRequired();
        builder.Property(x => x.AreaIdsJson).IsRequired();
        builder.Property(x => x.CreatedBy).HasMaxLength(100).IsRequired();
        builder.Property(x => x.ModifiedBy).HasMaxLength(100);
        builder.Property(x => x.RowVersion).IsRowVersion();
    }
}
