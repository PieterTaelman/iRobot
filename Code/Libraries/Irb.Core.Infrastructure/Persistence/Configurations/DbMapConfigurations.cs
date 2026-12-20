using Irb.Core.Domain.Maps;
using Irb.Core.Infrastructure.Persistence.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Irb.Core.Infrastructure.Persistence.Configurations;

internal sealed class DbMapConfiguration : IEntityTypeConfiguration<DbMap>
{
    public void Configure(EntityTypeBuilder<DbMap> builder)
    {
        builder.ToTable("Map", "dbo");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Name).HasMaxLength(Map.NameMaxLength).IsRequired();
        builder.Property(x => x.CreatedBy).HasMaxLength(100).IsRequired();
        builder.Property(x => x.ModifiedBy).HasMaxLength(100);
        builder.Property(x => x.RowVersion).IsRowVersion();

        builder.HasMany(x => x.WorkAreas).WithOne().HasForeignKey(x => x.MapId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(x => x.NoGoZones).WithOne().HasForeignKey(x => x.MapId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(x => x.Channels).WithOne().HasForeignKey(x => x.MapId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class DbWorkAreaConfiguration : IEntityTypeConfiguration<DbWorkArea>
{
    public void Configure(EntityTypeBuilder<DbWorkArea> builder)
    {
        builder.ToTable("WorkArea", "dbo");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Name).HasMaxLength(WorkArea.NameMaxLength).IsRequired();
        builder.Property(x => x.PolygonJson).IsRequired();
        builder.Property(x => x.Source).HasMaxLength(20).IsRequired();
        builder.Property(x => x.CreatedBy).HasMaxLength(100).IsRequired();
        builder.Property(x => x.ModifiedBy).HasMaxLength(100);
        builder.Property(x => x.RowVersion).IsRowVersion();
    }
}

internal sealed class DbNoGoZoneConfiguration : IEntityTypeConfiguration<DbNoGoZone>
{
    public void Configure(EntityTypeBuilder<DbNoGoZone> builder)
    {
        builder.ToTable("NoGoZone", "dbo");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Name).HasMaxLength(NoGoZone.NameMaxLength).IsRequired();
        builder.Property(x => x.PolygonJson).IsRequired();
        builder.Property(x => x.Source).HasMaxLength(20).IsRequired();
        builder.Property(x => x.CreatedBy).HasMaxLength(100).IsRequired();
        builder.Property(x => x.ModifiedBy).HasMaxLength(100);
        builder.Property(x => x.RowVersion).IsRowVersion();
    }
}

internal sealed class DbChannelConfiguration : IEntityTypeConfiguration<DbChannel>
{
    public void Configure(EntityTypeBuilder<DbChannel> builder)
    {
        builder.ToTable("Channel", "dbo");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Name).HasMaxLength(Channel.NameMaxLength).IsRequired();
        builder.Property(x => x.PolylineJson).IsRequired();
        builder.Property(x => x.CreatedBy).HasMaxLength(100).IsRequired();
        builder.Property(x => x.ModifiedBy).HasMaxLength(100);
        builder.Property(x => x.RowVersion).IsRowVersion();
    }
}
