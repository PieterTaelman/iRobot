using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Contracts.Maps;
using Irb.Core.Domain.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Commands.AddWorkArea;

public sealed record AddWorkAreaCommand(
    Guid MapId,
    string Name,
    IReadOnlyList<PointDto> Polygon,
    string Source,
    bool CleanByDefault) : ICommand<MapDetailResponse>;

public sealed class AddWorkAreaValidator : AbstractValidator<AddWorkAreaCommand>
{
    public AddWorkAreaValidator()
    {
        RuleFor(x => x.MapId).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(WorkArea.NameMaxLength);
        RuleFor(x => x.Polygon).NotNull();
    }
}

public sealed class AddWorkAreaHandler(
    IMapRepository repository,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<AddWorkAreaCommand, MapDetailResponse>
{
    public async ValueTask<MapDetailResponse> Handle(AddWorkAreaCommand command, CancellationToken cancellationToken)
    {
        var map = await repository.GetByIdAsync(command.MapId, cancellationToken)
            ?? throw new KeyNotFoundException($"Map '{command.MapId}' was not found.");

        map.AddWorkArea(
            command.Name,
            command.Polygon.ToDomain(),
            MapMappings.ParseSource(command.Source),
            command.CleanByDefault,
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
