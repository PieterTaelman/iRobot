using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Irb.Core.Contracts.Robots;
using Irb.Core.Contracts.Schedules;
using Irb.Core.IntegrationTests.Infrastructure;
using Shouldly;

namespace Irb.Core.IntegrationTests.Schedules;

[TestClass]
public sealed class SchedulesEndpointTests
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
    public async Task ScheduleCrud_AndStaleRowVersion_WorksEndToEnd()
    {
        var ct = TestContext.CancellationToken;
        var robot = (await (await _client.PostAsJsonAsync("/api/v1/robots", new RegisterRobotRequest("Roomba 965"), ct))
            .Content.ReadFromJsonAsync<RegisterRobotResponse>(JsonOptions, ct))!.Robot;

        var areaId = Guid.CreateVersion7();
        var create = await _client.PostAsJsonAsync(
            "/api/v1/schedules",
            new CreateScheduleRequest(robot.Id, "Weekday morning", 0b0111110, "09:00", [areaId], true, true),
            ct);
        create.StatusCode.ShouldBe(HttpStatusCode.Created);
        var created = (await create.Content.ReadFromJsonAsync<ScheduleResponse>(JsonOptions, ct))!;

        var update = await _client.PutAsJsonAsync(
            $"/api/v1/schedules/{created.Id}",
            new UpdateScheduleRequest("Mon/Wed/Fri", 0b0101010, "10:15", [areaId], false, true, created.RowVersion),
            ct);
        update.StatusCode.ShouldBe(HttpStatusCode.OK);
        var updated = (await update.Content.ReadFromJsonAsync<ScheduleResponse>(JsonOptions, ct))!;
        updated.TimeOfDay.ShouldBe("10:15");
        updated.CleaningMotors.ShouldBeFalse();

        // Stale rowVersion -> 409
        var stale = await _client.PutAsJsonAsync(
            $"/api/v1/schedules/{created.Id}",
            new UpdateScheduleRequest("Conflict", 0b0101010, "10:15", [areaId], false, true, created.RowVersion),
            ct);
        stale.StatusCode.ShouldBe(HttpStatusCode.Conflict);

        var delete = await _client.DeleteAsync($"/api/v1/schedules/{created.Id}", ct);
        delete.StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }
}
