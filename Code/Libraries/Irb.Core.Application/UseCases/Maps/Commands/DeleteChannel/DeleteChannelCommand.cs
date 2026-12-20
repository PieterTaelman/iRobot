using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Contracts.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Commands.DeleteChannel;

public sealed record DeleteChannelCommand(Guid MapId, Guid ChannelId) : ICommand<MapDetailResponse>;

public sealed class DeleteChannelValidator : AbstractValidator<DeleteChannelCommand>
{
    public DeleteChannelValidator()
    {
        RuleFor(x => x.MapId).NotEmpty();
        RuleFor(x => x.ChannelId).NotEmpty();
    }
}

public sealed class DeleteChannelHandler(
    IMapRepository repository,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<DeleteChannelCommand, MapDetailResponse>
{
    public async ValueTask<MapDetailResponse> Handle(DeleteChannelCommand command, CancellationToken cancellationToken)
    {
        var map = await repository.GetByIdAsync(command.MapId, cancellationToken)
            ?? throw new KeyNotFoundException($"Map '{command.MapId}' was not found.");

        map.RemoveChannel(command.ChannelId, timeProvider.GetUtcNow(), currentUser.UserName);

        await repository.UpdateAsync(map, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(
            new MapChangedNotification(map.Id, map.RobotId, map.Version, MapChangeKind.Updated),
            cancellationToken);

        var updated = await repository.GetByIdAsync(map.Id, cancellationToken) ?? map;
        return updated.ToDetail();
    }
}
