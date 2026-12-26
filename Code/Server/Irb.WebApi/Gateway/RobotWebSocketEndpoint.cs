using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Application.UseCases.Runs.Commands.MarkRunRunning;
using Irb.Core.Application.UseCases.Runs.Commands.RecordRunFinished;
using Irb.Core.Contracts.Maps;
using Irb.Core.Contracts.Remote;
using Irb.Core.Domain.Robots;
using Irb.WebApi.Realtime;
using Mediator;
using Microsoft.AspNetCore.SignalR;

namespace Irb.WebApi.Gateway;

/// <summary>
/// Plain WebSocket endpoint (/ws/robot) for the M5Stack Core2 and robot simulator.
/// Authenticates via API key hash in the first `hello` message (or X-Robot-Api-Key header).
/// </summary>
public static class RobotWebSocketEndpoint
{
    public const string Path = "/ws/robot";
    private const int MaxMessageBytes = 128 * 1024;
    private const int MaxScreenItems = 100;
    private const int MaxTags = 20;

    public static async Task HandleAsync(HttpContext context)
    {
        if (!context.WebSockets.IsWebSocketRequest)
        {
            context.Response.StatusCode = StatusCodes.Status400BadRequest;
            await context.Response.WriteAsync("WebSocket connection required.");
            return;
        }

        var services = context.RequestServices;
        var gateway = services.GetRequiredService<RobotGateway>();
        var stateCache = services.GetRequiredService<IRobotStateCache>();
        var keyGenerator = services.GetRequiredService<IRobotApiKeyGenerator>();
        var timeProvider = services.GetRequiredService<TimeProvider>();
        var hubContext = services.GetRequiredService<IHubContext<RobotHub>>();
        var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger("RobotWebSocketEndpoint");

        using var socket = await context.WebSockets.AcceptWebSocketAsync();
        var ct = context.RequestAborted;

        var helloJson = await ReceiveTextAsync(socket, ct);
        if (helloJson is null)
        {
            await CloseSafelyAsync(socket, WebSocketCloseStatus.PolicyViolation, "Missing hello message", ct);
            return;
        }

        Robot? robot;
        string? fwVersion;
        int? robotMapVersion;
        try
        {
            using var doc = JsonDocument.Parse(helloJson);
            var root = doc.RootElement;
            if (!TryGetString(root, "t", out var type) || type != "hello")
            {
                await CloseSafelyAsync(socket, WebSocketCloseStatus.PolicyViolation, "First message must be hello", ct);
                return;
            }

            var headerKey = context.Request.Headers["X-Robot-Api-Key"].FirstOrDefault();
            TryGetString(root, "apiKey", out var bodyKey);
            var apiKey = !string.IsNullOrWhiteSpace(bodyKey) ? bodyKey : headerKey;

            if (string.IsNullOrWhiteSpace(apiKey))
            {
                await CloseSafelyAsync(socket, WebSocketCloseStatus.PolicyViolation, "API key required", ct);
                return;
            }

            var keyHash = keyGenerator.ComputeHash(apiKey);
            var robotId = TryGetGuid(root, "robotId");
            TryGetString(root, "fw", out fwVersion);
            robotMapVersion = root.TryGetProperty("mapVersion", out var mv) && mv.TryGetInt32(out var mvInt)
                ? mvInt
                : null;

            using var scope = services.CreateScope();
            var robotRepo = scope.ServiceProvider.GetRequiredService<IRobotRepository>();
            robot = robotId is not null
                ? await robotRepo.GetByIdAsync(robotId.Value, ct)
                : await robotRepo.GetByApiKeyHashAsync(keyHash, ct);

            if (robot is null || !string.Equals(robot.ApiKeyHash, keyHash, StringComparison.OrdinalIgnoreCase))
            {
                await CloseSafelyAsync(socket, WebSocketCloseStatus.PolicyViolation, "Invalid robot credentials", ct);
                return;
            }

            robot.MarkSeen(fwVersion, timeProvider.GetUtcNow());
            await robotRepo.UpdateAsync(robot, ct);
            await robotRepo.SaveChangesAsync(ct);
        }
        catch (JsonException)
        {
            await CloseSafelyAsync(socket, WebSocketCloseStatus.InvalidPayloadData, "Invalid JSON", ct);
            return;
        }

        var connectedAt = timeProvider.GetUtcNow();
        var session = gateway.Register(robot.Id, socket, context.Connection.RemoteIpAddress);
        stateCache.MarkConnected(robot.Id, fwVersion, robotMapVersion, connectedAt);

        using (var scope = services.CreateScope())
        {
            var publisher = scope.ServiceProvider.GetRequiredService<IPublisher>();
            await publisher.Publish(
                new RobotConnectedNotification(robot.Id, fwVersion, robotMapVersion, connectedAt),
                ct);

            // Auto-sync the active map if the robot is missing it or has an older version.
            if (robot.ActiveMapId is not null)
            {
                var mapRepo = scope.ServiceProvider.GetRequiredService<IMapRepository>();
                var activeMap = await mapRepo.GetByIdAsync(robot.ActiveMapId.Value, ct);
                if (activeMap is not null && robotMapVersion != activeMap.Version)
                {
                    await gateway.SyncMapAsync(robot.Id, activeMap, ct);
                    stateCache.UpdateMapVersion(robot.Id, activeMap.Version);
                }
            }
        }

        logger.LogInformation("Robot {RobotId} connected (fw={Firmware}, mapVersion={MapVersion}).", robot.Id, fwVersion, robotMapVersion);

        try
        {
            while (socket.State == WebSocketState.Open && !ct.IsCancellationRequested)
            {
                var message = await ReceiveTextAsync(socket, ct);
                if (message is null)
                {
                    break;
                }

                await ProcessMessageAsync(
                    robot.Id,
                    message,
                    services,
                    stateCache,
                    timeProvider,
                    hubContext,
                    logger,
                    ct);
            }
        }
        catch (OperationCanceledException)
        {
            // Normal shutdown.
        }
        catch (WebSocketException exception)
        {
            logger.LogWarning(exception, "WebSocket error for robot {RobotId}.", robot.Id);
        }
        finally
        {
            gateway.Unregister(robot.Id, session);
            stateCache.MarkDisconnected(robot.Id);
            using var scope = services.CreateScope();
            var publisher = scope.ServiceProvider.GetRequiredService<IPublisher>();
            await publisher.Publish(
                new RobotDisconnectedNotification(robot.Id, timeProvider.GetUtcNow()),
                CancellationToken.None);
            logger.LogInformation("Robot {RobotId} disconnected.", robot.Id);
        }
    }

