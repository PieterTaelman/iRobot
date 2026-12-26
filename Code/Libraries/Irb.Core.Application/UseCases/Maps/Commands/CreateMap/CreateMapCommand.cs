using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Notifications;
using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Contracts.Maps;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Commands.CreateMap;

public sealed record CreateMapCommand(Guid RobotId, string Name) : ICommand<MapDetailResponse>;

public sealed class CreateMapValidator : AbstractValidator<CreateMapCommand>
{
    public CreateMapValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(Map.NameMaxLength);
    }
}

public sealed class CreateMapHandler(
    IMapRepository mapRepository,
    IRobotRepository robotRepository,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IPublisher publisher)
    : ICommandHandler<CreateMapCommand, MapDetailResponse>
{
    public async ValueTask<MapDetailResponse> Handle(CreateMapCommand command, CancellationToken cancellationToken)
    {
        var robot = await robotRepository.GetByIdAsync(command.RobotId, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{command.RobotId}' was not found.");

        var map = Map.Create(command.RobotId, command.Name, timeProvider.GetUtcNow(), currentUser.UserName);
        await mapRepository.AddAsync(map, cancellationToken);

        // Without this the robot could not clean, because the app has no screen to choose the map to clean with.
        var becomesActive = robot.ActiveMapId is null;
        if (becomesActive)
        {
            robot.SetActiveMap(map.Id, timeProvider.GetUtcNow(), currentUser.UserName);
            await robotRepository.UpdateAsync(robot, cancellationToken);
        }

        await mapRepository.SaveChangesAsync(cancellationToken);

        await publisher.Publish(
            new MapChangedNotification(map.Id, map.RobotId, map.Version, MapChangeKind.Created),
            cancellationToken);

        if (becomesActive)
        {
            await publisher.Publish(
                new RobotChangedNotification(robot.Id, RobotChangeKind.ActiveMapChanged),
                cancellationToken);
        }

        var created = await mapRepository.GetByIdAsync(map.Id, cancellationToken) ?? map;
        return created.ToDetail();
    }
}
