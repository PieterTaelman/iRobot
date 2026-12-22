using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Application.UseCases.Runs.Notifications;
using Mediator;
using Microsoft.AspNetCore.SignalR;

namespace Irb.WebApi.Realtime;

public sealed class RobotConnectedSignalRHandler(IHubContext<RobotHub> hubContext)
    : INotificationHandler<RobotConnectedNotification>
{
    public async ValueTask Handle(RobotConnectedNotification notification, CancellationToken cancellationToken)
    {
        await hubContext.Clients.All.SendAsync(
            RobotHub.RobotConnectionChangedEvent,
            new
            {
                robotId = notification.RobotId,
                connected = true,
                firmwareVersion = notification.FirmwareVersion,
                mapVersion = notification.MapVersion,
                timestamp = notification.ConnectedAt,
            },
            cancellationToken);
    }
}

public sealed class RobotDisconnectedSignalRHandler(IHubContext<RobotHub> hubContext)
    : INotificationHandler<RobotDisconnectedNotification>
{
    public async ValueTask Handle(RobotDisconnectedNotification notification, CancellationToken cancellationToken)
    {
        await hubContext.Clients.All.SendAsync(
            RobotHub.RobotConnectionChangedEvent,
            new
            {
                robotId = notification.RobotId,
                connected = false,
                timestamp = notification.DisconnectedAt,
            },
            cancellationToken);
    }
}

public sealed class RobotTelemetrySignalRHandler(IHubContext<RobotHub> hubContext)
    : INotificationHandler<RobotTelemetryReceivedNotification>
{
    public async ValueTask Handle(RobotTelemetryReceivedNotification notification, CancellationToken cancellationToken)
    {
        await hubContext.Clients.All.SendAsync(
            RobotHub.RobotTelemetryEvent,
            new { robotId = notification.RobotId, telemetry = notification.Telemetry },
            cancellationToken);
    }
}

public sealed class MapChangedSignalRHandler(IHubContext<RobotHub> hubContext)
    : INotificationHandler<MapChangedNotification>
{
    public async ValueTask Handle(MapChangedNotification notification, CancellationToken cancellationToken)
    {
        await hubContext.Clients.All.SendAsync(
            RobotHub.MapChangedEvent,
            new
            {
                mapId = notification.MapId,
                robotId = notification.RobotId,
                version = notification.Version,
                kind = notification.Kind.ToString(),
            },
            cancellationToken);
    }
}

public sealed class RunStatusChangedSignalRHandler(IHubContext<RobotHub> hubContext)
    : INotificationHandler<RunStatusChangedNotification>
{
    public async ValueTask Handle(RunStatusChangedNotification notification, CancellationToken cancellationToken)
    {
        await hubContext.Clients.All.SendAsync(
            RobotHub.RunStatusChangedEvent,
            new
            {
                runId = notification.RunId,
                robotId = notification.RobotId,
                status = notification.Status,
                distanceMm = notification.DistanceMm,
                bumps = notification.Bumps,
                coveragePercent = notification.CoveragePercent,
                abortReason = notification.AbortReason,
            },
            cancellationToken);
    }
}
