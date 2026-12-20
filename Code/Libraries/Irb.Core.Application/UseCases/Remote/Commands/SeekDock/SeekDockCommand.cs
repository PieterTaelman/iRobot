using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Mediator;

namespace Irb.Core.Application.UseCases.Remote.Commands.SeekDock;

public sealed record SeekDockCommand(Guid RobotId) : ICommand<Unit>;

public sealed class SeekDockValidator : AbstractValidator<SeekDockCommand>
{
    public SeekDockValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
    }
}

public sealed class SeekDockHandler(IRobotGateway gateway) : ICommandHandler<SeekDockCommand, Unit>
{
    public async ValueTask<Unit> Handle(SeekDockCommand command, CancellationToken cancellationToken)
    {
        await gateway.SendDockAsync(command.RobotId, cancellationToken);
        return Unit.Value;
    }
}
