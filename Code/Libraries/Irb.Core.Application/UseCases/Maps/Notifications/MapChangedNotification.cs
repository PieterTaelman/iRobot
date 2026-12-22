using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Notifications;

public enum MapChangeKind
{
    Created,
    Updated,
    Deleted,
    Activated,
}

public sealed record MapChangedNotification(
    Guid MapId,
    Guid RobotId,
    int Version,
    MapChangeKind Kind) : INotification;
