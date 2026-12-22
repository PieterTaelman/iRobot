using Irb.Core.Domain.Common;
using Irb.Core.Domain.Common.Geometry;

namespace Irb.Core.Domain.Maps;

/// <summary>
/// A cleanable room or zone boundary belonging to a map.
/// </summary>
public sealed class WorkArea
{
    public const int NameMaxLength = 100;
    public const int MinCorners = 3;
    public const double MinAreaSquareMeters = 0.5;

    private WorkArea(
        Guid id,
        Guid mapId,
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        bool cleanByDefault,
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
        CleanByDefault = cleanByDefault;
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

    public bool CleanByDefault { get; private set; }

    public DateTimeOffset CreatedAt { get; }

    public string CreatedBy { get; }

    public DateTimeOffset? ModifiedAt { get; private set; }

    public string? ModifiedBy { get; private set; }

    public byte[] RowVersion { get; }

    public static WorkArea Create(
        Guid mapId,
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        bool cleanByDefault,
        DateTimeOffset now,
        string createdBy)
    {
        var cleanName = MapValidation.ValidateName(name, NameMaxLength, "Work area name");
        var validPoly = ValidatePolygon(polygon);

        return new WorkArea(
            Guid.CreateVersion7(),
            mapId,
            cleanName,
            validPoly,
            source,
            cleanByDefault,
            now,
            MapValidation.ValidateUser(createdBy),
            modifiedAt: null,
            modifiedBy: null,
            rowVersion: []);
    }

    public static WorkArea Restore(
        Guid id,
        Guid mapId,
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        bool cleanByDefault,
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
            cleanByDefault,
            createdAt,
            createdBy,
            modifiedAt,
            modifiedBy,
            rowVersion);

    public void Update(
        string name,
        IReadOnlyList<GeoPoint> polygon,
        GeometrySource source,
        bool cleanByDefault,
        DateTimeOffset now,
        string modifiedBy)
    {
        Name = MapValidation.ValidateName(name, NameMaxLength, "Work area name");
        Polygon = ValidatePolygon(polygon);
        Source = source;
        CleanByDefault = cleanByDefault;
        ModifiedAt = now;
        ModifiedBy = MapValidation.ValidateUser(modifiedBy);
    }

    private static IReadOnlyList<GeoPoint> ValidatePolygon(IReadOnlyList<GeoPoint> polygon)
    {
        if (polygon is null || polygon.Count < MinCorners)
        {
            throw new DomainException($"A work area needs at least {MinCorners} corners.");
        }

        if (PolygonGeometry.IsSelfIntersecting(polygon))
        {
            throw new DomainException("A work area polygon must not cross itself.");
        }

        var area = PolygonGeometry.AreaSquareMeters(polygon);
        if (area < MinAreaSquareMeters)
        {
            throw new DomainException(
                $"A work area must be at least {MinAreaSquareMeters:0.0} m² (got {area:0.00} m²).");
        }

        return polygon.ToArray();
    }
}
