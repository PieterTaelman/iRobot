using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Contracts.Maps;
using Irb.Core.Domain.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Commands.AddChannel;

public sealed record AddChannelCommand(
    Guid MapId,
    string Name,
    IReadOnlyList<PointDto> Polyline,
    int WidthMm) : ICommand<MapDetailResponse>;

public sealed class AddChannelValidator : AbstractValidator<AddChannelCommand>
{
    public AddChannelValidator()
    {
        RuleFor(x => x.MapId).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(Channel.NameMaxLength);
        RuleFor(x => x.Polyline).NotNull();
        RuleFor(x => x.WidthMm).InclusiveBetween(Channel.MinWidthMm, Channel.MaxWidthMm);
    }
}

public sealed class AddChannelHandler(
    IMapRepository repository,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<AddChannelCommand, MapDetailResponse>
{
    public async ValueTask<MapDetailResponse> Handle(AddChannelCommand command, CancellationToken cancellationToken)
    {
        var map = await repository.GetByIdAsync(command.MapId, cancellationToken)
            ?? throw new KeyNotFoundException($"Map '{command.MapId}' was not found.");

        map.AddChannel(
            command.Name,
            command.Polyline.ToDomain(),
            command.WidthMm,
            timeProvider.GetUtcNow(),
            currentUser.UserName);

        await repository.UpdateAsync(map, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(
            new MapChangedNotification(map.Id, map.RobotId, map.Version, MapChangeKind.Updated),
            cancellationToken);

        var updated = await repository.GetByIdAsync(map.Id, cancellationToken) ?? map;
        return updated.ToDetail();
    }
}
