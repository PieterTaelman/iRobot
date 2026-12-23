namespace Irb.Core.Contracts.Remote;

public sealed record DriveCommandRequest(int Left, int Right, int Seq = 0);

public sealed record MappingCommandRequest(string Command, string? Kind = null, bool? On = null);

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
    DateTimeOffset Timestamp);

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
