using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Irb.RobotSimulator;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

// Lightweight robot simulator speaking the exact IRobot JSON WebSocket protocol (/ws/robot).
// Configured via the "RobotSimulator" section (appsettings.json, appsettings.{Environment}.json,
// user-secrets, RobotSimulator__* environment variables, or --RobotSimulator:* CLI args):
//   RobotSimulator:ServerWsUrl  e.g. wss://localhost:7101/ws/robot
//   RobotSimulator:RobotId      GUID of a registered robot
//   RobotSimulator:ApiKey       plaintext API key issued when registering/rotating the robot

var builder = Host.CreateApplicationBuilder(args);
using var host = builder.Build();

var options = host.Services
    .GetRequiredService<IConfiguration>()
    .GetSection(RobotSimulatorOptions.SectionName)
    .Get<RobotSimulatorOptions>() ?? new RobotSimulatorOptions();

if (string.IsNullOrWhiteSpace(options.ApiKey))
{
    Console.Error.WriteLine("[sim] RobotSimulator:ApiKey is required. Configure it in appsettings.json / appsettings.{Environment}.json, user-secrets, or RobotSimulator__ApiKey.");
    return 1;
}

if (!Uri.TryCreate(options.ServerWsUrl, UriKind.Absolute, out var serverUri) || serverUri.Scheme is not ("ws" or "wss"))
{
    Console.Error.WriteLine($"[sim] RobotSimulator:ServerWsUrl '{options.ServerWsUrl}' must be an absolute ws:// or wss:// URI.");
    return 1;
}

Guid? robotId = null;
if (!string.IsNullOrWhiteSpace(options.RobotId))
{
    if (!Guid.TryParse(options.RobotId, out var parsedId))
    {
        Console.Error.WriteLine($"[sim] RobotSimulator:RobotId '{options.RobotId}' is not a valid GUID.");
        return 1;
    }

    robotId = parsedId;
}

var apiKey = options.ApiKey;

using var cts = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) =>
{
    e.Cancel = true;
    cts.Cancel();
};

var state = new SimState();
var jsonOpts = new JsonSerializerOptions(JsonSerializerDefaults.Web);
var backoff = TimeSpan.FromSeconds(2);

while (!cts.IsCancellationRequested)
{
    using var ws = new ClientWebSocket();
    try
    {
        Console.WriteLine($"[sim] Connecting to {serverUri}...");
        await ws.ConnectAsync(serverUri, cts.Token);
        backoff = TimeSpan.FromSeconds(2);

        await SendAsync(ws, new
        {
            t = "hello",
            robotId,
            apiKey,
            fw = "sim-1.0.0",
            mapVersion = state.MapVersion,
        }, jsonOpts, cts.Token);

        Console.WriteLine("[sim] Connected.");
        using var connCts = CancellationTokenSource.CreateLinkedTokenSource(cts.Token);
        var recvTask = ReceiveLoopAsync(ws, state, jsonOpts, connCts.Token);
        var simTask = SimLoopAsync(ws, state, jsonOpts, connCts.Token);
        await Task.WhenAny(recvTask, simTask);
        await connCts.CancelAsync();
        await Task.WhenAll(
            recvTask.ContinueWith(_ => { }),
            simTask.ContinueWith(_ => { }));
    }
    catch (OperationCanceledException) when (cts.IsCancellationRequested)
    {
        break;
    }
    catch (Exception ex)
    {
        Console.WriteLine($"[sim] Connection lost: {ex.Message}. Retrying in {backoff.TotalSeconds:0}s...");
        try
        {
            await Task.Delay(backoff, cts.Token);
        }
        catch (OperationCanceledException)
        {
            break;
        }

        backoff = TimeSpan.FromSeconds(Math.Min(30, backoff.TotalSeconds * 2));
    }
}

return 0;

