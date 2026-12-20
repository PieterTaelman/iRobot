using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Contracts.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Commands.RotateRobotApiKey;

public sealed record RotateRobotApiKeyCommand(Guid Id) : ICommand<RotateRobotApiKeyResponse>;

public sealed class RotateRobotApiKeyValidator : AbstractValidator<RotateRobotApiKeyCommand>
{
    public RotateRobotApiKeyValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}

public sealed class RotateRobotApiKeyHandler(
    IRobotRepository repository,
    IRobotApiKeyGenerator apiKeyGenerator,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<RotateRobotApiKeyCommand, RotateRobotApiKeyResponse>
{
    public async ValueTask<RotateRobotApiKeyResponse> Handle(
        RotateRobotApiKeyCommand command,
        CancellationToken cancellationToken)
    {
        var robot = await repository.GetByIdAsync(command.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{command.Id}' was not found.");

        var (plaintextKey, keyHash) = apiKeyGenerator.Generate();
        robot.RotateApiKey(keyHash, timeProvider.GetUtcNow(), currentUser.UserName);

        await repository.UpdateAsync(robot, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(new RobotChangedNotification(robot.Id, RobotChangeKind.ApiKeyRotated), cancellationToken);

        var updated = await repository.GetByIdAsync(robot.Id, cancellationToken) ?? robot;
        return new RotateRobotApiKeyResponse(updated.ToResponse(), plaintextKey);
    }
}
