using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Mediator;

namespace Irb.WebApi.Gateway;

/// <summary>
/// Pushes the updated map to the robot whenever its active map changes.
/// </summary>
public sealed class MapChangedSyncHandler(
    IRobotRepository robotRepository,
    IMapRepository mapRepository,
    IRobotGateway gateway,
    IRobotStateCache stateCache,
    ILogger<MapChangedSyncHandler> logger)
    : INotificationHandler<MapChangedNotification>
{
    public async ValueTask Handle(MapChangedNotification notification, CancellationToken cancellationToken)
    {
        if (notification.Kind == MapChangeKind.Deleted || !gateway.IsConnected(notification.RobotId))
        {
            return;
        }

        var robot = await robotRepository.GetByIdAsync(notification.RobotId, cancellationToken);
        if (robot?.ActiveMapId != notification.MapId)
        {
            return;
        }

        var map = await mapRepository.GetByIdAsync(notification.MapId, cancellationToken);
        if (map is null)
        {
            return;
        }

        try
        {
            await gateway.SyncMapAsync(robot.Id, map, cancellationToken);
            stateCache.UpdateMapVersion(robot.Id, map.Version);
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Failed to sync map {MapId} v{Version} to robot {RobotId}.", map.Id, map.Version, robot.Id);
        }
    }
}
