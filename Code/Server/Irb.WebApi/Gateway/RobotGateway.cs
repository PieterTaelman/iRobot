using System.Collections.Concurrent;
using System.Net;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Domain.Common;
using Irb.Core.Domain.Maps;

namespace Irb.WebApi.Gateway;

/// <summary>
/// Manages active robot WebSocket connections (/ws/robot) and serializes JSON commands to each socket safely.
/// </summary>
public sealed class RobotGateway : IRobotGateway
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly ConcurrentDictionary<Guid, RobotSocketSession> _sessions = new();

    public bool IsConnected(Guid robotId) =>
        _sessions.TryGetValue(robotId, out var session) && session.Socket.State == WebSocketState.Open;

    /// <summary>Where the robot connects from on the home network, or null when it is offline.</summary>
    public IPAddress? GetRemoteAddress(Guid robotId) =>
        IsConnected(robotId) && _sessions.TryGetValue(robotId, out var session) ? session.RemoteAddress : null;

    public RobotSocketSession Register(Guid robotId, WebSocket socket, IPAddress? remoteAddress = null)
    {
        // An IPv4 address can arrive wrapped in IPv6, which is not usable in a URL.
        var address = remoteAddress is { IsIPv4MappedToIPv6: true } ? remoteAddress.MapToIPv4() : remoteAddress;
        var session = new RobotSocketSession(robotId, socket, address);
        if (_sessions.TryRemove(robotId, out var previous))
        {
            previous.Dispose();
        }

        _sessions[robotId] = session;
        return session;
    }

    public void Unregister(Guid robotId, RobotSocketSession session)
    {
        if (_sessions.TryGetValue(robotId, out var current) && ReferenceEquals(current, session))
        {
            _sessions.TryRemove(robotId, out _);
        }

        session.Dispose();
    }

    public ValueTask SendDriveAsync(Guid robotId, int left, int right, int seq, CancellationToken cancellationToken) =>
        SendAsync(robotId, new { t = "drive", l = left, r = right, seq }, cancellationToken);

    public ValueTask SendStopAsync(Guid robotId, CancellationToken cancellationToken) =>
        SendAsync(robotId, new { t = "stop" }, cancellationToken);

    public ValueTask SendDockAsync(Guid robotId, CancellationToken cancellationToken) =>
        SendAsync(robotId, new { t = "dock" }, cancellationToken);

    public ValueTask SendModeAsync(Guid robotId, string mode, CancellationToken cancellationToken) =>
        SendAsync(robotId, new { t = "mode", m = mode }, cancellationToken);

    public ValueTask SendMappingCommandAsync(
        Guid robotId,
        string command,
        string? kind,
        bool? on,
        CancellationToken cancellationToken)
    {
        object payload = command switch
        {
            "rec.start" => new { t = "rec.start", kind = kind ?? "boundary" },
            "rec.erase" => new { t = "rec.erase", on = on ?? false },
            _ => new { t = command },
        };

        return SendAsync(robotId, payload, cancellationToken);
    }

    public ValueTask SendSleepSettingsAsync(
        Guid robotId,
        int awakeMinutes,
        int minBatteryPercent,
        CancellationToken cancellationToken) =>
        SendAsync(robotId, new { t = "sleep.set", min = awakeMinutes, bat = minBatteryPercent }, cancellationToken);

    public ValueTask SendTagScanAsync(Guid robotId, bool on, CancellationToken cancellationToken) =>
        SendAsync(robotId, new { t = "tag.scan", on }, cancellationToken);

    public ValueTask SyncMapAsync(Guid robotId, Map map, CancellationToken cancellationToken)
    {
        var payload = new
        {
            t = "map.sync",
            map = new
            {
                id = map.Id,
                name = map.Name,
                version = map.Version,
                dock = new[] { map.DockX, map.DockY },
                workAreas = map.WorkAreas.Select(a => new
                {
                    id = a.Id,
                    name = a.Name,
                    cleanByDefault = a.CleanByDefault,
                    poly = a.Polygon.Select(p => new[] { Math.Round(p.X), Math.Round(p.Y) }).ToArray(),
                }).ToArray(),
                noGoZones = map.NoGoZones.Select(z => new
                {
                    id = z.Id,
                    name = z.Name,
                    poly = z.Polygon.Select(p => new[] { Math.Round(p.X), Math.Round(p.Y) }).ToArray(),
                }).ToArray(),
                channels = map.Channels.Select(c => new
                {
                    id = c.Id,
                    name = c.Name,
                    widthMm = c.WidthMm,
                    polyline = c.Polyline.Select(p => new[] { Math.Round(p.X), Math.Round(p.Y) }).ToArray(),
                }).ToArray(),
            },
        };

        return SendAsync(robotId, payload, cancellationToken);
    }

    public ValueTask ClearMapAsync(Guid robotId, CancellationToken cancellationToken)
    {
        // Version 0 is what a robot without a map reports, so every real map counts as different.
        var payload = new
        {
            t = "map.sync",
            map = new
            {
                id = string.Empty,
                name = string.Empty,
                version = 0,
                workAreas = Array.Empty<object>(),
                noGoZones = Array.Empty<object>(),
                channels = Array.Empty<object>(),
            },
        };

        return SendAsync(robotId, payload, cancellationToken);
    }

    public ValueTask StartRunAsync(
        Guid robotId,
        Guid runId,
        IReadOnlyList<Guid> areaIds,
        bool cleaningMotors,
        CancellationToken cancellationToken) =>
        SendAsync(
            robotId,
            new { t = "run.start", runId, areas = areaIds, motors = cleaningMotors },
            cancellationToken);

    public ValueTask StopRunAsync(Guid robotId, Guid runId, CancellationToken cancellationToken) =>
        SendAsync(robotId, new { t = "run.stop", runId }, cancellationToken);

    private async ValueTask SendAsync(Guid robotId, object message, CancellationToken cancellationToken)
    {
        if (!_sessions.TryGetValue(robotId, out var session) || session.Socket.State != WebSocketState.Open)
        {
            throw new DomainException("Robot is not connected.");
        }

        var json = JsonSerializer.Serialize(message, JsonOptions);
        var bytes = Encoding.UTF8.GetBytes(json);

        await session.WriteLock.WaitAsync(cancellationToken);
        try
        {
            if (session.Socket.State != WebSocketState.Open)
            {
                throw new DomainException("Robot is not connected.");
            }

            await session.Socket.SendAsync(bytes, WebSocketMessageType.Text, endOfMessage: true, cancellationToken);
        }
        finally
        {
            session.WriteLock.Release();
        }
    }

    public sealed class RobotSocketSession(Guid robotId, WebSocket socket, IPAddress? remoteAddress) : IDisposable
    {
        public Guid RobotId { get; } = robotId;

        public WebSocket Socket { get; } = socket;

        public IPAddress? RemoteAddress { get; } = remoteAddress;

        public SemaphoreSlim WriteLock { get; } = new(1, 1);

        public void Dispose()
        {
            WriteLock.Dispose();
        }
    }
}
