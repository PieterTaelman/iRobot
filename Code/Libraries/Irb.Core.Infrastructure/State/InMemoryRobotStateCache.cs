using System.Collections.Concurrent;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Contracts.Remote;

namespace Irb.Core.Infrastructure.State;

/// <summary>
/// Thread-safe singleton cache for live robot connectivity and telemetry (5 Hz SignalR broadcast cap).
/// </summary>
public sealed class InMemoryRobotStateCache : IRobotStateCache
{
    private static readonly TimeSpan MinTelemetryBroadcastInterval = TimeSpan.FromMilliseconds(200);

    private readonly ConcurrentDictionary<Guid, Entry> _entries = new();

    public void MarkConnected(Guid robotId, string? firmwareVersion, int? mapVersion, DateTimeOffset now)
    {
        _entries.AddOrUpdate(
            robotId,
            _ => new Entry
            {
                Connected = true,
                FirmwareVersion = firmwareVersion,
                MapVersion = mapVersion,
                ConnectedAt = now,
            },
            (_, existing) => existing with
            {
                Connected = true,
                FirmwareVersion = firmwareVersion ?? existing.FirmwareVersion,
                MapVersion = mapVersion ?? existing.MapVersion,
                ConnectedAt = now,
            });
    }

    public void MarkDisconnected(Guid robotId)
    {
        _entries.AddOrUpdate(
            robotId,
            _ => new Entry { Connected = false },
            (_, existing) => existing with { Connected = false });
    }

    public void UpdateMapVersion(Guid robotId, int mapVersion)
    {
        _entries.AddOrUpdate(
            robotId,
            _ => new Entry { MapVersion = mapVersion },
            (_, existing) => existing with { MapVersion = mapVersion });
    }

    public bool RecordTelemetryAndShouldBroadcast(Guid robotId, RobotTelemetryDto telemetry, DateTimeOffset now)
    {
        var shouldBroadcast = false;
        _entries.AddOrUpdate(
            robotId,
            _ =>
            {
                shouldBroadcast = true;
                return new Entry
                {
                    Connected = true,
                    ConnectedAt = now,
                    LastTelemetryAt = now,
                    LastBroadcastAt = now,
                    Telemetry = telemetry,
                };
            },
            (_, existing) =>
            {
                shouldBroadcast = existing.LastBroadcastAt is null
                    || (now - existing.LastBroadcastAt.Value) >= MinTelemetryBroadcastInterval;
                return existing with
                {
                    Connected = true,
                    LastTelemetryAt = now,
                    LastBroadcastAt = shouldBroadcast ? now : existing.LastBroadcastAt,
                    Telemetry = telemetry,
                };
            });

        return shouldBroadcast;
    }

    public RobotStatusResponse GetStatus(Guid robotId)
    {
        if (!_entries.TryGetValue(robotId, out var entry))
        {
            return new RobotStatusResponse(robotId, false, null, null, null, null, null);
        }

        return new RobotStatusResponse(
            robotId,
            entry.Connected,
            entry.FirmwareVersion,
            entry.MapVersion,
            entry.ConnectedAt,
            entry.LastTelemetryAt,
            entry.Telemetry);
    }

    public bool IsConnected(Guid robotId) =>
        _entries.TryGetValue(robotId, out var entry) && entry.Connected;

    private sealed record Entry
    {
        public bool Connected { get; init; }
        public string? FirmwareVersion { get; init; }
        public int? MapVersion { get; init; }
        public DateTimeOffset? ConnectedAt { get; init; }
        public DateTimeOffset? LastTelemetryAt { get; init; }
        public DateTimeOffset? LastBroadcastAt { get; init; }
        public RobotTelemetryDto? Telemetry { get; init; }
    }
}
