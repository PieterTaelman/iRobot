using Irb.Core.Contracts.Remote;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Notifications;

public sealed record RobotConnectedNotification(
    Guid RobotId,
    string? FirmwareVersion,
    int? MapVersion,
    DateTimeOffset ConnectedAt) : INotification;

public sealed record RobotDisconnectedNotification(Guid RobotId, DateTimeOffset DisconnectedAt) : INotification;

public sealed record RobotTelemetryReceivedNotification(Guid RobotId, RobotTelemetryDto Telemetry) : INotification;
