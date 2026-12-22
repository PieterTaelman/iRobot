using Irb.Core.Application.Common.Exceptions;
using Irb.Core.Application.Repositories;
using Irb.Core.Domain.Common.Geometry;
using Irb.Core.Domain.Maps;
using Irb.Core.Infrastructure.Persistence;
using Irb.Core.Infrastructure.Persistence.Mappers;
using Microsoft.EntityFrameworkCore;

namespace Irb.Core.Infrastructure.Repositories;

internal sealed class MapRepository(IRobotDbContext context) : IMapRepository
{
    public async Task<Map?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var row = await context.Maps
            .AsNoTracking()
            .Include(x => x.WorkAreas)
            .Include(x => x.NoGoZones)
            .Include(x => x.Channels)
            .AsSplitQuery()
            .SingleOrDefaultAsync(x => x.Id == id, cancellationToken);

        return row is null ? null : MapDbMapper.ToDomain(row);
    }

    public async Task<IReadOnlyList<Map>> GetByRobotIdAsync(Guid? robotId, CancellationToken cancellationToken)
    {
        var query = context.Maps
            .AsNoTracking()
            .Include(x => x.WorkAreas)
            .Include(x => x.NoGoZones)
            .Include(x => x.Channels)
            .AsSplitQuery();

        if (robotId is not null)
        {
            query = query.Where(x => x.RobotId == robotId.Value);
        }

        var rows = await query.OrderBy(x => x.Name).ToListAsync(cancellationToken);
        return rows.Select(MapDbMapper.ToDomain).ToList();
    }

    public async Task AddAsync(Map map, CancellationToken cancellationToken)
    {
        await context.Maps.AddAsync(MapDbMapper.ToDb(map), cancellationToken);
    }

    public async Task UpdateAsync(Map map, CancellationToken cancellationToken)
    {
        var row = await context.Maps
            .Include(x => x.WorkAreas)
            .Include(x => x.NoGoZones)
            .Include(x => x.Channels)
            .AsSplitQuery()
            .SingleOrDefaultAsync(x => x.Id == map.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Map '{map.Id}' was not found.");

        row.Name = map.Name;
        row.Version = map.Version;
        row.ModifiedAt = map.ModifiedAt;
        row.ModifiedBy = map.ModifiedBy;
        context.Entry(row).Property(x => x.RowVersion).OriginalValue = map.RowVersion;

        SyncWorkAreas(map, row);
        SyncNoGoZones(map, row);
        SyncChannels(map, row);
    }

    public async Task DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        var row = await context.Maps.SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (row is not null)
        {
            context.Maps.Remove(row);
        }
    }

    public async Task SaveChangesAsync(CancellationToken cancellationToken)
    {
        try
        {
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConcurrencyException($"The map was changed by another request: {exception.Message}");
        }
    }

    private void SyncWorkAreas(Map map, Persistence.Entities.DbMap row)
    {
        var desiredIds = map.WorkAreas.Select(a => a.Id).ToHashSet();
        var toRemove = row.WorkAreas.Where(a => !desiredIds.Contains(a.Id)).ToList();
        context.WorkAreas.RemoveRange(toRemove);

        foreach (var area in map.WorkAreas)
        {
            var existing = row.WorkAreas.FirstOrDefault(a => a.Id == area.Id);
            if (existing is null)
            {
                context.WorkAreas.Add(MapDbMapper.ToDb(area));
            }
            else
            {
                existing.Name = area.Name;
                existing.PolygonJson = PolygonGeometry.SerializePoints(area.Polygon);
                existing.Source = area.Source.ToString();
                existing.CleanByDefault = area.CleanByDefault;
                existing.ModifiedAt = area.ModifiedAt;
                existing.ModifiedBy = area.ModifiedBy;
            }
        }
    }

    private void SyncNoGoZones(Map map, Persistence.Entities.DbMap row)
    {
        var desiredIds = map.NoGoZones.Select(z => z.Id).ToHashSet();
        var toRemove = row.NoGoZones.Where(z => !desiredIds.Contains(z.Id)).ToList();
        context.NoGoZones.RemoveRange(toRemove);

        foreach (var zone in map.NoGoZones)
        {
            var existing = row.NoGoZones.FirstOrDefault(z => z.Id == zone.Id);
            if (existing is null)
            {
                context.NoGoZones.Add(MapDbMapper.ToDb(zone));
            }
            else
            {
                existing.Name = zone.Name;
                existing.PolygonJson = PolygonGeometry.SerializePoints(zone.Polygon);
                existing.Source = zone.Source.ToString();
                existing.ModifiedAt = zone.ModifiedAt;
                existing.ModifiedBy = zone.ModifiedBy;
            }
        }
    }

    private void SyncChannels(Map map, Persistence.Entities.DbMap row)
    {
        var desiredIds = map.Channels.Select(c => c.Id).ToHashSet();
        var toRemove = row.Channels.Where(c => !desiredIds.Contains(c.Id)).ToList();
        context.Channels.RemoveRange(toRemove);

        foreach (var channel in map.Channels)
        {
            var existing = row.Channels.FirstOrDefault(c => c.Id == channel.Id);
            if (existing is null)
            {
                context.Channels.Add(MapDbMapper.ToDb(channel));
            }
            else
            {
                existing.Name = channel.Name;
                existing.PolylineJson = PolygonGeometry.SerializePoints(channel.Polyline);
                existing.WidthMm = channel.WidthMm;
                existing.ModifiedAt = channel.ModifiedAt;
                existing.ModifiedBy = channel.ModifiedBy;
            }
        }
    }
}
