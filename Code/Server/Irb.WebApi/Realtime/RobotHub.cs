using Microsoft.AspNetCore.SignalR;

namespace Irb.WebApi.Realtime;

/// <summary>
/// Server-to-client push hub for robot updates and (in later phases) live telemetry and run progress.
/// </summary>
public sealed class RobotHub : Hub
{
    public const string Path = "/hubs/robot";
    public const string RobotChangedEvent = "robotChanged";
}
