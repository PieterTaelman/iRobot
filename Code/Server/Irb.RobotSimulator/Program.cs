using System.Net.WebSockets;
using System.Text;
using System.Text.Json;

// Lightweight robot simulator speaking the exact IRobot JSON WebSocket protocol (/ws/robot).
// Configure via environment variables:
//   SIM_SERVER_WS_URL  e.g. ws://127.0.0.1:5180/ws/robot
//   SIM_ROBOT_ID       GUID of a registered robot
//   SIM_API_KEY        plaintext API key issued when registering/rotating the robot

var serverUrl = Environment.GetEnvironmentVariable("SIM_SERVER_WS_URL") ?? "ws://127.0.0.1:5180/ws/robot";
var robotIdText = Environment.GetEnvironmentVariable("SIM_ROBOT_ID");
var apiKey = Environment.GetEnvironmentVariable("SIM_API_KEY");

if (string.IsNullOrWhiteSpace(apiKey))
{
    Console.Error.WriteLine("[sim] SIM_API_KEY is required. Register a robot in the app and set SIM_API_KEY.");
    return 1;
}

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
        Console.WriteLine($"[sim] Connecting to {serverUrl}...");
        await ws.ConnectAsync(new Uri(serverUrl), cts.Token);
        backoff = TimeSpan.FromSeconds(2);

        await SendAsync(ws, new
        {
            t = "hello",
            robotId = Guid.TryParse(robotIdText, out var parsedId) ? parsedId : (Guid?)null,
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

    private string _recKind = "none";
    private bool _erasing;
    private readonly List<SimPoint> _recPoints = [];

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

            var result = (_recKind, _recPoints.ToList());
            _recKind = "none";
            _erasing = false;
            _recPoints.Clear();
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
            var pointsFrom = _recPoints.Count;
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
                        var pt = new SimPoint(_x, _y);
                        _recPoints.Add(pt);
                        newPts.Add(pt);
                    }
                }
            }

            return new SimStepResult(pointsFrom, newPts, completed);
        }
    }

    public object BuildTelemetry()
    {
        lock (_lock)
        {
            var closable = _recKind is "boundary" or "nogo"
                ? _recPoints.Count >= 4 && Hypot(_x - _recPoints[0].X, _y - _recPoints[0].Y) <= 300
                : _recKind == "channel" && _recPoints.Count >= 2;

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
}
