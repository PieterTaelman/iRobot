using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Irb.Core.Contracts.Common;
using Irb.Core.Contracts.Robots;
using Irb.Core.IntegrationTests.Infrastructure;
using Shouldly;

namespace Irb.Core.IntegrationTests.Robots;

[TestClass]
public sealed class RobotsEndpointTests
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
    public async Task RegisterAndGetRobot_ReturnsCreatedAndPersistedRobot()
    {
        var ct = TestContext.CancellationToken;

        var create = await _client.PostAsJsonAsync(
            "/api/v1/robots",
            new RegisterRobotRequest("Roomba 965", "irobot.local", 260, 150),
            ct);

        create.StatusCode.ShouldBe(HttpStatusCode.Created);
        var created = await create.Content.ReadFromJsonAsync<RegisterRobotResponse>(JsonOptions, ct);
        created.ShouldNotBeNull();
        created.ApiKey.ShouldStartWith("irb_");
        created.Robot.Name.ShouldBe("Roomba 965");

        var fetched = await _client.GetFromJsonAsync<RobotResponse>($"/api/v1/robots/{created.Robot.Id}", JsonOptions, ct);
        fetched.ShouldNotBeNull();
        fetched.DirectHost.ShouldBe("irobot.local");
        fetched.MaxDriveSpeedMmPerSec.ShouldBe(260);
    }

    [TestMethod]
    public async Task RegisterRobot_BlankName_Returns400()
    {
        var response = await _client.PostAsJsonAsync(
            "/api/v1/robots",
            new RegisterRobotRequest("   "),
            TestContext.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [TestMethod]
    public async Task GetRobot_UnknownId_Returns404()
    {
        var response = await _client.GetAsync($"/api/v1/robots/{Guid.CreateVersion7()}", TestContext.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestMethod]
    public async Task UpdateRobot_StaleRowVersion_Returns409()
    {
        var ct = TestContext.CancellationToken;
        var created = await (await _client.PostAsJsonAsync("/api/v1/robots", new RegisterRobotRequest("Roomba 965"), ct))
            .Content.ReadFromJsonAsync<RegisterRobotResponse>(JsonOptions, ct);
        created.ShouldNotBeNull();

        var firstUpdate = await _client.PutAsJsonAsync(
            $"/api/v1/robots/{created.Robot.Id}",
            new UpdateRobotRequest("Roomba Downstairs", "192.168.1.42", 250, 150, created.Robot.RowVersion),
            ct);
        firstUpdate.StatusCode.ShouldBe(HttpStatusCode.OK);

        // Sending the original RowVersion again must fail with 409 Conflict.
        var staleUpdate = await _client.PutAsJsonAsync(
            $"/api/v1/robots/{created.Robot.Id}",
            new UpdateRobotRequest("Roomba Conflict", null, 250, 150, created.Robot.RowVersion),
            ct);
        staleUpdate.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [TestMethod]
    public async Task RotateApiKey_ReturnsNewKeyAndChangesRowVersion()
    {
        var ct = TestContext.CancellationToken;
        var created = await (await _client.PostAsJsonAsync("/api/v1/robots", new RegisterRobotRequest("Roomba 965"), ct))
            .Content.ReadFromJsonAsync<RegisterRobotResponse>(JsonOptions, ct);
        created.ShouldNotBeNull();

        var rotate = await _client.PostAsync($"/api/v1/robots/{created.Robot.Id}/rotate-api-key", null, ct);
        rotate.StatusCode.ShouldBe(HttpStatusCode.OK);
        var rotated = await rotate.Content.ReadFromJsonAsync<RotateRobotApiKeyResponse>(JsonOptions, ct);
        rotated.ShouldNotBeNull();
        rotated.ApiKey.ShouldNotBe(created.ApiKey);
        rotated.Robot.RowVersion.ShouldNotBe(created.Robot.RowVersion);
    }

    [TestMethod]
    public async Task DeleteRobot_RemovesRow()
    {
        var ct = TestContext.CancellationToken;
        var created = await (await _client.PostAsJsonAsync("/api/v1/robots", new RegisterRobotRequest("Temp Bot"), ct))
            .Content.ReadFromJsonAsync<RegisterRobotResponse>(JsonOptions, ct);
        created.ShouldNotBeNull();

        var delete = await _client.DeleteAsync($"/api/v1/robots/{created.Robot.Id}", ct);
        delete.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var after = await _client.GetAsync($"/api/v1/robots/{created.Robot.Id}", ct);
        after.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestMethod]
    public async Task GetRobots_SearchAndSort_FiltersAndOrdersResults()
    {
        var ct = TestContext.CancellationToken;
        await _client.PostAsJsonAsync("/api/v1/robots", new RegisterRobotRequest("Beta Bot"), ct);
        await _client.PostAsJsonAsync("/api/v1/robots", new RegisterRobotRequest("Alpha Bot"), ct);
        await _client.PostAsJsonAsync("/api/v1/robots", new RegisterRobotRequest("Garage Roomba"), ct);

        var page = await _client.GetFromJsonAsync<PagedResult<RobotResponse>>(
            "/api/v1/robots?search=Bot&sortBy=Name&sortDescending=true",
            JsonOptions,
            ct);

        page.ShouldNotBeNull();
        page.TotalCount.ShouldBe(2);
        page.Items.Select(x => x.Name).ToArray().ShouldBe(["Beta Bot", "Alpha Bot"]);
    }

    [TestMethod]
    public async Task Startup_WithQuartzJobsEnabled_ValidatesQuartzSchemaAndReportsReady()
    {
        using var jobsFactory = new IRobotApiFactory(jobsEnabled: true);
        using var jobsClient = jobsFactory.CreateClient();

        var ready = await jobsClient.GetAsync("/health/ready", TestContext.CancellationToken);
        ready.StatusCode.ShouldBe(HttpStatusCode.OK);
    }
}
