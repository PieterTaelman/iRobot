namespace Irb.Core.Contracts.Remote;

public sealed record DriveCommandRequest(int Left, int Right, int Seq = 0);

public sealed record MappingCommandRequest(string Command, string? Kind = null, bool? On = null);

public sealed record TagScanRequest(bool On);

/// <summary>How long the robot stays awake after its last use, and below which battery level it may sleep earlier.</summary>
public sealed record RobotSleepSettingsDto(int AwakeMinutes, int MinBatteryPercent);

public sealed record RobotLiveRunDto(
    Guid? RunId,
    string State,
    int Index,
    int Total,
    int Bumps,
    double DistanceMm,
    double CoveragePercent);

public sealed record RobotLiveRecordingDto(
    string Kind,
    int PointCount,
    bool Closable);

public sealed record RobotTelemetryDto(
    double X,
    double Y,
    double Theta,
    int LeftWheel,
    int RightWheel,
    int BatteryPercent,
    string OiMode,
    int Bump,
    int Cliff,
    int WheelDrop,
    RobotLiveRunDto? Run,
    RobotLiveRecordingDto? Recording,
    DateTimeOffset Timestamp,
    RobotSleepSettingsDto? Sleep = null);

/// <summary>
/// A Bluetooth tag the robot hears. Kind is unknown while the tag did not tell its brand.
/// The strength gives a rough distance and never a direction.
/// Model is accessory, airtag, airpods or apple, and null with robot software before 0.12.0.
/// Address, Battery (0 full to 3 very low) and Away (not near its owner's phone) are null before 0.14.0.
/// </summary>
public sealed record RobotTagDto(
    int Id,
    string Kind,
    string Name,
    int Rssi,
    int AgeMs,
    string? Model = null,
    string? Address = null,
    int? Battery = null,
    bool? Away = null);

public sealed record RobotTagScanDto(bool Running, bool Paused, string? Problem, IReadOnlyList<RobotTagDto> Devices);

/// <summary>One shape on the robot's own 320x240 display. Kind is fill, outline, center or left (the last two are text).</summary>
public sealed record RobotScreenItemDto(
    string Kind,
    int X,
    int Y,
    int Width,
    int Height,
    int Radius,
    int Font,
    string Color,
    string? Text);

public sealed record RobotScreenDto(
    int Width,
    int Height,
    string Background,
    IReadOnlyList<RobotScreenItemDto> Items);

public sealed record RobotStatusResponse(
    Guid RobotId,
    bool Connected,
    string? FirmwareVersion,
    int? MapVersion,
    DateTimeOffset? ConnectedAt,
    DateTimeOffset? LastTelemetryAt,
    RobotTelemetryDto? Telemetry);
