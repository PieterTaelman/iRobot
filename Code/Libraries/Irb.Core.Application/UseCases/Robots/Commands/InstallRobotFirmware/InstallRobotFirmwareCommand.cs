using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Domain.Common;
using Irb.Core.Domain.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Commands.InstallRobotFirmware;

/// <summary>
/// Passes a signed firmware.bin on to the M5Stack. The signature is made in the browser and checked by the M5Stack,
/// so the server never needs the update password.
/// </summary>
public sealed record InstallRobotFirmwareCommand(
    Guid RobotId,
    ReadOnlyMemory<byte> Image,
    string Sha256,
    string Signature) : ICommand<Unit>;

public sealed class InstallRobotFirmwareValidator : AbstractValidator<InstallRobotFirmwareCommand>
{
    private const string HexPattern = "^[0-9a-f]{64}$";

    public InstallRobotFirmwareValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
        RuleFor(x => x.Image).Must(image => !image.IsEmpty).WithMessage("The firmware file is empty.");
        RuleFor(x => x.Sha256).NotEmpty().Matches(HexPattern);
        RuleFor(x => x.Signature).NotEmpty().Matches(HexPattern);
    }
}

public sealed class InstallRobotFirmwareHandler(IRobotRepository repository, IRobotFirmwareClient firmwareClient)
    : ICommandHandler<InstallRobotFirmwareCommand, Unit>
{
    public async ValueTask<Unit> Handle(InstallRobotFirmwareCommand command, CancellationToken cancellationToken)
    {
        var robot = await repository.GetByIdAsync(command.RobotId, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{command.RobotId}' was not found.");

        var image = FirmwareImage.Create(command.Image, command.Sha256);
        if (!await firmwareClient.InstallAsync(robot, image, command.Signature, cancellationToken))
        {
            throw new DomainException(
                "The M5Stack refused the update: the robot is moving or busy. Let it stand still and try again.");
        }

        return Unit.Value;
    }
}
