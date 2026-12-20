using FluentValidation;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Contracts.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Commands.DeleteRobot;

public sealed record DeleteRobotCommand(Guid Id) : ICommand;

public sealed class DeleteRobotValidator : AbstractValidator<DeleteRobotCommand>
{
    public DeleteRobotValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}

public sealed class DeleteRobotHandler(
    IRobotRepository repository,
    IPublisher publisher)
    : ICommandHandler<DeleteRobotCommand>
{
    public async ValueTask<Unit> Handle(DeleteRobotCommand command, CancellationToken cancellationToken)
    {
        var existing = await repository.GetByIdAsync(command.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{command.Id}' was not found.");

        await repository.DeleteAsync(existing.Id, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(new RobotChangedNotification(existing.Id, RobotChangeKind.Deleted), cancellationToken);
        return Unit.Value;
    }
}
