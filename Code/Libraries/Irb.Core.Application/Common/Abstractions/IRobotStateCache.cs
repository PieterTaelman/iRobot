using Irb.Core.Contracts.Remote;

namespace Irb.Core.Application.Common.Abstractions;

/// <summary>
/// In-memory cache of live robot connectivity and latest telemetry (never persisted at 10 Hz).
/// Also throttles SignalR telemetry broadcasts to at most 5 Hz per robot.
/// </summary>
public interface IRobotStateCache
{
    void MarkConnected(Guid robotId, string? firmwareVersion, int? mapVersion, DateTimeOffset now);

    void MarkDisconnected(Guid robotId);

    void UpdateMapVersion(Guid robotId, int mapVersion);

    bool RecordTelemetryAndShouldBroadcast(Guid robotId, RobotTelemetryDto telemetry, DateTimeOffset now);

    RobotStatusResponse GetStatus(Guid robotId);

    bool IsConnected(Guid robotId);
}
