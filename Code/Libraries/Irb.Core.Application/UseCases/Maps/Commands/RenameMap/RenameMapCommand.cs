using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Common.Exceptions;
using Irb.Core.Application.Common.Validation;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Contracts.Maps;
using Irb.Core.Domain.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Commands.RenameMap;

public sealed record RenameMapCommand(Guid Id, string Name, string RowVersion) : ICommand<MapDetailResponse>;

public sealed class RenameMapValidator : AbstractValidator<RenameMapCommand>
{
    public RenameMapValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(Map.NameMaxLength);
        RuleFor(x => x.RowVersion)
            .NotEmpty()
            .Must(RowVersionRules.IsValidBase64)
            .WithMessage("RowVersion must be a valid base64 string.");
    }
}

public sealed class RenameMapHandler(
    IMapRepository repository,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<RenameMapCommand, MapDetailResponse>
{
    public async ValueTask<MapDetailResponse> Handle(RenameMapCommand command, CancellationToken cancellationToken)
    {
        var map = await repository.GetByIdAsync(command.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Map '{command.Id}' was not found.");

        var expected = Convert.FromBase64String(command.RowVersion);
        if (!map.RowVersion.SequenceEqual(expected))
        {
            throw new ConcurrencyException("Map was modified by someone else. Reload and try again.");
        }

        map.Rename(command.Name, timeProvider.GetUtcNow(), currentUser.UserName);
        await repository.UpdateAsync(map, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(
            new MapChangedNotification(map.Id, map.RobotId, map.Version, MapChangeKind.Updated),
            cancellationToken);

        var updated = await repository.GetByIdAsync(map.Id, cancellationToken) ?? map;
        return updated.ToDetail();
    }
}
