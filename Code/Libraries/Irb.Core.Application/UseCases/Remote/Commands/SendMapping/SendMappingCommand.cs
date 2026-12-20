using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Mediator;

namespace Irb.Core.Application.UseCases.Remote.Commands.SendMapping;

public sealed record SendMappingCommand(Guid RobotId, string Command, string? Kind = null, bool? On = null)
    : ICommand<Unit>;

public sealed class SendMappingValidator : AbstractValidator<SendMappingCommand>
{
    private static readonly string[] AllowedCommands =
        ["map.start", "rec.start", "rec.erase", "rec.done", "rec.cancel"];

    public SendMappingValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
        RuleFor(x => x.Command)
            .NotEmpty()
            .Must(cmd => AllowedCommands.Contains(cmd, StringComparer.Ordinal))
            .WithMessage("Unsupported mapping command.");
    }
}

public sealed class SendMappingHandler(IRobotGateway gateway) : ICommandHandler<SendMappingCommand, Unit>
{
    public async ValueTask<Unit> Handle(SendMappingCommand command, CancellationToken cancellationToken)
    {
        await gateway.SendMappingCommandAsync(
            command.RobotId,
            command.Command,
            command.Kind,
            command.On,
            cancellationToken);
        return Unit.Value;
    }
}
