using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Common.Exceptions;
using Irb.Core.Application.Common.Paging;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Robots.Commands.DeleteRobot;
using Irb.Core.Application.UseCases.Robots.Commands.RegisterRobot;
using Irb.Core.Application.UseCases.Robots.Commands.RotateRobotApiKey;
using Irb.Core.Application.UseCases.Robots.Commands.SetActiveMap;
using Irb.Core.Application.UseCases.Robots.Commands.UpdateRobot;
using Irb.Core.Application.UseCases.Robots.Notifications;
using Irb.Core.Application.UseCases.Robots.Queries.GetRobotById;
using Irb.Core.Application.UseCases.Robots.Queries.GetRobots;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Robots;
using Irb.Core.UnitTests.TestHelpers;
using Mediator;
using Moq;
using Shouldly;

namespace Irb.Core.UnitTests.UseCases.Robots;

[TestClass]
public sealed class RobotUseCaseTests
{
    private readonly Mock<IRobotRepository> _repo = new();
    private readonly Mock<IRobotApiKeyGenerator> _keys = new();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<IPublisher> _publisher = new();
    private readonly FixedTimeProvider _time = new(RobotTestData.FixedNow);

    [TestInitialize]
    public void SetUp()
    {
        _user.Setup(x => x.UserName).Returns("tester");
        _keys.Setup(x => x.Generate()).Returns(("irb_plainkey", RobotTestData.ValidHash));
    }

    [TestMethod]
    public async Task RegisterRobotHandler_ValidCommand_SavesAndPublishesNotification()
    {
        // Arrange
        Robot? added = null;
        _repo.Setup(x => x.AddAsync(It.IsAny<Robot>(), It.IsAny<CancellationToken>()))
            .Callback<Robot, CancellationToken>((r, _) => added = r)
            .Returns(Task.CompletedTask);
        _repo.Setup(x => x.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(() => added);

        var handler = new RegisterRobotHandler(_repo.Object, _keys.Object, _user.Object, _time, _publisher.Object);

        // Act
        var response = await handler.Handle(
            new RegisterRobotCommand("Roomba 965", "irobot.local", 250, 150),
            CancellationToken.None);

        // Assert
        response.ApiKey.ShouldBe("irb_plainkey");
        response.Robot.Name.ShouldBe("Roomba 965");
        _repo.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _publisher.Verify(
            x => x.Publish(
                It.Is<RobotChangedNotification>(n => n.RobotId == response.Robot.Id && n.Kind == RobotChangeKind.Registered),
                It.IsAny<CancellationToken>()),
            Times.Once);
    }

    [TestMethod]
    public async Task RegisterRobotValidator_BlankName_Fails()
    {
        var validator = new RegisterRobotValidator();
        var result = await validator.ValidateAsync(new RegisterRobotCommand("", null, null, null));

        result.IsValid.ShouldBeFalse();
        result.Errors.ShouldContain(e => e.PropertyName == nameof(RegisterRobotCommand.Name));
    }

    [TestMethod]
    public async Task UpdateRobotHandler_StaleRowVersion_ThrowsConcurrencyException()
    {
        // Arrange
        var existing = RobotTestData.CreateRobot();
        _repo.Setup(x => x.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>()))
            .ReturnsAsync(existing);
        var handler = new UpdateRobotHandler(_repo.Object, _user.Object, _time, _publisher.Object);
        var stale = Convert.ToBase64String([0, 0, 0, 0, 0, 0, 0, 99]);

        // Act & Assert
        await Should.ThrowAsync<ConcurrencyException>(() =>
            handler.Handle(
                new UpdateRobotCommand(existing.Id, "New Name", null, 250, 150, stale),
                CancellationToken.None).AsTask());

        _repo.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [TestMethod]
    public async Task UpdateRobotValidator_InvalidBase64RowVersion_Fails()
    {
        var validator = new UpdateRobotValidator();
        var result = await validator.ValidateAsync(
            new UpdateRobotCommand(Guid.CreateVersion7(), "Roomba", null, 250, 150, "not-base64!!!"));

        result.IsValid.ShouldBeFalse();
        result.Errors.ShouldContain(e => e.PropertyName == nameof(UpdateRobotCommand.RowVersion));
    }

    [TestMethod]
    public async Task RotateRobotApiKeyHandler_ExistingRobot_RotatesAndReturnsNewKey()
    {
        // Arrange
        var existing = RobotTestData.CreateRobot();
        _repo.Setup(x => x.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>()))
            .ReturnsAsync(existing);
        _keys.Setup(x => x.Generate()).Returns(("irb_rotated", RobotTestData.SecondHash));
        var handler = new RotateRobotApiKeyHandler(_repo.Object, _keys.Object, _user.Object, _time, _publisher.Object);

        // Act
        var response = await handler.Handle(new RotateRobotApiKeyCommand(existing.Id), CancellationToken.None);

        // Assert
        response.ApiKey.ShouldBe("irb_rotated");
        existing.ApiKeyHash.ShouldBe(RobotTestData.SecondHash);
        _repo.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _publisher.Verify(
            x => x.Publish(
                It.Is<RobotChangedNotification>(n => n.RobotId == existing.Id && n.Kind == RobotChangeKind.ApiKeyRotated),
                It.IsAny<CancellationToken>()),
            Times.Once);
    }

