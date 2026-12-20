using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Common.Exceptions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Commands.UpdateRobot;

public sealed record UpdateRobotCommand(
    Guid Id,
    string Name,
    string? DirectHost,
    int MaxDriveSpeedMmPerSec,
    int MaxRecordSpeedMmPerSec,
    string RowVersion) : ICommand<RobotResponse>;

public sealed class UpdateRobotValidator : AbstractValidator<UpdateRobotCommand>
{
    public UpdateRobotValidator()
    {
        RuleFor(x => x.Id).NotEmpty();

        RuleFor(x => x.Name)
            .NotEmpty()
            .MaximumLength(Robot.NameMaxLength);

        RuleFor(x => x.DirectHost)
            .MaximumLength(Robot.DirectHostMaxLength)
            .When(x => x.DirectHost is not null);

        RuleFor(x => x.MaxDriveSpeedMmPerSec)
            .InclusiveBetween(Robot.MinSpeedMmPerSec, Robot.MaxDriveSpeedLimit);

        RuleFor(x => x.MaxRecordSpeedMmPerSec)
            .InclusiveBetween(Robot.MinSpeedMmPerSec, Robot.MaxRecordSpeedLimit);

        RuleFor(x => x.RowVersion)
            .NotEmpty()
            .Must(IsValidBase64)
            .WithMessage("RowVersion must be a valid base64 string.");
    }

    private static bool IsValidBase64(string? value) =>
        !string.IsNullOrWhiteSpace(value) && Convert.TryFromBase64String(value, new byte[64], out _);
}

public sealed class UpdateRobotHandler(
    IRobotRepository repository,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<UpdateRobotCommand, RobotResponse>
{
    public async ValueTask<RobotResponse> Handle(UpdateRobotCommand command, CancellationToken cancellationToken)
    {
        var robot = await repository.GetByIdAsync(command.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{command.Id}' was not found.");

        var expectedRowVersion = Convert.FromBase64String(command.RowVersion);
        if (!robot.RowVersion.SequenceEqual(expectedRowVersion))
        {
            throw new ConcurrencyException("Robot was modified by someone else. Reload and try again.");
        }

        robot.Update(
            command.Name,
            command.DirectHost,
            command.MaxDriveSpeedMmPerSec,
            command.MaxRecordSpeedMmPerSec,
            timeProvider.GetUtcNow(),
            currentUser.UserName);

        await repository.UpdateAsync(robot, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(new RobotChangedNotification(robot.Id, RobotChangeKind.Updated), cancellationToken);

        var updated = await repository.GetByIdAsync(robot.Id, cancellationToken) ?? robot;
        return updated.ToResponse();
    }
}
