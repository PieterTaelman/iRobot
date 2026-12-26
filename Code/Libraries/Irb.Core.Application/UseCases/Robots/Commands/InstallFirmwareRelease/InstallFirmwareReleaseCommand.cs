using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Domain.Common;
using Irb.Core.Domain.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Commands.InstallFirmwareRelease;

/// <summary>
/// Sends the firmware that came with the server to the M5Stack. There is no version to choose: it is always the latest.
/// A forgotten map recording is closed first, and a robot that is still busy gets some time to stand still.
/// </summary>
public sealed record InstallFirmwareReleaseCommand(Guid RobotId) : ICommand<Unit>;

public sealed class InstallFirmwareReleaseValidator : AbstractValidator<InstallFirmwareReleaseCommand>
{
    public InstallFirmwareReleaseValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
    }
}

public sealed class InstallFirmwareReleaseHandler(
    IRobotRepository repository,
    IFirmwareReleaseSource releases,
    IRobotFirmwareClient firmwareClient,
    IRobotStateCache stateCache,
    IRobotGateway gateway,
    TimeProvider timeProvider)
    : ICommandHandler<InstallFirmwareReleaseCommand, Unit>
{
    // Together about 30 seconds: remote control on the M5Stack only ends 10 seconds after the last movement.
    public const int MaxAttempts = 11;
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(3);

    public async ValueTask<Unit> Handle(InstallFirmwareReleaseCommand command, CancellationToken cancellationToken)
    {
        var robot = await repository.GetByIdAsync(command.RobotId, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{command.RobotId}' was not found.");

        var release = await releases.GetAsync(cancellationToken)
            ?? throw new DomainException("There is no update on the server.");
        if (!FirmwareRelease.IsNewer(release.Version, robot.FirmwareVersion))
        {
            throw new DomainException("The M5Stack already has the latest version.");
        }

        // Not the token of the request: locking the phone must not break off the waiting or the upload. The attempts and
        // the time limit of the client end it.
        for (var attempt = 1; attempt <= MaxAttempts; attempt++)
        {
            if (attempt > 1)
            {
                await Task.Delay(RetryDelay, timeProvider, CancellationToken.None);
            }

            await MakeReadyAsync(robot.Id);
            var firmware = await firmwareClient.GetFirmwareAsync(robot, CancellationToken.None);
            var signature = release.Sign(firmware.Nonce);
            if (await firmwareClient.InstallAsync(robot, release.Image, signature, CancellationToken.None))
            {
                return Unit.Value;
            }
        }

        throw new DomainException("The robot is still moving. Install the update when it stands still.");
    }

    /// <summary>
    /// Never stops a robot that drives, because someone may be counting on it. Only closes a recording that was left
    /// open, which firmware before 0.14.1 does not do by itself.
    /// </summary>
    private async ValueTask MakeReadyAsync(Guid robotId)
    {
        var status = stateCache.GetStatus(robotId);
        if (!status.Connected || status.Telemetry is not { } telemetry)
        {
            return;
        }

        if (telemetry.Run is not null)
        {
            throw new DomainException("The robot is cleaning. Install the update when it has finished.");
        }

        if (telemetry is { Recording: not null, LeftWheel: 0, RightWheel: 0 })
        {
            await gateway.SendMappingCommandAsync(robotId, "rec.cancel", null, null, CancellationToken.None);
        }
    }
}
