using Irb.Core.Domain.Common;
using Irb.Core.Domain.Common.Geometry;

namespace Irb.Core.Domain.Maps;

/// <summary>
/// Aggregate root for a home map (origin at the dock). Every child mutation increments <see cref="Version"/>
/// so the robot detects and downloads changes automatically.
/// </summary>
public sealed class Map
{
    public const int NameMaxLength = 100;

    private readonly List<WorkArea> _workAreas;
    private readonly List<NoGoZone> _noGoZones;
    private readonly List<Channel> _channels;

    private Map(
        Guid id,
        Guid robotId,
        string name,
        int version,
        double dockX,
        double dockY,
        List<WorkArea> workAreas,
        List<NoGoZone> noGoZones,
        List<Channel> channels,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion)
    {
        Id = id;
        RobotId = robotId;
        Name = name;
        Version = version;
        DockX = dockX;
        DockY = dockY;
        _workAreas = workAreas;
        _noGoZones = noGoZones;
        _channels = channels;
        CreatedAt = createdAt;
        CreatedBy = createdBy;
        ModifiedAt = modifiedAt;
        ModifiedBy = modifiedBy;
        RowVersion = rowVersion;
    }

    public Guid Id { get; }

    public Guid RobotId { get; }

    public string Name { get; private set; }

    public int Version { get; private set; }

    public double DockX { get; }

    public double DockY { get; }

    public IReadOnlyList<WorkArea> WorkAreas => _workAreas;

    public IReadOnlyList<NoGoZone> NoGoZones => _noGoZones;

    public IReadOnlyList<Channel> Channels => _channels;

    public DateTimeOffset CreatedAt { get; }

    public string CreatedBy { get; }

    public DateTimeOffset? ModifiedAt { get; private set; }

    public string? ModifiedBy { get; private set; }

    public byte[] RowVersion { get; }

    public static Map Create(Guid robotId, string name, DateTimeOffset now, string createdBy)
    {
        if (robotId == Guid.Empty)
        {
            throw new DomainException("Robot ID is required.");
        }

        return new Map(
            Guid.CreateVersion7(),
            robotId,
            MapValidation.ValidateName(name, NameMaxLength, "Map name"),
            version: 1,
            dockX: 0,
            dockY: 0,
            [],
            [],
            [],
            now,
            MapValidation.ValidateUser(createdBy),
            modifiedAt: null,
            modifiedBy: null,
            rowVersion: []);
    }

    public static Map Restore(
        Guid id,
        Guid robotId,
        string name,
        int version,
        double dockX,
        double dockY,
        IEnumerable<WorkArea> workAreas,
        IEnumerable<NoGoZone> noGoZones,
        IEnumerable<Channel> channels,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion) =>
        new(
            id,
            robotId,
            name,
            version,
            dockX,
            dockY,
            workAreas.ToList(),
            noGoZones.ToList(),
            channels.ToList(),
            createdAt,
            createdBy,
            modifiedAt,
            modifiedBy,
            rowVersion);

    public void Rename(string name, DateTimeOffset now, string modifiedBy)
    {
        Name = MapValidation.ValidateName(name, NameMaxLength, "Map name");
        Touch(now, modifiedBy);
    }

    public WorkArea AddWorkArea(
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        bool cleanByDefault,
        DateTimeOffset now,
        string createdBy)
    {
        var area = WorkArea.Create(Id, name, polygon, source, cleanByDefault, now, createdBy);
        _workAreas.Add(area);
        BumpVersion(now, createdBy);
        return area;
    }

    public WorkArea UpdateWorkArea(
        Guid areaId,
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        bool cleanByDefault,
        DateTimeOffset now,
        string modifiedBy)
    {
        var area = _workAreas.FirstOrDefault(x => x.Id == areaId)
            ?? throw new KeyNotFoundException($"Work area '{areaId}' was not found on map '{Id}'.");

        area.Update(name, polygon, source, cleanByDefault, now, modifiedBy);
        BumpVersion(now, modifiedBy);
        return area;
    }

    public void RemoveWorkArea(Guid areaId, DateTimeOffset now, string modifiedBy)
    {
        var removed = _workAreas.RemoveAll(x => x.Id == areaId);
        if (removed == 0)
        {
            throw new KeyNotFoundException($"Work area '{areaId}' was not found on map '{Id}'.");
        }

        BumpVersion(now, modifiedBy);
    }

