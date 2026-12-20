using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Commands.RegisterRobot;

public sealed record RegisterRobotCommand(
    string Name,
    string? DirectHost,
    int? MaxDriveSpeedMmPerSec,
    int? MaxRecordSpeedMmPerSec) : ICommand<RegisterRobotResponse>;

public sealed class RegisterRobotValidator : AbstractValidator<RegisterRobotCommand>
{
    public RegisterRobotValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty()
            .MaximumLength(Robot.NameMaxLength);

        RuleFor(x => x.DirectHost)
            .MaximumLength(Robot.DirectHostMaxLength)
            .When(x => x.DirectHost is not null);

        RuleFor(x => x.MaxDriveSpeedMmPerSec)
            .InclusiveBetween(Robot.MinSpeedMmPerSec, Robot.MaxDriveSpeedLimit)
            .When(x => x.MaxDriveSpeedMmPerSec.HasValue);

        RuleFor(x => x.MaxRecordSpeedMmPerSec)
            .InclusiveBetween(Robot.MinSpeedMmPerSec, Robot.MaxRecordSpeedLimit)
            .When(x => x.MaxRecordSpeedMmPerSec.HasValue);
    }
}

public sealed class RegisterRobotHandler(
    IRobotRepository repository,
    IRobotApiKeyGenerator apiKeyGenerator,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<RegisterRobotCommand, RegisterRobotResponse>
{
    public async ValueTask<RegisterRobotResponse> Handle(
        RegisterRobotCommand command,
        CancellationToken cancellationToken)
    {
        var (plaintextKey, keyHash) = apiKeyGenerator.Generate();
        var robot = Robot.Register(
            command.Name,
            keyHash,
            command.DirectHost,
            command.MaxDriveSpeedMmPerSec,
            command.MaxRecordSpeedMmPerSec,
            timeProvider.GetUtcNow(),
            currentUser.UserName);

        await repository.AddAsync(robot, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(new RobotChangedNotification(robot.Id, RobotChangeKind.Registered), cancellationToken);

        var saved = await repository.GetByIdAsync(robot.Id, cancellationToken) ?? robot;
        return new RegisterRobotResponse(saved.ToResponse(), plaintextKey);
    }
}
