using Irb.WebApi.Gateway;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Shouldly;

namespace Irb.Core.IntegrationTests.Gateway;

[TestClass]
public sealed class RobotLanPortMiddlewareTests
{
    [TestMethod]
    [DataRow(5180, "/ws/robot", true)]
    [DataRow(5180, "/", false)]
    [DataRow(5180, "/api/v1/robots", false)]
    [DataRow(5180, "/hubs/robot", false)]
    [DataRow(8080, "/api/v1/robots", true)]
    public async Task InvokeAsync_RequestOnPort_OnlyPassesRobotSocketOnLanPort(int port, string path, bool passes)
    {
        // Arrange
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection([new("RobotGateway:LanPort", "5180")])
            .Build();
        var nextCalled = false;
        var middleware = new RobotLanPortMiddleware(
            _ =>
            {
                nextCalled = true;
                return Task.CompletedTask;
            },
            configuration);
        var context = new DefaultHttpContext();
        context.Connection.LocalPort = port;
        context.Request.Path = path;

        // Act
        await middleware.InvokeAsync(context);

        // Assert
        nextCalled.ShouldBe(passes);
        context.Response.StatusCode.ShouldBe(passes ? StatusCodes.Status200OK : StatusCodes.Status404NotFound);
    }
}
