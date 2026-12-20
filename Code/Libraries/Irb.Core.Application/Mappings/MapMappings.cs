using Irb.Core.Contracts.Maps;
using Irb.Core.Domain.Common.Geometry;
using Irb.Core.Domain.Maps;

namespace Irb.Core.Application.Mappings;

public static class MapMappings
{
    public static MapSummaryResponse ToSummary(this Map map) =>
        new(
            map.Id,
            map.RobotId,
            map.Name,
            map.Version,
            map.WorkAreas.Count,
            map.NoGoZones.Count,
            map.Channels.Count,
            map.CreatedAt,
            map.ModifiedAt,
            Convert.ToBase64String(map.RowVersion));

    public static MapDetailResponse ToDetail(this Map map) =>
        new(
            map.Id,
            map.RobotId,
            map.Name,
            map.Version,
            map.DockX,
            map.DockY,
            map.WorkAreas.Select(ToResponse).ToList(),
            map.NoGoZones.Select(ToResponse).ToList(),
            map.Channels.Select(ToResponse).ToList(),
            map.CreatedAt,
            map.CreatedBy,
            map.ModifiedAt,
            map.ModifiedBy,
            Convert.ToBase64String(map.RowVersion));

    public static WorkAreaResponse ToResponse(this WorkArea area) =>
        new(
            area.Id,
            area.Name,
            area.Polygon.ToDtos(),
            area.Source.ToString(),
            area.CleanByDefault,
            Math.Round(PolygonGeometry.AreaSquareMeters(area.Polygon), 2),
            Convert.ToBase64String(area.RowVersion));

    public static NoGoZoneResponse ToResponse(this NoGoZone zone) =>
        new(
            zone.Id,
            zone.Name,
            zone.Polygon.ToDtos(),
            zone.Source.ToString(),
            Convert.ToBase64String(zone.RowVersion));

    public static ChannelResponse ToResponse(this Channel channel) =>
        new(
            channel.Id,
            channel.Name,
            channel.Polyline.ToDtos(),
            channel.WidthMm,
            Convert.ToBase64String(channel.RowVersion));

    public static IReadOnlyList<PointDto> ToDtos(this IReadOnlyList<GeoPoint> points) =>
        points.Select(p => new PointDto(p.X, p.Y)).ToList();

    public static IReadOnlyList<GeoPoint> ToDomain(this IReadOnlyList<PointDto> points) =>
        points.Select(p => new GeoPoint(p.X, p.Y)).ToList();

    public static GeometrySource ParseSource(string? source) =>
        Enum.TryParse<GeometrySource>(source, ignoreCase: true, out var parsed)
            ? parsed
            : GeometrySource.Drawn;
}
