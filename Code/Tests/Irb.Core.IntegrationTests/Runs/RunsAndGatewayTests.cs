using System.Net;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Irb.Core.Contracts.Maps;
using Irb.Core.Contracts.Remote;
using Irb.Core.Contracts.Robots;
using Irb.Core.Contracts.Runs;
using Irb.Core.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Shouldly;

namespace Irb.Core.IntegrationTests.Runs;

[TestClass]
public sealed class RunsAndGatewayTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    private IRobotApiFactory _factory = null!;
    private HttpClient _client = null!;

    public TestContext TestContext { get; set; } = null!;

    [TestInitialize]
    public async Task SetUpAsync()
    {
        await SqlServerContainer.ResetAsync(TestContext.CancellationToken);
        _factory = new IRobotApiFactory();
        _client = _factory.CreateClient();
    }

    [TestCleanup]
    public void TearDown()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    [TestMethod]
    public async Task FakeRobotGateway_SyncsMapRunsAndPersistsTrail()
    {
        var ct = TestContext.CancellationToken;
        var registered = (await (await _client.PostAsJsonAsync("/api/v1/robots", new RegisterRobotRequest("Roomba 965"), ct))
            .Content.ReadFromJsonAsync<RegisterRobotResponse>(JsonOptions, ct))!;
        var robot = registered.Robot;

        var map = (await (await _client.PostAsJsonAsync("/api/v1/maps", new CreateMapRequest(robot.Id, "Main"), ct))
            .Content.ReadFromJsonAsync<MapDetailResponse>(JsonOptions, ct))!;
        map = (await (await _client.PostAsJsonAsync(
            $"/api/v1/maps/{map.Id}/work-areas",
            new UpsertWorkAreaRequest("Room", [new(0, 0), new(2000, 0), new(2000, 2000), new(0, 2000)], "Driven", true),
            ct)).Content.ReadFromJsonAsync<MapDetailResponse>(JsonOptions, ct))!;
        var areaId = map.WorkAreas[0].Id;

        // Connect fake robot over /ws/robot using TestServer's WebSocket client.
        var wsClient = _factory.Server.CreateWebSocketClient();
        using var socket = await wsClient.ConnectAsync(new Uri("ws://localhost/ws/robot"), ct);

        await SendJsonAsync(socket, new
        {
            t = "hello",
            robotId = robot.Id,
            apiKey = registered.ApiKey,
            fw = "test-1.0",
            mapVersion = 0,
        }, ct);

        // Server should immediately push map.sync v2 because robot reported mapVersion 0.
        var syncMsg = await ReceiveJsonAsync(socket, ct);
        syncMsg.GetProperty("t").GetString().ShouldBe("map.sync");
        syncMsg.GetProperty("map").GetProperty("version").GetInt32().ShouldBe(2);

        // Push telemetry and verify GET /api/v1/robots/{id}/status returns it.
        await SendJsonAsync(socket, new
        {
            t = "tele",
            pose = new[] { 100, 200, 0.5 },
            wheels = new[] { 150, 150 },
            bat = 88,
            oi = "safe",
            bump = 0,
            cliff = 0,
            drop = 0,
            sleep = new { min = 30, bat = 25 },
        }, ct);

        await Task.Delay(100, ct);
        var status = await _client.GetFromJsonAsync<RobotStatusResponse>($"/api/v1/robots/{robot.Id}/status", JsonOptions, ct);
        status.ShouldNotBeNull();
        status.Connected.ShouldBeTrue();
        status.Telemetry.ShouldNotBeNull();
        status.Telemetry.BatteryPercent.ShouldBe(88);
        status.Telemetry.Sleep.ShouldBe(new RobotSleepSettingsDto(30, 25));

        // The robot's own display reaches the web app through the hub.
        var screenReceived = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var hub = new HubConnectionBuilder()
            .WithUrl("http://localhost/hubs/robot", options =>
            {
                options.HttpMessageHandlerFactory = _ => _factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
            })
            .Build();
        hub.On<JsonElement>("robotScreen", payload => screenReceived.TrySetResult(payload));
        var tagsReceived = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        hub.On<JsonElement>("robotTagScan", payload => tagsReceived.TrySetResult(payload));
        await hub.StartAsync(ct);
        await SendJsonAsync(socket, new
        {
            t = "screen",
            w = 320,
            h = 240,
            bg = "#000000",
            items = new object[]
            {
                new { k = "fill", x = 0, y = 180, w = 320, h = 60, c = "#d01818", r = 8 },
                new { k = "center", x = 160, y = 210, w = 120, font = 2, c = "#ffffff", text = "STOP" },
            },
        }, ct);
        var screenEvent = await screenReceived.Task.WaitAsync(TimeSpan.FromSeconds(10), ct);
        screenEvent.GetProperty("robotId").GetGuid().ShouldBe(robot.Id);
        var screenItems = screenEvent.GetProperty("screen").GetProperty("items");
        screenItems.GetArrayLength().ShouldBe(2);
        screenItems[0].GetProperty("radius").GetInt32().ShouldBe(8);
        screenItems[1].GetProperty("text").GetString().ShouldBe("STOP");

        // What the Bluetooth scan hears reaches the web app the same way.
        await SendJsonAsync(socket, new
        {
            t = "tag",
            running = true,
            paused = false,
            devices = new object[]
            {
                new
                {
                    id = 4, kind = "named", name = "Fresh 'n Rebel B.V.", rssi = -64, age = 1200, model = "accessory",
                    mac = "D4:12:AB:00:11:22", bat = 1, away = false,
                },
                new { id = 5, kind = "unknown", name = "", rssi = -80, age = 0 },
            },
        }, ct);
        var tagEvent = await tagsReceived.Task.WaitAsync(TimeSpan.FromSeconds(10), ct);
        tagEvent.GetProperty("robotId").GetGuid().ShouldBe(robot.Id);
        var scan = tagEvent.GetProperty("scan");
        scan.GetProperty("running").GetBoolean().ShouldBeTrue();
        scan.GetProperty("devices")[0].GetProperty("name").GetString().ShouldBe("Fresh 'n Rebel B.V.");
        scan.GetProperty("devices")[0].GetProperty("ageMs").GetInt32().ShouldBe(1200);
        scan.GetProperty("devices")[0].GetProperty("model").GetString().ShouldBe("accessory");
        scan.GetProperty("devices")[0].GetProperty("address").GetString().ShouldBe("D4:12:AB:00:11:22");
        scan.GetProperty("devices")[0].GetProperty("battery").GetInt32().ShouldBe(1);
        scan.GetProperty("devices")[0].GetProperty("away").GetBoolean().ShouldBeFalse();

        // Older robot software does not send these, and the app must not show them as "full" or "nearby".
        scan.GetProperty("devices")[1].GetProperty("battery").ValueKind.ShouldBe(JsonValueKind.Null);
        scan.GetProperty("devices")[1].GetProperty("away").ValueKind.ShouldBe(JsonValueKind.Null);

        // Remote relay drive command reaches robot socket.
        var driveResp = await _client.PostAsJsonAsync(
            $"/api/v1/robots/{robot.Id}/remote/drive",
            new DriveCommandRequest(120, 120, 42),
            ct);
        driveResp.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var driveMsg = await ReceiveJsonAsync(socket, ct);
        driveMsg.GetProperty("t").GetString().ShouldBe("drive");
        driveMsg.GetProperty("l").GetInt32().ShouldBe(120);

        // Sleep settings reach the robot; values outside the limits do not.
        var sleepUrl = $"/api/v1/robots/{robot.Id}/remote/sleep";
        var badSleepResp = await _client.PutAsJsonAsync(sleepUrl, new RobotSleepSettingsDto(30, 5), ct);
        badSleepResp.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var sleepResp = await _client.PutAsJsonAsync(sleepUrl, new RobotSleepSettingsDto(60, 40), ct);
        sleepResp.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var sleepMsg = await ReceiveJsonAsync(socket, ct);
        sleepMsg.GetProperty("t").GetString().ShouldBe("sleep.set");
        sleepMsg.GetProperty("min").GetInt32().ShouldBe(60);
        sleepMsg.GetProperty("bat").GetInt32().ShouldBe(40);

        // The app switches the Bluetooth scan on the robot.
        var tagScanResp = await _client.PutAsJsonAsync(
            $"/api/v1/robots/{robot.Id}/remote/tag-scan",
            new TagScanRequest(true),
            ct);
        tagScanResp.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var tagScanMsg = await ReceiveJsonAsync(socket, ct);
        tagScanMsg.GetProperty("t").GetString().ShouldBe("tag.scan");
        tagScanMsg.GetProperty("on").GetBoolean().ShouldBeTrue();

        // Start a cleaning run via REST.
        var startResp = await _client.PostAsJsonAsync(
            "/api/v1/runs",
            new StartCleaningRunRequest(robot.Id, [areaId], true),
            ct);
        startResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var startedRun = (await startResp.Content.ReadFromJsonAsync<CleaningRunDetailResponse>(JsonOptions, ct))!;

        // Drain map.sync then verify run.start.
        var next1 = await ReceiveJsonAsync(socket, ct);
        var runStartMsg = next1.GetProperty("t").GetString() == "map.sync"
            ? await ReceiveJsonAsync(socket, ct)
            : next1;
        runStartMsg.GetProperty("t").GetString().ShouldBe("run.start");
        runStartMsg.GetProperty("runId").GetGuid().ShouldBe(startedRun.Id);

        // Report running and finished with trail.
        await SendJsonAsync(socket, new { t = "run.status", runId = startedRun.Id, state = "running" }, ct);
        await SendJsonAsync(socket, new
        {
            t = "run.finished",
            runId = startedRun.Id,
            aborted = false,
            distanceMm = 8500.5,
            bumps = 2,
            coveragePercent = 96.2,
            trail = new[] { new[] { 0, 0 }, new[] { 1500, 0 }, new[] { 1500, 1500 } },
        }, ct);

        // The server handles the message in the background, and a slow build machine needs more time for that.
        var runUrl = $"/api/v1/runs/{startedRun.Id}";
        var finished = await _client.GetFromJsonAsync<CleaningRunDetailResponse>(runUrl, JsonOptions, ct);
        for (var i = 0; i < 100 && finished?.Status != "Finished"; i++)
        {
            await Task.Delay(100, ct);
            finished = await _client.GetFromJsonAsync<CleaningRunDetailResponse>(runUrl, JsonOptions, ct);
        }

        finished.ShouldNotBeNull();
        finished.Status.ShouldBe("Finished");
        finished.Bumps.ShouldBe(2);
        finished.CoveragePercent.ShouldBe(96.2);
        finished.Trail.Count.ShouldBe(3);

        // Deleting the only map also empties the map on the robot, and cleaning is refused.
        (await _client.DeleteAsync($"/api/v1/maps/{map.Id}", ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var cleared = await ReceiveJsonAsync(socket, ct);
        cleared.GetProperty("t").GetString().ShouldBe("map.sync");
        cleared.GetProperty("map").GetProperty("version").GetInt32().ShouldBe(0);
        cleared.GetProperty("map").GetProperty("workAreas").GetArrayLength().ShouldBe(0);
        var refused = await _client.PostAsJsonAsync("/api/v1/runs", new StartCleaningRunRequest(robot.Id, [areaId], true), ct);
        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "done", ct);
    }

    private static async Task SendJsonAsync(WebSocket socket, object payload, CancellationToken ct)
    {
        var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload, JsonOptions));
        await socket.SendAsync(bytes, WebSocketMessageType.Text, true, ct);
    }

    private static async Task<JsonElement> ReceiveJsonAsync(WebSocket socket, CancellationToken ct)
    {
        var buffer = new byte[8192];
        using var stream = new MemoryStream();
        while (true)
        {
            var res = await socket.ReceiveAsync(buffer, ct);
            stream.Write(buffer, 0, res.Count);
            if (res.EndOfMessage)
            {
                using var doc = JsonDocument.Parse(stream.ToArray());
                return doc.RootElement.Clone();
            }
        }
    }
}
