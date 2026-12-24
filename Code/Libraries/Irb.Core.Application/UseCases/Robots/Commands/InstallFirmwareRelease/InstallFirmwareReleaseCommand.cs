using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Domain.Common;
using Irb.Core.Domain.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Commands.InstallFirmwareRelease;

/// <summary>
/// Sends the firmware that came with the server to the M5Stack. There is no version to choose: it is always the latest.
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
    IRobotFirmwareClient firmwareClient)
    : ICommandHandler<InstallFirmwareReleaseCommand, Unit>
{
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

        var firmware = await firmwareClient.GetFirmwareAsync(robot, cancellationToken);
        // Not the token of the request: locking the phone during the upload must not break it off. The client has its
        // own time limit.
        await firmwareClient.InstallAsync(robot, release.Image, release.Sign(firmware.Nonce), CancellationToken.None);
        return Unit.Value;
    }
}