static async Task ReceiveLoopAsync(
    ClientWebSocket ws,
    SimState state,
    JsonSerializerOptions jsonOpts,
    CancellationToken ct)
{
    var buffer = new byte[8192];
    using var stream = new MemoryStream();

    while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
    {
        var result = await ws.ReceiveAsync(buffer, ct);
        if (result.MessageType == WebSocketMessageType.Close)
        {
            break;
        }

        stream.Write(buffer, 0, result.Count);
        if (!result.EndOfMessage)
        {
            continue;
        }

        var json = Encoding.UTF8.GetString(stream.ToArray());
        stream.SetLength(0);

        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        if (!root.TryGetProperty("t", out var tProp))
        {
            continue;
        }

        var type = tProp.GetString();
        switch (type)
        {
            case "drive":
                state.SetDrive(
                    root.TryGetProperty("l", out var l) ? l.GetInt32() : 0,
                    root.TryGetProperty("r", out var r) ? r.GetInt32() : 0);
                break;

            case "stop":
                state.Stop();
                break;

            case "dock":
                state.Dock();
                break;

            case "sleep.set":
                state.SetSleep(root.GetProperty("min").GetInt32(), root.GetProperty("bat").GetInt32());
                break;

            case "tag.scan":
                state.TagScanOn = root.GetProperty("on").GetBoolean();
                break;

            case "map.start":
                state.ResetPoseForMapping();
                break;

            case "rec.start":
                state.StartRecording(root.TryGetProperty("kind", out var k) ? k.GetString() ?? "boundary" : "boundary");
                break;

            case "rec.erase":
                state.SetErase(root.TryGetProperty("on", out var on) && on.GetBoolean());
                break;

            case "rec.done":
            {
                var closed = state.FinishRecording();
                if (closed is not null)
                {
                    await SendAsync(ws, new
                    {
                        t = "rec.closed",
                        kind = closed.Value.Kind,
                        poly = closed.Value.Points.Select(p => new[] { Math.Round(p.X), Math.Round(p.Y) }).ToArray(),
                    }, jsonOpts, ct);
                }

                break;
            }

            case "rec.cancel":
                state.CancelRecording();
                break;

            case "map.sync":
                if (root.TryGetProperty("map", out var map) && map.TryGetProperty("version", out var v))
                {
                    state.MapVersion = v.GetInt32();
                    Console.WriteLine($"[sim] Synced map version {state.MapVersion}.");
                }

                break;

            case "run.start":
                if (root.TryGetProperty("runId", out var runIdEl) && Guid.TryParse(runIdEl.GetString(), out var runId))
                {
                    state.StartRun(runId);
                    await SendAsync(ws, new { t = "run.status", runId, state = "running" }, jsonOpts, ct);
                    Console.WriteLine($"[sim] Started simulated cleaning run {runId}.");
                }

                break;

            case "run.stop":
            {
                var finished = state.AbortRun("Stopped by server");
                if (finished is not null)
                {
                    await SendRunFinishedAsync(ws, finished, jsonOpts, ct);
                }

                break;
            }
        }
    }
}

static async Task SimLoopAsync(
    ClientWebSocket ws,
    SimState state,
    JsonSerializerOptions jsonOpts,
    CancellationToken ct)
{
    var lastTick = DateTimeOffset.UtcNow;
    var teleCounter = 0;
    var tagCounter = 0;

    while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
    {
        await Task.Delay(50, ct); // 20 Hz kinematics
        var now = DateTimeOffset.UtcNow;
        var dt = (now - lastTick).TotalSeconds;
        lastTick = now;

        var stepResult = state.Step(dt, now);
        if (stepResult.NewPoints.Count > 0)
        {
            await SendAsync(ws, new
            {
                t = "rec.pts",
                from = stepResult.PointsFrom,
                pts = stepResult.NewPoints.Select(p => new[] { Math.Round(p.X), Math.Round(p.Y) }).ToArray(),
            }, jsonOpts, ct);
        }

        if (stepResult.CompletedRun is not null)
        {
            await SendRunFinishedAsync(ws, stepResult.CompletedRun, jsonOpts, ct);
        }

        if (++teleCounter >= 2) // 10 Hz telemetry
        {
            teleCounter = 0;
            await SendAsync(ws, state.BuildTelemetry(), jsonOpts, ct);
        }

        if (++tagCounter >= 20) // once per second
        {
            tagCounter = 0;
            await SendAsync(ws, state.BuildTagScan(now), jsonOpts, ct);
        }
    }
}

