using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Mediator;

namespace Irb.Core.Application.UseCases.Remote.Commands.SetSleepSettings;

/// <summary>The robot keeps these settings itself and reports them in its telemetry, so the server stores nothing.</summary>
public sealed record SetSleepSettingsCommand(Guid RobotId, int AwakeMinutes, int MinBatteryPercent) : ICommand<Unit>;

public sealed class SetSleepSettingsValidator : AbstractValidator<SetSleepSettingsCommand>
{
    public SetSleepSettingsValidator()
    {
        // Same limits as SleepSettings in the firmware.
        RuleFor(x => x.RobotId).NotEmpty();
        RuleFor(x => x.AwakeMinutes).InclusiveBetween(0, 480);
        RuleFor(x => x.MinBatteryPercent).InclusiveBetween(10, 90);
    }
}

public sealed class SetSleepSettingsHandler(IRobotGateway gateway) : ICommandHandler<SetSleepSettingsCommand, Unit>
{
    public async ValueTask<Unit> Handle(SetSleepSettingsCommand command, CancellationToken cancellationToken)
    {
        await gateway.SendSleepSettingsAsync(
            command.RobotId,
            command.AwakeMinutes,
            command.MinBatteryPercent,
            cancellationToken);
        return Unit.Value;
    }
}
