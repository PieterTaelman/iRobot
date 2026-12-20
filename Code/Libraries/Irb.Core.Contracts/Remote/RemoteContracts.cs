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

public sealed record RobotStatusResponse(
    Guid RobotId,
    bool Connected,
    string? FirmwareVersion,
    int? MapVersion,
    DateTimeOffset? ConnectedAt,
    DateTimeOffset? LastTelemetryAt,
    RobotTelemetryDto? Telemetry);