static Task SendRunFinishedAsync(
    ClientWebSocket ws,
    CompletedRun run,
    JsonSerializerOptions jsonOpts,
    CancellationToken ct) =>
    SendAsync(ws, new
    {
        t = "run.finished",
        runId = run.RunId,
        aborted = run.Aborted,
        reason = run.Reason,
        distanceMm = Math.Round(run.DistanceMm, 1),
        bumps = run.Bumps,
        coveragePercent = Math.Round(run.CoveragePercent, 1),
        trail = run.Trail.Select(p => new[] { Math.Round(p.X), Math.Round(p.Y) }).ToArray(),
    }, jsonOpts, ct);

static async Task SendAsync(
    ClientWebSocket ws,
    object message,
    JsonSerializerOptions jsonOpts,
    CancellationToken ct)
{
    var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(message, jsonOpts));
    await ws.SendAsync(bytes, WebSocketMessageType.Text, true, ct);
}

internal readonly record struct SimPoint(double X, double Y);

internal sealed record CompletedRun(
    Guid RunId,
    bool Aborted,
    string? Reason,
    double DistanceMm,
    int Bumps,
    double CoveragePercent,
    IReadOnlyList<SimPoint> Trail);

internal sealed record SimStepResult(
    int PointsFrom,
    IReadOnlyList<SimPoint> NewPoints,
    CompletedRun? CompletedRun);

internal sealed class SimState
{
    private const double WheelbaseMm = 235.0;
    private readonly object _lock = new();
    private double _x;
    private double _y;
    private double _theta;
    private int _left;
    private int _right;
    private DateTimeOffset _lastDriveAt = DateTimeOffset.MinValue;
    private int _battery = 92;
    private int _sleepMinutes = 30;
    private int _sleepBattery = 25;

    private string _recKind = "none";
    private bool _erasing;
    private readonly List<SimPoint> _recPoints = [];
    private int _recSentCount;

    private Guid? _activeRunId;
    private double _runProgress;
    private double _runDistance;
    private int _runBumps;
    private readonly List<SimPoint> _runTrail = [];

    private static double Hypot(double dx, double dy) => Math.Sqrt((dx * dx) + (dy * dy));

    public int MapVersion { get; set; }

    public void SetDrive(int left, int right)
    {
        lock (_lock)
        {
            _left = Math.Clamp(left, -300, 300);
            _right = Math.Clamp(right, -300, 300);
            _lastDriveAt = DateTimeOffset.UtcNow;
        }
    }

    public void Stop()
    {
        lock (_lock)
        {
            _left = 0;
            _right = 0;
        }
    }

    public void Dock()
    {
        lock (_lock)
        {
            _left = 0;
            _right = 0;
            _x = 0;
            _y = 0;
            _theta = 0;
            _activeRunId = null;
        }
    }

    public bool TagScanOn { get; set; }

    /// <summary>The first tag walks from very close to far away and back in one minute.</summary>
    public object BuildTagScan(DateTimeOffset now)
    {
        var rssi = (int)(-72 + (22 * Math.Sin(now.ToUnixTimeSeconds() % 60 * Math.PI / 30)));
        return new
        {
            t = "tag",
            running = TagScanOn,
            paused = false,
            devices = TagScanOn
                ? new[]
                {
                    new { id = 100_001, kind = "named", name = "Fresh 'n Rebel B.V.", rssi, age = 400, model = "accessory", mac = "D4:12:AB:00:11:22", bat = 0, away = false },
                    new { id = 100_002, kind = "unknown", name = string.Empty, rssi = -88, age = 2100, model = "airtag", mac = "E8:40:7C:5A:09:F1", bat = 2, away = true },
                }
                : [],
        };
    }

