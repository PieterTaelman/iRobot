using Mediator;

namespace Irb.Core.Application.UseCases.Runs.Notifications;

public sealed record RunStatusChangedNotification(
    Guid RunId,
    Guid RobotId,
    string Status,
    double DistanceMm,
    int Bumps,
    double CoveragePercent,
    string? AbortReason = null) : INotification;
