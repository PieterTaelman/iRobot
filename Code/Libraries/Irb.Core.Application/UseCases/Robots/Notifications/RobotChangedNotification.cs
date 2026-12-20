using Irb.Core.Contracts.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Notifications;

/// <summary>
/// Published after any write to a robot so SignalR clients can refresh.
/// </summary>
public sealed record RobotChangedNotification(Guid RobotId, RobotChangeKind Kind) : INotification;