    public void SetSleep(int awakeMinutes, int minBatteryPercent)
    {
        lock (_lock)
        {
            _sleepMinutes = awakeMinutes;
            _sleepBattery = minBatteryPercent;
        }
    }

    public void ResetPoseForMapping()
    {
        lock (_lock)
        {
            _x = 350;
            _y = 0;
            _theta = 0;
            _left = 0;
            _right = 0;
        }
    }

    public void StartRecording(string kind)
    {
        lock (_lock)
        {
            _recKind = kind;
            _erasing = false;
            _recPoints.Clear();
            _recPoints.Add(new SimPoint(_x, _y));
            _recSentCount = 0;
        }
    }

    public void SetErase(bool on)
    {
        lock (_lock)
        {
            _erasing = on;
        }
    }

    public (string Kind, List<SimPoint> Points)? FinishRecording()
    {
        lock (_lock)
        {
            if (_recKind == "none" || _recPoints.Count < 2)
            {
                return null;
            }

            var simplified = SimplifyDouglasPeucker(_recPoints, 20.0);
            if (_recKind is "boundary" or "nogo")
            {
                if (simplified.Count > 3
                    && Hypot(simplified[0].X - simplified[^1].X, simplified[0].Y - simplified[^1].Y) <= 30.0)
                {
                    simplified.RemoveAt(simplified.Count - 1);
                }

                // Trim slight overshoot past the start line that would create a self-crossing tail.
                while (simplified.Count > 3 && IsSelfIntersecting(simplified))
                {
                    if (Hypot(simplified[0].X - simplified[^1].X, simplified[0].Y - simplified[^1].Y) > 450.0)
                    {
                        break;
                    }

                    simplified.RemoveAt(simplified.Count - 1);
                }
            }

            var result = (_recKind, simplified);
            _recKind = "none";
            _erasing = false;
            _recPoints.Clear();
            _recSentCount = 0;
            return result;
        }
    }

    public void CancelRecording()
    {
        lock (_lock)
        {
            _recKind = "none";
            _erasing = false;
            _recPoints.Clear();
            _recSentCount = 0;
        }
    }

    public void StartRun(Guid runId)
    {
        lock (_lock)
        {
            _activeRunId = runId;
            _runProgress = 0;
            _runDistance = 0;
            _runBumps = 0;
            _runTrail.Clear();
            _runTrail.Add(new SimPoint(_x, _y));
        }
    }

    public CompletedRun? AbortRun(string reason)
    {
        lock (_lock)
        {
            if (_activeRunId is null)
            {
                return null;
            }

            var completed = new CompletedRun(
                _activeRunId.Value,
                Aborted: true,
                Reason: reason,
                _runDistance,
                _runBumps,
                _runProgress * 100.0,
                _runTrail.ToList());
            _activeRunId = null;
            _left = 0;
            _right = 0;
            return completed;
        }
    }

