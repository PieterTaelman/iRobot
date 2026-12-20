using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Irb.Core.Contracts.Maps;
using Irb.Core.Contracts.Robots;
using Irb.Core.IntegrationTests.Infrastructure;
using Shouldly;

namespace Irb.Core.IntegrationTests.Maps;

[TestClass]
public sealed class MapsEndpointTests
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
    public async Task CreateMapAndGeometry_BumpsVersionAndEnforcesActiveMapDeleteGuard()
    {
        var ct = TestContext.CancellationToken;
        var robot = (await (await _client.PostAsJsonAsync("/api/v1/robots", new RegisterRobotRequest("Roomba 965"), ct))
            .Content.ReadFromJsonAsync<RegisterRobotResponse>(JsonOptions, ct))!.Robot;

        var createMap = await _client.PostAsJsonAsync("/api/v1/maps", new CreateMapRequest(robot.Id, "Ground floor"), ct);
        createMap.StatusCode.ShouldBe(HttpStatusCode.Created);
        var map = await createMap.Content.ReadFromJsonAsync<MapDetailResponse>(JsonOptions, ct);
        map.ShouldNotBeNull();
        map.Version.ShouldBe(1);

        // Add work area A (2x2 m = 4 m²)
        var afterA = await (await _client.PostAsJsonAsync(
            $"/api/v1/maps/{map.Id}/work-areas",
            new UpsertWorkAreaRequest(
                "Living",
                [new(0, 0), new(2000, 0), new(2000, 2000), new(0, 2000)],
                "Driven",
                true),
            ct)).Content.ReadFromJsonAsync<MapDetailResponse>(JsonOptions, ct);
        afterA!.Version.ShouldBe(2);

        // Add work area B
        var afterB = await (await _client.PostAsJsonAsync(
            $"/api/v1/maps/{map.Id}/work-areas",
            new UpsertWorkAreaRequest(
                "Kitchen",
                [new(2600, 0), new(4600, 0), new(4600, 2000), new(2600, 2000)],
                "Driven",
                true),
            ct)).Content.ReadFromJsonAsync<MapDetailResponse>(JsonOptions, ct);
        afterB!.Version.ShouldBe(3);

        // Add no-go zone inside Living
        var afterNoGo = await _client.PostAsJsonAsync(
            $"/api/v1/maps/{map.Id}/no-go-zones",
            new UpsertNoGoZoneRequest("Pet bowls", [new(300, 300), new(700, 300), new(700, 700), new(300, 700)], "Drawn"),
            ct);
        afterNoGo.StatusCode.ShouldBe(HttpStatusCode.OK);

        // Add channel connecting Living and Kitchen
        var afterChannel = await _client.PostAsJsonAsync(
            $"/api/v1/maps/{map.Id}/channels",
            new UpsertChannelRequest("Doorway", [new(1900, 1000), new(2700, 1000)], 400),
            ct);
        afterChannel.StatusCode.ShouldBe(HttpStatusCode.OK);
        var finalMap = await afterChannel.Content.ReadFromJsonAsync<MapDetailResponse>(JsonOptions, ct);
        finalMap!.Version.ShouldBe(5);
        finalMap.WorkAreas.Count.ShouldBe(2);
        finalMap.NoGoZones.Count.ShouldBe(1);
        finalMap.Channels.Count.ShouldBe(1);

        // Activate map and verify delete is blocked with 400
        var activate = await _client.PutAsJsonAsync(
            $"/api/v1/robots/{robot.Id}/active-map",
            new SetActiveMapRequest(map.Id, robot.RowVersion),
            ct);
        activate.StatusCode.ShouldBe(HttpStatusCode.OK);

        var blockedDelete = await _client.DeleteAsync($"/api/v1/maps/{map.Id}", ct);
        blockedDelete.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [TestMethod]
    public async Task AddNoGoZone_OutsideWorkAreas_Returns400()
    {
        var ct = TestContext.CancellationToken;
        var robot = (await (await _client.PostAsJsonAsync("/api/v1/robots", new RegisterRobotRequest("Roomba 965"), ct))
            .Content.ReadFromJsonAsync<RegisterRobotResponse>(JsonOptions, ct))!.Robot;
        var map = (await (await _client.PostAsJsonAsync("/api/v1/maps", new CreateMapRequest(robot.Id, "Empty"), ct))
            .Content.ReadFromJsonAsync<MapDetailResponse>(JsonOptions, ct))!;

        var bad = await _client.PostAsJsonAsync(
            $"/api/v1/maps/{map.Id}/no-go-zones",
            new UpsertNoGoZoneRequest("Orphan", [new(0, 0), new(500, 0), new(500, 500)], "Drawn"),
            ct);

        bad.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