    private static async Task ProcessMessageAsync(
        Guid robotId,
        string json,
        IServiceProvider services,
        IRobotStateCache stateCache,
        TimeProvider timeProvider,
        IHubContext<RobotHub> hubContext,
        ILogger logger,
        CancellationToken ct)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        if (!TryGetString(root, "t", out var type))
        {
            return;
        }

        switch (type)
        {
            case "tele":
            {
                var telemetry = ParseTelemetry(root, timeProvider.GetUtcNow());
                if (stateCache.RecordTelemetryAndShouldBroadcast(robotId, telemetry, telemetry.Timestamp))
                {
                    using var scope = services.CreateScope();
                    var publisher = scope.ServiceProvider.GetRequiredService<IPublisher>();
                    await publisher.Publish(new RobotTelemetryReceivedNotification(robotId, telemetry), ct);
                }

                break;
            }

            case "run.status":
            {
                var runId = TryGetGuid(root, "runId");
                TryGetString(root, "state", out var state);
                if (runId is not null && string.Equals(state, "running", StringComparison.OrdinalIgnoreCase))
                {
                    using var scope = services.CreateScope();
                    var sender = scope.ServiceProvider.GetRequiredService<ISender>();
                    await sender.Send(new MarkRunRunningCommand(runId.Value, robotId), ct);
                }

                break;
            }

            case "run.finished":
            {
                var runId = TryGetGuid(root, "runId");
                if (runId is null)
                {
                    return;
                }

                var aborted = root.TryGetProperty("aborted", out var ab) && ab.ValueKind == JsonValueKind.True;
                TryGetString(root, "reason", out var reason);
                var distance = GetDouble(root, "distanceMm");
                var bumps = GetInt(root, "bumps");
                var coverage = GetDouble(root, "coveragePercent");
                var trail = ParsePoints(root, "trail");

                using var scope = services.CreateScope();
                var sender = scope.ServiceProvider.GetRequiredService<ISender>();
                await sender.Send(
                    new RecordRunFinishedCommand(runId.Value, robotId, aborted, reason, distance, bumps, coverage, trail),
                    ct);
                break;
            }

            case "rec.pts":
            {
                var from = GetInt(root, "from");
                var pts = ParsePoints(root, "pts");
                await hubContext.Clients.All.SendAsync(
                    RobotHub.RecordingPointsEvent,
                    new { robotId, from, pts },
                    ct);
                break;
            }

            case "rec.closed":
            {
                TryGetString(root, "kind", out var kind);
                var poly = ParsePoints(root, "poly");
                await hubContext.Clients.All.SendAsync(
                    RobotHub.RecordingClosedEvent,
                    new { robotId, kind = kind ?? "boundary", poly },
                    ct);
                break;
            }

            case "event":
            {
                TryGetString(root, "level", out var level);
                TryGetString(root, "msg", out var msg);
                await hubContext.Clients.All.SendAsync(
                    RobotHub.RobotEventMessage,
                    new { robotId, level = level ?? "info", msg = msg ?? string.Empty },
                    ct);
                break;
            }

            case "screen":
            {
                // View only. The robot repeats its screen every few seconds, so nothing is kept here.
                await hubContext.Clients.All.SendAsync(
                    RobotHub.RobotScreenEvent,
                    new { robotId, screen = ParseScreen(root) },
                    ct);
                break;
            }

            case "tag":
            {
                // The robot repeats this every second, so nothing is kept here.
                await hubContext.Clients.All.SendAsync(
                    RobotHub.RobotTagScanEvent,
                    new { robotId, scan = ParseTagScan(root) },
                    ct);
                break;
            }

            default:
                logger.LogDebug("Ignoring unknown robot message type '{Type}' from {RobotId}.", type, robotId);
                break;
        }
    }

    private static RobotTelemetryDto ParseTelemetry(JsonElement root, DateTimeOffset now)
    {
        double x = 0, y = 0, th = 0;
        if (root.TryGetProperty("pose", out var pose) && pose.ValueKind == JsonValueKind.Array && pose.GetArrayLength() >= 3)
        {
            x = pose[0].GetDouble();
            y = pose[1].GetDouble();
            th = pose[2].GetDouble();
        }

        int wl = 0, wr = 0;
        if (root.TryGetProperty("wheels", out var wheels) && wheels.ValueKind == JsonValueKind.Array && wheels.GetArrayLength() >= 2)
        {
            wl = wheels[0].GetInt32();
            wr = wheels[1].GetInt32();
        }

        RobotLiveRunDto? run = null;
        if (root.TryGetProperty("run", out var runEl) && runEl.ValueKind == JsonValueKind.Object)
        {
            TryGetString(runEl, "state", out var state);
            run = new RobotLiveRunDto(
                TryGetGuid(runEl, "runId"),
                state ?? "idle",
                GetInt(runEl, "index"),
                GetInt(runEl, "total"),
                GetInt(runEl, "bumps"),
                GetDouble(runEl, "distanceMm"),
                GetDouble(runEl, "coveragePercent"));
        }

        RobotLiveRecordingDto? rec = null;
        if (root.TryGetProperty("rec", out var recEl) && recEl.ValueKind == JsonValueKind.Object)
        {
            TryGetString(recEl, "kind", out var kind);
            var closable = recEl.TryGetProperty("closable", out var c) && c.ValueKind == JsonValueKind.True;
            rec = new RobotLiveRecordingDto(kind ?? "none", GetInt(recEl, "n"), closable);
        }

        // Older firmware does not send this.
        var sleep = root.TryGetProperty("sleep", out var sleepEl) && sleepEl.ValueKind == JsonValueKind.Object
            ? new RobotSleepSettingsDto(GetInt(sleepEl, "min"), GetInt(sleepEl, "bat"))
            : null;

        TryGetString(root, "oi", out var oiMode);
        return new RobotTelemetryDto(
            x,
            y,
            th,
            wl,
            wr,
            GetInt(root, "bat"),
            oiMode ?? "unknown",
            GetInt(root, "bump"),
            GetInt(root, "cliff"),
            GetInt(root, "drop"),
            run,
            rec,
            now,
            sleep);
    }

    private static RobotTagScanDto ParseTagScan(JsonElement root)
    {
        var devices = new List<RobotTagDto>();
        if (root.TryGetProperty("devices", out var arr) && arr.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in arr.EnumerateArray().Take(MaxTags))
            {
                if (item.ValueKind != JsonValueKind.Object || !TryGetString(item, "kind", out var kind))
                {
                    continue;
                }

                TryGetString(item, "name", out var name);
                TryGetString(item, "model", out var model);
                TryGetString(item, "mac", out var address);
                devices.Add(new RobotTagDto(
                    GetInt(item, "id"),
                    kind!,
                    name ?? string.Empty,
                    GetInt(item, "rssi"),
                    GetInt(item, "age"),
                    model,
                    address,
                    item.TryGetProperty("bat", out _) ? GetInt(item, "bat") : null,
                    item.TryGetProperty("away", out _) ? GetBool(item, "away") : null));
            }
        }

        TryGetString(root, "problem", out var problem);
        return new RobotTagScanDto(GetBool(root, "running"), GetBool(root, "paused"), problem, devices);
    }

    private static RobotScreenDto ParseScreen(JsonElement root)
    {
        var items = new List<RobotScreenItemDto>();
        if (root.TryGetProperty("items", out var arr) && arr.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in arr.EnumerateArray().Take(MaxScreenItems))
            {
                if (item.ValueKind != JsonValueKind.Object || !TryGetString(item, "k", out var kind))
                {
                    continue;
                }

                TryGetString(item, "c", out var color);
                TryGetString(item, "text", out var text);
                items.Add(new RobotScreenItemDto(
                    kind!,
                    GetInt(item, "x"),
                    GetInt(item, "y"),
                    GetInt(item, "w"),
                    GetInt(item, "h"),
                    GetInt(item, "r"),
                    GetInt(item, "font"),
                    color ?? "#ffffff",
                    text));
            }
        }

        TryGetString(root, "bg", out var background);
        return new RobotScreenDto(GetInt(root, "w"), GetInt(root, "h"), background ?? "#000000", items);
    }

    private static IReadOnlyList<PointDto> ParsePoints(JsonElement root, string propertyName)
    {
        if (!root.TryGetProperty(propertyName, out var arr) || arr.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        var result = new List<PointDto>(arr.GetArrayLength());
        foreach (var item in arr.EnumerateArray())
        {
            if (item.ValueKind == JsonValueKind.Array && item.GetArrayLength() >= 2)
            {
                result.Add(new PointDto(item[0].GetDouble(), item[1].GetDouble()));
            }
        }

        return result;
    }

    private static async Task<string?> ReceiveTextAsync(WebSocket socket, CancellationToken ct)
    {
        var buffer = new byte[4096];
        using var stream = new MemoryStream();

        while (true)
        {
            var result = await socket.ReceiveAsync(buffer, ct);
            if (result.MessageType == WebSocketMessageType.Close)
            {
                return null;
            }

            if (stream.Length + result.Count > MaxMessageBytes)
            {
                throw new WebSocketException("Robot message exceeded maximum allowed size.");
            }

            stream.Write(buffer, 0, result.Count);
            if (result.EndOfMessage)
            {
                return Encoding.UTF8.GetString(stream.ToArray());
            }
        }
    }

    private static async Task CloseSafelyAsync(
        WebSocket socket,
        WebSocketCloseStatus status,
        string description,
        CancellationToken ct)
    {
        if (socket.State is WebSocketState.Open or WebSocketState.CloseReceived)
        {
            await socket.CloseAsync(status, description, ct);
        }
    }

    private static bool TryGetString(JsonElement el, string name, out string? value)
    {
        if (el.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.String)
        {
            value = prop.GetString();
            return true;
        }

        value = null;
        return false;
    }

    private static Guid? TryGetGuid(JsonElement el, string name) =>
        TryGetString(el, name, out var raw) && Guid.TryParse(raw, out var id) ? id : null;

    private static int GetInt(JsonElement el, string name) =>
        el.TryGetProperty(name, out var prop) && prop.TryGetInt32(out var val) ? val : 0;

    private static bool GetBool(JsonElement el, string name) =>
        el.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.True;

    private static double GetDouble(JsonElement el, string name) =>
        el.TryGetProperty(name, out var prop) && prop.TryGetDouble(out var val) ? val : 0;
}
