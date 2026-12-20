using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Maps.Commands.DeleteMap;
using Irb.Core.Application.UseCases.Remote.Commands.SendDrive;
using Irb.Core.Application.UseCases.Runs.Commands.StartCleaningRun;
using Irb.Core.Application.UseCases.Schedules.Commands.CreateSchedule;
using Irb.Core.Domain.Common;
using Irb.Core.Domain.Maps;
using Irb.Core.Domain.Robots;
using Irb.Core.Domain.Runs;
using Irb.Core.UnitTests.TestHelpers;
using Mediator;
using Moq;
using Shouldly;

namespace Irb.Core.UnitTests.UseCases;

[TestClass]
public sealed class Phase3To7UseCaseTests
{
    private readonly Mock<IRobotRepository> _robots = new();
    private readonly Mock<IMapRepository> _maps = new();
    private readonly Mock<ICleaningRunRepository> _runs = new();
    private readonly Mock<IRobotGateway> _gateway = new();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<IPublisher> _publisher = new();
    private readonly FixedTimeProvider _time = new(RobotTestData.FixedNow);

    [TestInitialize]
    public void SetUp()
    {
        _user.Setup(x => x.UserName).Returns("tester");
    }

    [TestMethod]
    public async Task DeleteMapHandler_ActiveMap_ThrowsDomainException()
    {
        var robot = RobotTestData.CreateRobot();
        var map = Map.Create(robot.Id, "Ground", RobotTestData.FixedNow, "tester");
        robot.SetActiveMap(map.Id, RobotTestData.FixedNow, "tester");

        _maps.Setup(x => x.GetByIdAsync(map.Id, It.IsAny<CancellationToken>())).ReturnsAsync(map);
        _robots.Setup(x => x.GetByIdAsync(robot.Id, It.IsAny<CancellationToken>())).ReturnsAsync(robot);

        var handler = new DeleteMapHandler(_maps.Object, _robots.Object, _publisher.Object);

        await Should.ThrowAsync<DomainException>(() =>
            handler.Handle(new DeleteMapCommand(map.Id), CancellationToken.None).AsTask());
    }

    [TestMethod]
    public async Task SendDriveHandler_ClampsToRobotMaxDriveSpeed()
    {
        var robot = Robot.Register("Bot", RobotTestData.ValidHash, null, 200, 120, RobotTestData.FixedNow, "tester");
        _robots.Setup(x => x.GetByIdAsync(robot.Id, It.IsAny<CancellationToken>())).ReturnsAsync(robot);

        var handler = new SendDriveHandler(_robots.Object, _gateway.Object);
        await handler.Handle(new SendDriveCommand(robot.Id, 280, -290, 7), CancellationToken.None);

        _gateway.Verify(x => x.SendDriveAsync(robot.Id, 200, -200, 7, It.IsAny<CancellationToken>()), Times.Once);
    }

    [TestMethod]
    public async Task StartCleaningRunHandler_OfflineRobot_ThrowsDomainException()
    {
        var robot = RobotTestData.CreateRobot();
        var map = Map.Create(robot.Id, "Ground", RobotTestData.FixedNow, "tester");
        var area = map.AddWorkArea(
            "Kitchen",
            [new(0, 0), new(2000, 0), new(2000, 2000), new(0, 2000)],
            GeometrySource.Driven,
            true,
            RobotTestData.FixedNow,
            "tester");
        robot.SetActiveMap(map.Id, RobotTestData.FixedNow, "tester");

        _robots.Setup(x => x.GetByIdAsync(robot.Id, It.IsAny<CancellationToken>())).ReturnsAsync(robot);
        _maps.Setup(x => x.GetByIdAsync(map.Id, It.IsAny<CancellationToken>())).ReturnsAsync(map);
        _gateway.Setup(x => x.IsConnected(robot.Id)).Returns(false);

        var handler = new StartCleaningRunHandler(
            _robots.Object, _maps.Object, _runs.Object, _gateway.Object, _user.Object, _time, _publisher.Object);

        await Should.ThrowAsync<DomainException>(() =>
            handler.Handle(new StartCleaningRunCommand(robot.Id, [area.Id], true), CancellationToken.None).AsTask());

        _runs.Verify(x => x.AddAsync(It.IsAny<CleaningRun>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [TestMethod]
    public async Task CreateScheduleValidator_InvalidTimeFormat_Fails()
    {
        var validator = new CreateScheduleValidator();
        var result = await validator.ValidateAsync(
            new CreateScheduleCommand(Guid.CreateVersion7(), "Morning", 2, "25:99", [Guid.CreateVersion7()], true, true));

        result.IsValid.ShouldBeFalse();
        result.Errors.ShouldContain(e => e.PropertyName == nameof(CreateScheduleCommand.TimeOfDay));
    }
}
