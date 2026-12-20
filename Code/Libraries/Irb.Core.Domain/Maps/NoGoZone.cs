using Irb.Core.Domain.Common;
using Irb.Core.Domain.Common.Geometry;

namespace Irb.Core.Domain.Maps;

/// <summary>
/// An off-limit island that the robot never enters during cleaning.
/// </summary>
public sealed class NoGoZone
{
    public const int NameMaxLength = 100;
    public const int MinCorners = 3;

    private NoGoZone(
        Guid id,
        Guid mapId,
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion)
    {
        Id = id;
        MapId = mapId;
        Name = name;
        Polygon = polygon;
        Source = source;
        CreatedAt = createdAt;
        CreatedBy = createdBy;
        ModifiedAt = modifiedAt;
        ModifiedBy = modifiedBy;
        RowVersion = rowVersion;
    }

    public Guid Id { get; }

    public Guid MapId { get; }

    public string Name { get; private set; }

    public IReadOnlyList<GeoPoint> Polygon { get; private set; }

    public GeometrySource Source { get; private set; }

    public DateTimeOffset CreatedAt { get; }

    public string CreatedBy { get; }

    public DateTimeOffset? ModifiedAt { get; private set; }

    public string? ModifiedBy { get; private set; }

    public byte[] RowVersion { get; }

    public static NoGoZone Create(
        Guid mapId,
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        DateTimeOffset now,
        string createdBy)
    {
        var cleanName = MapValidation.ValidateName(name, NameMaxLength, "No-go zone name");
        var validPoly = ValidatePolygon(polygon);

        return new NoGoZone(
            Guid.CreateVersion7(),
            mapId,
            cleanName,
            validPoly,
            source,
            now,
            MapValidation.ValidateUser(createdBy),
            modifiedAt: null,
            modifiedBy: null,
            rowVersion: []);
    }

    public static NoGoZone Restore(
        Guid id,
        Guid mapId,
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion) =>
        new(
            id,
            mapId,
            name,
            polygon,
            source,
            createdAt,
            createdBy,
            modifiedAt,
            modifiedBy,
            rowVersion);

    public void Update(
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        DateTimeOffset now,
        string modifiedBy)
    {
        Name = MapValidation.ValidateName(name, NameMaxLength, "No-go zone name");
        Polygon = ValidatePolygon(polygon);
        Source = source;
        ModifiedAt = now;
        ModifiedBy = MapValidation.ValidateUser(modifiedBy);
    }

    private static IReadOnlyList<GeoPoint> ValidatePolygon(IReadOnlyList<GeoPoint> polygon)
    {
        if (polygon is null || polygon.Count < MinCorners)
        {
            throw new DomainException($"A no-go zone needs at least {MinCorners} corners.");
        }

        if (PolygonGeometry.IsSelfIntersecting(polygon))
        {
            throw new DomainException("A no-go zone polygon must not cross itself.");
        }

        return polygon.ToArray();
    }
}