    public SimStepResult Step(double dt, DateTimeOffset now)
    {
        lock (_lock)
        {
            var newPts = new List<SimPoint>();
            var pointsFrom = _recSentCount;
            CompletedRun? completed = null;

            // Enforce 300 ms manual drive deadman timeout.
            if (_activeRunId is null && (now - _lastDriveAt).TotalMilliseconds > 300)
            {
                _left = 0;
                _right = 0;
            }

            if (_activeRunId is not null)
            {
                // Advance a simulated lawnmower path across a 2 x 1.5 m area.
                _runProgress = Math.Min(1.0, _runProgress + (dt / 12.0));
                var lane = (int)(_runProgress * 6);
                var laneFrac = (_runProgress * 6) - lane;
                var targetX = lane % 2 == 0 ? 300 + (laneFrac * 2000) : 2300 - (laneFrac * 2000);
                var targetY = 300 + (lane * 250);
                _runDistance += Hypot(targetX - _x, targetY - _y);
                _theta = Math.Atan2(targetY - _y, targetX - _x);
                _x = targetX;
                _y = targetY;
                _left = 150;
                _right = 150;
                if (_runTrail.Count == 0 || Hypot(_runTrail[^1].X - _x, _runTrail[^1].Y - _y) > 80)
                {
                    _runTrail.Add(new SimPoint(_x, _y));
                }

                if (_runProgress >= 1.0)
                {
                    _runBumps = 1;
                    completed = new CompletedRun(
                        _activeRunId.Value,
                        Aborted: false,
                        Reason: null,
                        _runDistance,
                        _runBumps,
                        97.5,
                        _runTrail.ToList());
                    _activeRunId = null;
                    _x = 0;
                    _y = 0;
                    _theta = 0;
                    _left = 0;
                    _right = 0;
                }
            }
            else if (_erasing && _recKind != "none" && _recPoints.Count > 1)
            {
                _recPoints.RemoveAt(_recPoints.Count - 1);
                if (_recSentCount > _recPoints.Count)
                {
                    _recSentCount = _recPoints.Count;
                }

                var tail = _recPoints[^1];
                _x = tail.X;
                _y = tail.Y;
            }
            else
            {
                var v = (_left + _right) / 2.0;
                var omega = (_right - _left) / WheelbaseMm;
                _x += v * Math.Cos(_theta) * dt;
                _y += v * Math.Sin(_theta) * dt;
                _theta += omega * dt;

                if (_recKind != "none")
                {
                    var last = _recPoints[^1];
                    if (Hypot(_x - last.X, _y - last.Y) >= 30.0)
                    {
                        _recPoints.Add(new SimPoint(_x, _y));
                    }
                }
            }

            if (_recKind != "none" && _recSentCount < _recPoints.Count)
            {
                pointsFrom = _recSentCount;
                for (var i = _recSentCount; i < _recPoints.Count; i++)
                {
                    newPts.Add(_recPoints[i]);
                }

                _recSentCount = _recPoints.Count;
            }

            return new SimStepResult(pointsFrom, newPts, completed);
        }
    }

    public object BuildTelemetry()
    {
        lock (_lock)
        {
            var closable = false;
            if (_recKind is "boundary" or "nogo" && _recPoints.Count >= 3)
            {
                var areaSqM = PolygonAreaSquareMeters(_recPoints);
                var minArea = _recKind == "boundary" ? 0.5 : 0.05;
                closable = areaSqM >= minArea && Hypot(_x - _recPoints[0].X, _y - _recPoints[0].Y) <= 450.0;
            }
            else if (_recKind == "channel" && _recPoints.Count >= 2)
            {
                closable = PolylineLength(_recPoints) >= 100.0;
            }

            return new
            {
                t = "tele",
                pose = new[] { Math.Round(_x, 1), Math.Round(_y, 1), Math.Round(_theta, 3) },
                wheels = new[] { _left, _right },
                bat = _battery,
                oi = "safe",
                bump = 0,
                cliff = 0,
                drop = 0,
                sleep = new { min = _sleepMinutes, bat = _sleepBattery },
                run = _activeRunId is null
                    ? null
                    : new
                    {
                        runId = _activeRunId.Value,
                        state = "running",
                        index = (int)(_runProgress * 100),
                        total = 100,
                        bumps = _runBumps,
                        distanceMm = Math.Round(_runDistance, 1),
                        coveragePercent = Math.Round(_runProgress * 100.0, 1),
                    },
                rec = _recKind == "none"
                    ? null
                    : new { kind = _recKind, n = _recPoints.Count, closable },
            };
        }
    }

    private static double PolylineLength(IReadOnlyList<SimPoint> points)
    {
        double total = 0;
        for (var i = 1; i < points.Count; i++)
        {
            total += Hypot(points[i].X - points[i - 1].X, points[i].Y - points[i - 1].Y);
        }

        return total;
    }

    private static double Cross(SimPoint o, SimPoint a, SimPoint b) =>
        ((a.X - o.X) * (b.Y - o.Y)) - ((a.Y - o.Y) * (b.X - o.X));