    [TestMethod]
    public async Task SetActiveMapHandler_ValidCommand_UpdatesMapAndPublishes()
    {
        // Arrange
        var existing = RobotTestData.CreateRobot();
        var map = Irb.Core.Domain.Maps.Map.Create(existing.Id, "Home", RobotTestData.FixedNow, "tester");
        var mapRepo = new Mock<IMapRepository>();
        mapRepo.Setup(x => x.GetByIdAsync(map.Id, It.IsAny<CancellationToken>()))
            .ReturnsAsync(map);
        _repo.Setup(x => x.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>()))
            .ReturnsAsync(existing);
        var handler = new SetActiveMapHandler(_repo.Object, mapRepo.Object, _user.Object, _time, _publisher.Object);

        // Act
        var response = await handler.Handle(
            new SetActiveMapCommand(existing.Id, map.Id, RobotTestData.DefaultRowVersionBase64),
            CancellationToken.None);

        // Assert
        response.ActiveMapId.ShouldBe(map.Id);
        _repo.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [TestMethod]
    public async Task DeleteRobotHandler_MissingRobot_ThrowsKeyNotFoundException()
    {
        _repo.Setup(x => x.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Robot?)null);
        var handler = new DeleteRobotHandler(_repo.Object, _publisher.Object);

        await Should.ThrowAsync<KeyNotFoundException>(() =>
            handler.Handle(new DeleteRobotCommand(Guid.CreateVersion7()), CancellationToken.None).AsTask());

        _repo.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [TestMethod]
    public async Task GetRobotsHandler_ReturnsPagedResponses()
    {
        var robot = RobotTestData.CreateRobot();
        _repo.Setup(x => x.GetGridAsync(It.IsAny<RobotGridRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new GridPage<Robot>([robot], 1));
        var handler = new GetRobotsHandler(_repo.Object);

        var result = await handler.Handle(new GetRobotsQuery(new RobotGridRequest()), CancellationToken.None);

        result.TotalCount.ShouldBe(1);
        result.Items.Count.ShouldBe(1);
        result.Items[0].Name.ShouldBe("Roomba 965");
    }

    [TestMethod]
    public async Task GetRobotByIdHandler_MissingRobot_ThrowsKeyNotFoundException()
    {
        _repo.Setup(x => x.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Robot?)null);
        var handler = new GetRobotByIdHandler(_repo.Object);

        await Should.ThrowAsync<KeyNotFoundException>(() =>
            handler.Handle(new GetRobotByIdQuery(Guid.CreateVersion7()), CancellationToken.None).AsTask());
    }
}
