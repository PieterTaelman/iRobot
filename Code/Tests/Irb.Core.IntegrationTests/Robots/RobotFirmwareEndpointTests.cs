using System.Buffers.Binary;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Irb.Core.Contracts.Robots;
using Irb.Core.IntegrationTests.Infrastructure;
using Shouldly;

namespace Irb.Core.IntegrationTests.Robots;

[TestClass]
public sealed class RobotFirmwareEndpointTests
{
    private IRobotApiFactory _factory = null!;
    private HttpClient _client = null!;
    private FakeUpdatePage _page = null!;

    public TestContext TestContext { get; set; } = null!;

    [TestInitialize]
    public async Task SetUpAsync()
    {
        await SqlServerContainer.ResetAsync(TestContext.CancellationToken);
        _page = new FakeUpdatePage();
        _factory = new IRobotApiFactory();
        _client = _factory.CreateClient();
    }

    [TestCleanup]
    public void TearDown()
    {
        _client.Dispose();
        _factory.Dispose();
        _page.Dispose();
    }

    [TestMethod]
    public async Task Install_SignedImage_ReachesTheRobotUnchanged()
    {
        // Arrange
        var url = await RegisterAsync(_page.Host);
        var image = CreateImage();
        var firmware = await GetFirmwareAsync(url);

        // Act
        using var response = await InstallAsync(url, image, firmware.Nonce, FakeUpdatePage.Password);

        // Assert
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        _page.Installed.ShouldBe(image);
    }

    [TestMethod]
    public async Task Install_WrongPassword_ReturnsReasonAndInstallsNothing()
    {
        var url = await RegisterAsync(_page.Host);
        var firmware = await GetFirmwareAsync(url);

        using var response = await InstallAsync(url, CreateImage(), firmware.Nonce, "another-password");

        await ShouldBeRefusedAsync(response, "update password is wrong");
    }

    [TestMethod]
    public async Task Install_RobotMoves_ReturnsReasonAndInstallsNothing()
    {
        var url = await RegisterAsync(_page.Host);
        _page.Moving = true;
        var firmware = await GetFirmwareAsync(url);

        using var response = await InstallAsync(url, CreateImage(), firmware.Nonce, FakeUpdatePage.Password);

        await ShouldBeRefusedAsync(response, "moving or busy");
    }

    [TestMethod]
    public async Task Install_VersionOnTrial_KeepsThePreviousVersion()
    {
        var url = await RegisterAsync(_page.Host);
        _page.Confirmed = false;
        var firmware = await GetFirmwareAsync(url);

        using var response = await InstallAsync(url, CreateImage(), firmware.Nonce, FakeUpdatePage.Password);

        await ShouldBeRefusedAsync(response, "on trial");
    }

    [TestMethod]
    public async Task Get_RobotNotReachable_ReturnsReason()
    {
        // Port 1 is never open on the test machine.
        var url = await RegisterAsync("127.0.0.1:1");

        using var response = await _client.GetAsync(url, TestContext.CancellationToken);

        await ShouldBeRefusedAsync(response, "cannot reach the M5Stack");
    }

    private static byte[] CreateImage()
    {
        // About as big as the real firmware, so the upload needs many packets.
        var image = RandomNumberGenerator.GetBytes(1_500_000);
        image[0] = 0xE9;
        BinaryPrimitives.WriteUInt16LittleEndian(image.AsSpan(12), 0);
        BinaryPrimitives.WriteUInt32LittleEndian(image.AsSpan(32), 0xABCD5432);
        return image;
    }

    private async Task<string> RegisterAsync(string directHost)
    {
        var ct = TestContext.CancellationToken;
        using var response = await _client.PostAsJsonAsync(
            "/api/v1/robots", new RegisterRobotRequest("Roomba 965", directHost), ct);
        var registered = await response.Content.ReadFromJsonAsync<RegisterRobotResponse>(ct);
        return $"/api/v1/robots/{registered!.Robot.Id}/firmware";
    }

    private async Task<RobotFirmwareResponse> GetFirmwareAsync(string url) =>
        (await _client.GetFromJsonAsync<RobotFirmwareResponse>(url, TestContext.CancellationToken))!;

    private async Task<HttpResponseMessage> InstallAsync(string url, byte[] image, string nonce, string password)
    {
        var sha256 = Convert.ToHexStringLower(SHA256.HashData(image));
        using var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = new ByteArrayContent(image) };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        request.Headers.Add("X-Sha256", sha256);
        request.Headers.Add("X-Auth", FakeUpdatePage.Sign(password, nonce, sha256));
        return await _client.SendAsync(request, TestContext.CancellationToken);
    }

    private async Task ShouldBeRefusedAsync(HttpResponseMessage response, string reason)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(TestContext.CancellationToken);
        problem.GetProperty("detail").GetString().ShouldNotBeNull().ShouldContain(reason);
        _page.Installed.ShouldBeNull();
    }
}
