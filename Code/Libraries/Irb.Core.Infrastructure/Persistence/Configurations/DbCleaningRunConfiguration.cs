using Irb.Core.Domain.Runs;
using Irb.Core.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Irb.Core.Infrastructure.Persistence.Configurations;

internal sealed class DbCleaningRunConfiguration : IEntityTypeConfiguration<DbCleaningRun>
{
    public void Configure(EntityTypeBuilder<DbCleaningRun> builder)
    {
        builder.ToTable("CleaningRun", "dbo");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.AreaIdsJson).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.AbortReason).HasMaxLength(CleaningRun.AbortReasonMaxLength);
        builder.Property(x => x.CreatedBy).HasMaxLength(100).IsRequired();
        builder.Property(x => x.ModifiedBy).HasMaxLength(100);
        builder.Property(x => x.RowVersion).IsRowVersion();
    }
}
