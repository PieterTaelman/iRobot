using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Contracts.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Commands.DeleteWorkArea;

public sealed record DeleteWorkAreaCommand(Guid MapId, Guid AreaId) : ICommand<MapDetailResponse>;

public sealed class DeleteWorkAreaValidator : AbstractValidator<DeleteWorkAreaCommand>
{
    public DeleteWorkAreaValidator()
    {
        RuleFor(x => x.MapId).NotEmpty();
        RuleFor(x => x.AreaId).NotEmpty();
    }
}

public sealed class DeleteWorkAreaHandler(
    IMapRepository repository,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<DeleteWorkAreaCommand, MapDetailResponse>
{
    public async ValueTask<MapDetailResponse> Handle(DeleteWorkAreaCommand command, CancellationToken cancellationToken)
    {
        var map = await repository.GetByIdAsync(command.MapId, cancellationToken)
            ?? throw new KeyNotFoundException($"Map '{command.MapId}' was not found.");

        map.RemoveWorkArea(command.AreaId, timeProvider.GetUtcNow(), currentUser.UserName);

        await repository.UpdateAsync(map, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(
            new MapChangedNotification(map.Id, map.RobotId, map.Version, MapChangeKind.Updated),
            cancellationToken);

        var updated = await repository.GetByIdAsync(map.Id, cancellationToken) ?? map;
        return updated.ToDetail();
    }
}
