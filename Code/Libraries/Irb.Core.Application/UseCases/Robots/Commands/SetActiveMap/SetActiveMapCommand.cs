using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Common.Exceptions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Common;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Commands.SetActiveMap;

public sealed record SetActiveMapCommand(Guid Id, Guid? ActiveMapId, string RowVersion) : ICommand<RobotResponse>;

public sealed class SetActiveMapValidator : AbstractValidator<SetActiveMapCommand>
{
    public SetActiveMapValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.RowVersion)
            .NotEmpty()
            .Must(IsValidBase64)
            .WithMessage("RowVersion must be a valid base64 string.");
    }

    private static bool IsValidBase64(string? value) =>
        !string.IsNullOrWhiteSpace(value) && Convert.TryFromBase64String(value, new byte[64], out _);
}

public sealed class SetActiveMapHandler(
    IRobotRepository repository,
    IMapRepository mapRepository,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<SetActiveMapCommand, RobotResponse>
{
    public async ValueTask<RobotResponse> Handle(SetActiveMapCommand command, CancellationToken cancellationToken)
    {
        var robot = await repository.GetByIdAsync(command.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{command.Id}' was not found.");

        var expectedRowVersion = Convert.FromBase64String(command.RowVersion);
        if (!robot.RowVersion.SequenceEqual(expectedRowVersion))
        {
            throw new ConcurrencyException("Robot was modified by someone else. Reload and try again.");
        }

        Irb.Core.Domain.Maps.Map? targetMap = null;
        if (command.ActiveMapId is not null)
        {
            targetMap = await mapRepository.GetByIdAsync(command.ActiveMapId.Value, cancellationToken)
                ?? throw new KeyNotFoundException($"Map '{command.ActiveMapId}' was not found.");

            if (targetMap.RobotId != robot.Id)
            {
                throw new DomainException("The selected map belongs to a different robot.");
            }
        }

        robot.SetActiveMap(command.ActiveMapId, timeProvider.GetUtcNow(), currentUser.UserName);

        await repository.UpdateAsync(robot, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(
            new RobotChangedNotification(robot.Id, RobotChangeKind.ActiveMapChanged),
            cancellationToken);

        if (targetMap is not null)
        {
            await publisher.Publish(
                new MapChangedNotification(targetMap.Id, robot.Id, targetMap.Version, MapChangeKind.Activated),
                cancellationToken);
        }

        var updated = await repository.GetByIdAsync(robot.Id, cancellationToken) ?? robot;
        return updated.ToResponse();
    }
}
