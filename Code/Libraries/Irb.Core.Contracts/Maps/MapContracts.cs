namespace Irb.Core.Contracts.Maps;

public sealed record PointDto(double X, double Y);

public sealed record MapSummaryResponse(
    Guid Id,
    Guid RobotId,
    string Name,
    int Version,
    int WorkAreaCount,
    int NoGoZoneCount,
    int ChannelCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ModifiedAt,
    string RowVersion);

public sealed record WorkAreaResponse(
    Guid Id,
    string Name,
    IReadOnlyList<PointDto> Polygon,
    string Source,
    bool CleanByDefault,
    double AreaSquareMeters,
    string RowVersion);

public sealed record NoGoZoneResponse(
    Guid Id,
    string Name,
    IReadOnlyList<PointDto> Polygon,
    string Source,
    string RowVersion);

public sealed record ChannelResponse(
    Guid Id,
    string Name,
    IReadOnlyList<PointDto> Polyline,
    int WidthMm,
    string RowVersion);

public sealed record MapDetailResponse(
    Guid Id,
    Guid RobotId,
    string Name,
    int Version,
    double DockX,
    double DockY,
    IReadOnlyList<WorkAreaResponse> WorkAreas,
    IReadOnlyList<NoGoZoneResponse> NoGoZones,
    IReadOnlyList<ChannelResponse> Channels,
    DateTimeOffset CreatedAt,
    string CreatedBy,
    DateTimeOffset? ModifiedAt,
    string? ModifiedBy,
    string RowVersion);

public sealed record CreateMapRequest(Guid RobotId, string Name);

public sealed record RenameMapRequest(string Name, string RowVersion);

public sealed record UpsertWorkAreaRequest(
    string Name,
    IReadOnlyList<PointDto> Polygon,
    string Source = "Driven",
    bool CleanByDefault = true);

public sealed record UpsertNoGoZoneRequest(
    string Name,
    IReadOnlyList<PointDto> Polygon,
    string Source = "Drawn");

public sealed record UpsertChannelRequest(
    string Name,
    IReadOnlyList<PointDto> Polyline,
    int WidthMm = 400);
