using FluentValidation;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Domain.Common;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Commands.DeleteMap;

public sealed record DeleteMapCommand(Guid Id) : ICommand<Unit>;

public sealed class DeleteMapValidator : AbstractValidator<DeleteMapCommand>
{
    public DeleteMapValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}

public sealed class DeleteMapHandler(
    IMapRepository mapRepository,
    IRobotRepository robotRepository,
    IPublisher publisher)
    : ICommandHandler<DeleteMapCommand, Unit>
{
    public async ValueTask<Unit> Handle(DeleteMapCommand command, CancellationToken cancellationToken)
    {
        var map = await mapRepository.GetByIdAsync(command.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Map '{command.Id}' was not found.");

        var robot = await robotRepository.GetByIdAsync(map.RobotId, cancellationToken);
        if (robot?.ActiveMapId == map.Id)
        {
            throw new DomainException("The active map cannot be deleted. Choose another active map first.");
        }

        await mapRepository.DeleteAsync(map.Id, cancellationToken);
        await mapRepository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(
            new MapChangedNotification(map.Id, map.RobotId, map.Version, MapChangeKind.Deleted),
            cancellationToken);

        return Unit.Value;
    }
}
