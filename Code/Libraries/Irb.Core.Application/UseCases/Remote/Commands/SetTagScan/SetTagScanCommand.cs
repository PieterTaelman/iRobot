using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Mediator;

namespace Irb.Core.Application.UseCases.Remote.Commands.SetTagScan;

/// <summary>Starts or stops the Bluetooth scan on the robot. The robot reports what it hears by itself.</summary>
public sealed record SetTagScanCommand(Guid RobotId, bool On) : ICommand<Unit>;

public sealed class SetTagScanValidator : AbstractValidator<SetTagScanCommand>
{
    public SetTagScanValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
    }
}

public sealed class SetTagScanHandler(IRobotGateway gateway) : ICommandHandler<SetTagScanCommand, Unit>
{
    public async ValueTask<Unit> Handle(SetTagScanCommand command, CancellationToken cancellationToken)
    {
        await gateway.SendTagScanAsync(command.RobotId, command.On, cancellationToken);
        return Unit.Value;
    }
}
