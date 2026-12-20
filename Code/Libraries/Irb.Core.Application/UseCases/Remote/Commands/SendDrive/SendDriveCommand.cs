using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Domain.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Remote.Commands.SendDrive;

public sealed record SendDriveCommand(Guid RobotId, int Left, int Right, int Seq = 0) : ICommand<Unit>;

public sealed class SendDriveValidator : AbstractValidator<SendDriveCommand>
{
    public SendDriveValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
        RuleFor(x => x.Left).InclusiveBetween(-Robot.MaxDriveSpeedLimit, Robot.MaxDriveSpeedLimit);
        RuleFor(x => x.Right).InclusiveBetween(-Robot.MaxDriveSpeedLimit, Robot.MaxDriveSpeedLimit);
    }
}

public sealed class SendDriveHandler(IRobotRepository robotRepository, IRobotGateway gateway)
    : ICommandHandler<SendDriveCommand, Unit>
{
    public async ValueTask<Unit> Handle(SendDriveCommand command, CancellationToken cancellationToken)
    {
        var robot = await robotRepository.GetByIdAsync(command.RobotId, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{command.RobotId}' was not found.");

        // Clamp wheel speeds to the robot's configured safety limit before forwarding.
        var max = robot.MaxDriveSpeedMmPerSec;
        var left = Math.Clamp(command.Left, -max, max);
        var right = Math.Clamp(command.Right, -max, max);

        await gateway.SendDriveAsync(robot.Id, left, right, command.Seq, cancellationToken);
        return Unit.Value;
    }
}
