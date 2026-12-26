using Irb.Core.Domain.Maps;

namespace Irb.Core.Application.Common.Abstractions;

/// <summary>
/// Abstraction over the live WebSocket connection to a robot (/ws/robot).
/// Handlers never touch WebSockets directly; offline robots throw <see cref="Domain.Common.DomainException"/>.
/// </summary>
public interface IRobotGateway
{
    bool IsConnected(Guid robotId);

    ValueTask SendDriveAsync(Guid robotId, int left, int right, int seq, CancellationToken cancellationToken);

    ValueTask SendStopAsync(Guid robotId, CancellationToken cancellationToken);

    ValueTask SendDockAsync(Guid robotId, CancellationToken cancellationToken);

    ValueTask SendModeAsync(Guid robotId, string mode, CancellationToken cancellationToken);

    ValueTask SendMappingCommandAsync(
        Guid robotId,
        string command,
        string? kind,
        bool? on,
        CancellationToken cancellationToken);

    ValueTask SendSleepSettingsAsync(
        Guid robotId,
        int awakeMinutes,
        int minBatteryPercent,
        CancellationToken cancellationToken);

    ValueTask SendTagScanAsync(Guid robotId, bool on, CancellationToken cancellationToken);

    ValueTask SyncMapAsync(Guid robotId, Map map, CancellationToken cancellationToken);

    /// <summary>Replaces the map on the robot by an empty one.</summary>
    ValueTask ClearMapAsync(Guid robotId, CancellationToken cancellationToken);

    ValueTask StartRunAsync(
        Guid robotId,
        Guid runId,
        IReadOnlyList<Guid> areaIds,
        bool cleaningMotors,
        CancellationToken cancellationToken);

    ValueTask StopRunAsync(Guid robotId, Guid runId, CancellationToken cancellationToken);
}
