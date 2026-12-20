namespace Irb.Core.Contracts.Robots;

public sealed record RobotResponse(
    Guid Id,
    string Name,
    string? FirmwareVersion,
    DateTimeOffset? LastSeenAt,
    Guid? ActiveMapId,
    string? DirectHost,
    int MaxDriveSpeedMmPerSec,
    int MaxRecordSpeedMmPerSec,
    DateTimeOffset CreatedAt,
    string CreatedBy,
    DateTimeOffset? ModifiedAt,
    string? ModifiedBy,
    string RowVersion);

public sealed record RegisterRobotRequest(
    string Name,
    string? DirectHost = null,
    int? MaxDriveSpeedMmPerSec = null,
    int? MaxRecordSpeedMmPerSec = null);

/// <summary>
/// Returned once when a robot is registered; the plaintext API key is never shown again.
/// </summary>
public sealed record RegisterRobotResponse(RobotResponse Robot, string ApiKey);

public sealed record UpdateRobotRequest(
    string Name,
    string? DirectHost,
    int MaxDriveSpeedMmPerSec,
    int MaxRecordSpeedMmPerSec,
    string RowVersion);

/// <summary>
/// Returned once when an API key is rotated; the plaintext key is not stored.
/// </summary>
public sealed record RotateRobotApiKeyResponse(RobotResponse Robot, string ApiKey);

public sealed record SetActiveMapRequest(Guid? ActiveMapId, string RowVersion);

public sealed record RobotGridRequest
{
    public int Page { get; init; } = 1;

    public int PageSize { get; init; } = 25;

    public string? Search { get; init; }

    public RobotSortField SortBy { get; init; } = RobotSortField.Name;

    public bool SortDescending { get; init; }
}

public enum RobotSortField
{
    Name,
    LastSeenAt,
    CreatedAt,
}

public enum RobotChangeKind
{
    Registered,
    Updated,
    ApiKeyRotated,
    ActiveMapChanged,
    Deleted,
}

public sealed record RobotChangedEvent(Guid RobotId, RobotChangeKind Kind);
