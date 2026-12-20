using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Contracts.Robots;
using Mediator;
using Microsoft.AspNetCore.SignalR;

namespace Irb.WebApi.Realtime;

/// <summary>
/// Forwards domain RobotChangedNotification messages to all connected SignalR clients.
/// </summary>
public sealed class RobotChangedSignalRHandler(IHubContext<RobotHub> hubContext)
    : INotificationHandler<RobotChangedNotification>
{
    public async ValueTask Handle(RobotChangedNotification notification, CancellationToken cancellationToken)
    {
        var payload = new RobotChangedEvent(notification.RobotId, notification.Kind);
        await hubContext.Clients.All.SendAsync(RobotHub.RobotChangedEvent, payload, cancellationToken);
    }
}
