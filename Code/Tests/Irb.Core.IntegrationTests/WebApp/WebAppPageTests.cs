using Irb.Core.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Shouldly;

namespace Irb.Core.IntegrationTests.WebApp;

[TestClass]
public sealed class WebAppPageTests
{
    [TestMethod]
    [DataRow("/index.html")]
    [DataRow("/map")]
    public async Task Get_AppPage_TellsTheBrowserToCheckForANewVersion(string path)
    {
        // Arrange
        var webRoot = Directory.CreateTempSubdirectory("irobot-web");
        await File.WriteAllTextAsync(Path.Combine(webRoot.FullName, "index.html"), "<html></html>");
        await using var api = new IRobotApiFactory();
        await using var app = api.WithWebHostBuilder(builder => builder.UseWebRoot(webRoot.FullName));
        using var client = app.CreateClient();

        // Act
        using var response = await client.GetAsync(path);

        // Assert
        response.EnsureSuccessStatusCode();
        response.Headers.CacheControl.ShouldNotBeNull().NoCache.ShouldBeTrue();
        webRoot.Delete(recursive: true);
    }
}
