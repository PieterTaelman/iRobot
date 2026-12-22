namespace Irb.WebApi.Gateway;

/// <summary>
/// Hides everything except /ws/robot on the port the robot uses on the home network.
/// The app has no login of its own, so the web app and the API must only be reachable through Tailscale.
/// </summary>
public sealed class RobotLanPortMiddleware(RequestDelegate next, IConfiguration configuration)
{
    private readonly int? _lanPort = configuration.GetValue<int?>("RobotGateway:LanPort");

    public Task InvokeAsync(HttpContext context)
    {
        if (context.Connection.LocalPort == _lanPort && context.Request.Path != RobotWebSocketEndpoint.Path)
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return Task.CompletedTask;
        }

        return next(context);
    }
}