    public NoGoZone AddNoGoZone(
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        DateTimeOffset now,
        string createdBy)
    {
        var zone = NoGoZone.Create(Id, name, polygon, source, now, createdBy);
        EnsureNoGoIntersectsWorkArea(zone.Polygon);
        _noGoZones.Add(zone);
        BumpVersion(now, createdBy);
        return zone;
    }

    public NoGoZone UpdateNoGoZone(
        Guid zoneId,
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        DateTimeOffset now,
        string modifiedBy)
    {
        var zone = _noGoZones.FirstOrDefault(x => x.Id == zoneId)
            ?? throw new KeyNotFoundException($"No-go zone '{zoneId}' was not found on map '{Id}'.");

        zone.Update(name, polygon, source, now, modifiedBy);
        EnsureNoGoIntersectsWorkArea(zone.Polygon);
        BumpVersion(now, modifiedBy);
        return zone;
    }

    public void RemoveNoGoZone(Guid zoneId, DateTimeOffset now, string modifiedBy)
    {
        var removed = _noGoZones.RemoveAll(x => x.Id == zoneId);
        if (removed == 0)
        {
            throw new KeyNotFoundException($"No-go zone '{zoneId}' was not found on map '{Id}'.");
        }

        BumpVersion(now, modifiedBy);
    }

    public Channel AddChannel(
        string name,
        IReadOnlyList<GeoPoint> polyline,
        int widthMm,
        DateTimeOffset now,
        string createdBy)
    {
        var channel = Channel.Create(Id, name, polyline, widthMm, now, createdBy);
        EnsureChannelEndpointsNearWorkAreas(channel.Polyline);
        _channels.Add(channel);
        BumpVersion(now, createdBy);
        return channel;
    }

    public Channel UpdateChannel(
        Guid channelId,
        string name,
        IReadOnlyList<GeoPoint> polyline,
        int widthMm,
        DateTimeOffset now,
        string modifiedBy)
    {
        var channel = _channels.FirstOrDefault(x => x.Id == channelId)
            ?? throw new KeyNotFoundException($"Channel '{channelId}' was not found on map '{Id}'.");

        channel.Update(name, polyline, widthMm, now, modifiedBy);
        EnsureChannelEndpointsNearWorkAreas(channel.Polyline);
        BumpVersion(now, modifiedBy);
        return channel;
    }

    public void RemoveChannel(Guid channelId, DateTimeOffset now, string modifiedBy)
    {
        var removed = _channels.RemoveAll(x => x.Id == channelId);
        if (removed == 0)
        {
            throw new KeyNotFoundException($"Channel '{channelId}' was not found on map '{Id}'.");
        }

        BumpVersion(now, modifiedBy);
    }

    public void BumpVersion(DateTimeOffset now, string modifiedBy)
    {
        Version++;
        Touch(now, modifiedBy);
    }

    private void Touch(DateTimeOffset now, string modifiedBy)
    {
        ModifiedAt = now;
        ModifiedBy = MapValidation.ValidateUser(modifiedBy);
    }

    private void EnsureNoGoIntersectsWorkArea(IReadOnlyList<GeoPoint> polygon)
    {
        if (_workAreas.Count == 0)
        {
            throw new DomainException("Add a work area before creating a no-go zone.");
        }

        var overlapsAny = _workAreas.Any(area => PolygonGeometry.PolygonsOverlapOrTouch(area.Polygon, polygon));
        if (!overlapsAny)
        {
            throw new DomainException("A no-go zone must lie at least partly inside a work area.");
        }
    }

    private void EnsureChannelEndpointsNearWorkAreas(IReadOnlyList<GeoPoint> polyline)
    {
        if (_workAreas.Count == 0)
        {
            throw new DomainException("Add work areas before creating a channel.");
        }

        var start = polyline[0];
        var end = polyline[^1];

        var startNear = _workAreas.Any(a => PolygonGeometry.DistanceToPolygon(a.Polygon, start) <= Channel.MaxEndpointDistanceMm);
        var endNear = _workAreas.Any(a => PolygonGeometry.DistanceToPolygon(a.Polygon, end) <= Channel.MaxEndpointDistanceMm);

        if (!startNear || !endNear)
        {
            throw new DomainException(
                $"Both ends of a channel must be within {Channel.MaxEndpointDistanceMm:0} mm of a work area.");
        }
    }
}
