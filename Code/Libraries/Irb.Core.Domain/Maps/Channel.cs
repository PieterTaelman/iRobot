using Irb.Core.Domain.Common;
using Irb.Core.Domain.Common.Geometry;

namespace Irb.Core.Domain.Maps;

/// <summary>
/// A driven corridor connecting two work areas through a doorway or hallway.
/// </summary>
public sealed class Channel
{
    public const int NameMaxLength = 100;
    public const int MinPoints = 2;
    public const int DefaultWidthMm = 400;
    public const int MinWidthMm = 200;
    public const int MaxWidthMm = 1000;
    public const double MaxEndpointDistanceMm = 500.0;

    private Channel(
        Guid id,
        Guid mapId,
        string name,
        IReadOnlyList<GeoPoint> polyline,
        int widthMm,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion)
    {
        Id = id;
        MapId = mapId;
        Name = name;
        Polyline = polyline;
        WidthMm = widthMm;
        CreatedAt = createdAt;
        CreatedBy = createdBy;
        ModifiedAt = modifiedAt;
        ModifiedBy = modifiedBy;
        RowVersion = rowVersion;
    }

    public Guid Id { get; }

    public Guid MapId { get; }

    public string Name { get; private set; }

    public IReadOnlyList<GeoPoint> Polyline { get; private set; }

    public int WidthMm { get; private set; }

    public DateTimeOffset CreatedAt { get; }

    public string CreatedBy { get; }

    public DateTimeOffset? ModifiedAt { get; private set; }

    public string? ModifiedBy { get; private set; }

    public byte[] RowVersion { get; }

    public static Channel Create(
        Guid mapId,
        string name,
        IReadOnlyList<GeoPoint> polyline,
        int widthMm,
        DateTimeOffset now,
        string createdBy)
    {
        var cleanName = MapValidation.ValidateName(name, NameMaxLength, "Channel name");
        var validLine = ValidatePolyline(polyline);
        ValidateWidth(widthMm);

        return new Channel(
            Guid.CreateVersion7(),
            mapId,
            cleanName,
            validLine,
            widthMm,
            now,
            MapValidation.ValidateUser(createdBy),
            modifiedAt: null,
            modifiedBy: null,
            rowVersion: []);
    }

    public static Channel Restore(
        Guid id,
        Guid mapId,
        string name,
        IReadOnlyList<GeoPoint> polyline,
        int widthMm,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion) =>
        new(id, mapId, name, polyline, widthMm, createdAt, createdBy, modifiedAt, modifiedBy, rowVersion);

    public void Update(
        string name,
        IReadOnlyList<GeoPoint> polyline,
        int widthMm,
        DateTimeOffset now,
        string modifiedBy)
    {
        Name = MapValidation.ValidateName(name, NameMaxLength, "Channel name");
        Polyline = ValidatePolyline(polyline);
        ValidateWidth(widthMm);
        WidthMm = widthMm;
        ModifiedAt = now;
        ModifiedBy = MapValidation.ValidateUser(modifiedBy);
    }

    private static IReadOnlyList<GeoPoint> ValidatePolyline(IReadOnlyList<GeoPoint> polyline)
    {
        if (polyline is null || polyline.Count < MinPoints)
        {
            throw new DomainException($"A channel needs at least {MinPoints} points.");
        }

        return polyline.ToArray();
    }

    private static void ValidateWidth(int widthMm)
    {
        if (widthMm < MinWidthMm || widthMm > MaxWidthMm)
        {
            throw new DomainException($"Channel width must be between {MinWidthMm} and {MaxWidthMm} mm.");
        }
    }
}
