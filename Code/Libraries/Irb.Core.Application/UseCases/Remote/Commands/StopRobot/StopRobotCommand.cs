using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Mediator;

namespace Irb.Core.Application.UseCases.Remote.Commands.StopRobot;

public sealed record StopRobotCommand(Guid RobotId) : ICommand<Unit>;

public sealed class StopRobotValidator : AbstractValidator<StopRobotCommand>
{
    public StopRobotValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
    }
}

public sealed class StopRobotHandler(IRobotGateway gateway) : ICommandHandler<StopRobotCommand, Unit>
{
    public async ValueTask<Unit> Handle(StopRobotCommand command, CancellationToken cancellationToken)
    {
        await gateway.SendStopAsync(command.RobotId, cancellationToken);
        return Unit.Value;
    }
}