    private static bool OnSegment(SimPoint a, SimPoint b, SimPoint p)
    {
        const double eps = 1e-9;
        return p.X <= Math.Max(a.X, b.X) + eps
            && p.X >= Math.Min(a.X, b.X) - eps
            && p.Y <= Math.Max(a.Y, b.Y) + eps
            && p.Y >= Math.Min(a.Y, b.Y) - eps;
    }

    private static bool SegmentsIntersect(SimPoint a, SimPoint b, SimPoint c, SimPoint d)
    {
        const double eps = 1e-9;
        var d1 = Cross(c, d, a);
        var d2 = Cross(c, d, b);
        var d3 = Cross(a, b, c);
        var d4 = Cross(a, b, d);

        if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps))
            && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps)))
        {
            return true;
        }

        if (Math.Abs(d1) <= eps && OnSegment(c, d, a))
        {
            return true;
        }

        if (Math.Abs(d2) <= eps && OnSegment(c, d, b))
        {
            return true;
        }

        if (Math.Abs(d3) <= eps && OnSegment(a, b, c))
        {
            return true;
        }

        return Math.Abs(d4) <= eps && OnSegment(a, b, d);
    }

    private static bool IsSelfIntersecting(IReadOnlyList<SimPoint> polygon)
    {
        var n = polygon.Count;
        if (n < 4)
        {
            return false;
        }

        for (var i = 0; i < n; i++)
        {
            var a1 = polygon[i];
            var a2 = polygon[(i + 1) % n];
            for (var j = i + 1; j < n; j++)
            {
                if (j == i + 1 || (i == 0 && j == n - 1))
                {
                    continue;
                }

                var b1 = polygon[j];
                var b2 = polygon[(j + 1) % n];
                if (SegmentsIntersect(a1, a2, b1, b2))
                {
                    return true;
                }
            }
        }

        return false;
    }

    private static double PolygonAreaSquareMeters(IReadOnlyList<SimPoint> points)
    {
        if (points.Count < 3)
        {
            return 0;
        }

        double sum = 0;
        for (var i = 0; i < points.Count; i++)
        {
            var a = points[i];
            var b = points[(i + 1) % points.Count];
            sum += (a.X * b.Y) - (b.X * a.Y);
        }

        return Math.Abs(sum) / 2.0 / 1_000_000.0;
    }

    private static double DistanceToSegment(SimPoint p, SimPoint a, SimPoint b)
    {
        var dx = b.X - a.X;
        var dy = b.Y - a.Y;
        var len2 = (dx * dx) + (dy * dy);
        var t = len2 > 0 ? Math.Clamp((((p.X - a.X) * dx) + ((p.Y - a.Y) * dy)) / len2, 0.0, 1.0) : 0.0;
        return Hypot(p.X - (a.X + (t * dx)), p.Y - (a.Y + (t * dy)));
    }

    private static List<SimPoint> SimplifyDouglasPeucker(IReadOnlyList<SimPoint> points, double toleranceMm)
    {
        if (points.Count < 3)
        {
            return points.ToList();
        }

        var keep = new bool[points.Count];
        keep[0] = true;
        keep[^1] = true;
        SimplifyRange(points, 0, points.Count - 1, toleranceMm, keep);

        var result = new List<SimPoint>();
        for (var i = 0; i < points.Count; i++)
        {
            if (keep[i])
            {
                result.Add(points[i]);
            }
        }

        return result;
    }

    private static void SimplifyRange(IReadOnlyList<SimPoint> points, int start, int end, double toleranceMm, bool[] keep)
    {
        if (end <= start + 1)
        {
            return;
        }

        double best = -1;
        var index = start;
        for (var i = start + 1; i < end; i++)
        {
            var d = DistanceToSegment(points[i], points[start], points[end]);
            if (d > best)
            {
                best = d;
                index = i;
            }
        }

        if (best > toleranceMm)
        {
            keep[index] = true;
            SimplifyRange(points, start, index, toleranceMm, keep);
            SimplifyRange(points, index, end, toleranceMm, keep);
        }
    }
}
