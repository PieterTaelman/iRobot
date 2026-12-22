using Irb.Core.Domain.Common.Geometry;
using Irb.Core.Domain.Maps;
using Irb.Core.Infrastructure.Persistence.Entities;

namespace Irb.Core.Infrastructure.Persistence.Mappers;

internal static class MapDbMapper
{
    public static Map ToDomain(DbMap row) =>
        Map.Restore(
            row.Id,
            row.RobotId,
            row.Name,
            row.Version,
            row.DockX,
            row.DockY,
            row.WorkAreas.OrderBy(a => a.CreatedAt).Select(ToDomain),
            row.NoGoZones.OrderBy(z => z.CreatedAt).Select(ToDomain),
            row.Channels.OrderBy(c => c.CreatedAt).Select(ToDomain),
            row.CreatedAt,
            row.CreatedBy,
            row.ModifiedAt,
            row.ModifiedBy,
            row.RowVersion);

    public static DbMap ToDb(Map map) =>
        new()
        {
            Id = map.Id,
            RobotId = map.RobotId,
            Name = map.Name,
            Version = map.Version,
            DockX = map.DockX,
            DockY = map.DockY,
            CreatedAt = map.CreatedAt,
            CreatedBy = map.CreatedBy,
            ModifiedAt = map.ModifiedAt,
            ModifiedBy = map.ModifiedBy,
            WorkAreas = map.WorkAreas.Select(ToDb).ToList(),
            NoGoZones = map.NoGoZones.Select(ToDb).ToList(),
            Channels = map.Channels.Select(ToDb).ToList(),
        };

    private static WorkArea ToDomain(DbWorkArea row) =>
        WorkArea.Restore(
            row.Id,
            row.MapId,
            row.Name,
            PolygonGeometry.DeserializePoints(row.PolygonJson),
            Enum.Parse<GeometrySource>(row.Source, ignoreCase: true),
            row.CleanByDefault,
            row.CreatedAt,
            row.CreatedBy,
            row.ModifiedAt,
            row.ModifiedBy,
            row.RowVersion);

    private static NoGoZone ToDomain(DbNoGoZone row) =>
        NoGoZone.Restore(
            row.Id,
            row.MapId,
            row.Name,
            PolygonGeometry.DeserializePoints(row.PolygonJson),
            Enum.Parse<GeometrySource>(row.Source, ignoreCase: true),
            row.CreatedAt,
            row.CreatedBy,
            row.ModifiedAt,
            row.ModifiedBy,
            row.RowVersion);

    private static Channel ToDomain(DbChannel row) =>
        Channel.Restore(
            row.Id,
            row.MapId,
            row.Name,
            PolygonGeometry.DeserializePoints(row.PolylineJson),
            row.WidthMm,
            row.CreatedAt,
            row.CreatedBy,
            row.ModifiedAt,
            row.ModifiedBy,
            row.RowVersion);

    public static DbWorkArea ToDb(WorkArea area) =>
        new()
        {
            Id = area.Id,
            MapId = area.MapId,
            Name = area.Name,
            PolygonJson = PolygonGeometry.SerializePoints(area.Polygon),
            Source = area.Source.ToString(),
            CleanByDefault = area.CleanByDefault,
            CreatedAt = area.CreatedAt,
            CreatedBy = area.CreatedBy,
            ModifiedAt = area.ModifiedAt,
            ModifiedBy = area.ModifiedBy,
        };

    public static DbNoGoZone ToDb(NoGoZone zone) =>
        new()
        {
            Id = zone.Id,
            MapId = zone.MapId,
            Name = zone.Name,
            PolygonJson = PolygonGeometry.SerializePoints(zone.Polygon),
            Source = zone.Source.ToString(),
            CreatedAt = zone.CreatedAt,
            CreatedBy = zone.CreatedBy,
            ModifiedAt = zone.ModifiedAt,
            ModifiedBy = zone.ModifiedBy,
        };

    public static DbChannel ToDb(Channel channel) =>
        new()
        {
            Id = channel.Id,
            MapId = channel.MapId,
            Name = channel.Name,
            PolylineJson = PolygonGeometry.SerializePoints(channel.Polyline),
            WidthMm = channel.WidthMm,
            CreatedAt = channel.CreatedAt,
            CreatedBy = channel.CreatedBy,
            ModifiedAt = channel.ModifiedAt,
            ModifiedBy = channel.ModifiedBy,
        };
}
