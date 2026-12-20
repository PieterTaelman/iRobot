using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Contracts.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Commands.DeleteNoGoZone;

public sealed record DeleteNoGoZoneCommand(Guid MapId, Guid ZoneId) : ICommand<MapDetailResponse>;

public sealed class DeleteNoGoZoneValidator : AbstractValidator<DeleteNoGoZoneCommand>
{
    public DeleteNoGoZoneValidator()
    {
        RuleFor(x => x.MapId).NotEmpty();
        RuleFor(x => x.ZoneId).NotEmpty();
    }
}

public sealed class DeleteNoGoZoneHandler(
    IMapRepository repository,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<DeleteNoGoZoneCommand, MapDetailResponse>
{
    public async ValueTask<MapDetailResponse> Handle(DeleteNoGoZoneCommand command, CancellationToken cancellationToken)
    {
        var map = await repository.GetByIdAsync(command.MapId, cancellationToken)
            ?? throw new KeyNotFoundException($"Map '{command.MapId}' was not found.");

        map.RemoveNoGoZone(command.ZoneId, timeProvider.GetUtcNow(), currentUser.UserName);

        await repository.UpdateAsync(map, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(
            new MapChangedNotification(map.Id, map.RobotId, map.Version, MapChangeKind.Updated),
            cancellationToken);

        var updated = await repository.GetByIdAsync(map.Id, cancellationToken) ?? map;
        return updated.ToDetail();
    }
}
