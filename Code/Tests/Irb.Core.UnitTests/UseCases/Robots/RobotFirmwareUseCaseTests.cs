using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Robots.Commands.InstallRobotFirmware;
using Irb.Core.Application.UseCases.Robots.Queries.GetRobotFirmware;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Common;
using Irb.Core.Domain.Robots;
using Irb.Core.UnitTests.TestHelpers;
using Moq;
using Shouldly;

namespace Irb.Core.UnitTests.UseCases.Robots;

[TestClass]
public sealed class RobotFirmwareUseCaseTests
{
    private const string Signature = RobotTestData.SecondHash;

    private readonly Mock<IRobotRepository> _robots = new();
    private readonly Mock<IRobotFirmwareClient> _client = new();
    private readonly Robot _robot = RobotTestData.CreateRobot();

    [TestInitialize]
    public void SetUp() =>
        _robots.Setup(x => x.GetByIdAsync(_robot.Id, It.IsAny<CancellationToken>())).ReturnsAsync(_robot);

    private void SetUpAnswer(bool accepted) => _client
        .Setup(x => x.InstallAsync(
            _robot, It.IsAny<FirmwareImage>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
        .ReturnsAsync(accepted);

    [TestMethod]
    public async Task GetRobotFirmwareHandler_KnownRobot_ReturnsAnswerOfTheRobot()
    {
        // Arrange
        var firmware = new RobotFirmwareResponse("abc", "app0", true);
        _client.Setup(x => x.GetFirmwareAsync(_robot, It.IsAny<CancellationToken>())).ReturnsAsync(firmware);
        var handler = new GetRobotFirmwareHandler(_robots.Object, _client.Object);

        // Act
        var result = await handler.Handle(new GetRobotFirmwareQuery(_robot.Id), CancellationToken.None);

        // Assert
        result.ShouldBe(firmware);
    }

    [TestMethod]
    public async Task GetRobotFirmwareHandler_UnknownRobot_ThrowsKeyNotFound()
    {
        var handler = new GetRobotFirmwareHandler(_robots.Object, _client.Object);

        await Should.ThrowAsync<KeyNotFoundException>(() =>
            handler.Handle(new GetRobotFirmwareQuery(Guid.CreateVersion7()), CancellationToken.None).AsTask());
    }

    [TestMethod]
    public async Task InstallRobotFirmwareHandler_ValidImage_SendsItWithTheSignature()
    {
        // Arrange
        var bytes = FirmwareTestData.CreateImage();
        var hash = FirmwareTestData.Hash(bytes);
        SetUpAnswer(accepted: true);
        var handler = new InstallRobotFirmwareHandler(_robots.Object, _client.Object);

        // Act
        await handler.Handle(new InstallRobotFirmwareCommand(_robot.Id, bytes, hash, Signature), CancellationToken.None);

        // Assert
        _client.Verify(
            x => x.InstallAsync(
                _robot,
                It.Is<FirmwareImage>(image => image.Sha256 == hash),
                Signature,
                It.IsAny<CancellationToken>()),
            Times.Once);
    }

    [TestMethod]
    public async Task InstallRobotFirmwareHandler_RobotBusy_ThrowsWithTheReason()
    {
        var bytes = FirmwareTestData.CreateImage();
        SetUpAnswer(accepted: false);
        var handler = new InstallRobotFirmwareHandler(_robots.Object, _client.Object);

        var exception = await Should.ThrowAsync<DomainException>(() => handler
            .Handle(
                new InstallRobotFirmwareCommand(_robot.Id, bytes, FirmwareTestData.Hash(bytes), Signature),
                CancellationToken.None)
            .AsTask());

        exception.Message.ShouldContain("moving or busy");
    }

    [TestMethod]
    public async Task InstallRobotFirmwareHandler_OtherFile_SendsNothing()
    {
        var bytes = new byte[64];
        var handler = new InstallRobotFirmwareHandler(_robots.Object, _client.Object);

        await Should.ThrowAsync<DomainException>(() => handler
            .Handle(
                new InstallRobotFirmwareCommand(_robot.Id, bytes, FirmwareTestData.Hash(bytes), Signature),
                CancellationToken.None)
            .AsTask());

        _client.VerifyNoOtherCalls();
    }

    [TestMethod]
    public async Task InstallRobotFirmwareHandler_UnknownRobot_ThrowsKeyNotFound()
    {
        var bytes = FirmwareTestData.CreateImage();
        var handler = new InstallRobotFirmwareHandler(_robots.Object, _client.Object);

        await Should.ThrowAsync<KeyNotFoundException>(() => handler
            .Handle(
                new InstallRobotFirmwareCommand(Guid.CreateVersion7(), bytes, FirmwareTestData.Hash(bytes), Signature),
                CancellationToken.None)
            .AsTask());
    }

    [TestMethod]
    public void GetRobotFirmwareValidator_EmptyId_IsInvalid() =>
        new GetRobotFirmwareValidator().Validate(new GetRobotFirmwareQuery(Guid.Empty)).IsValid.ShouldBeFalse();

    [TestMethod]
    [DataRow(RobotTestData.ValidHash, RobotTestData.SecondHash, 1, true)]
    [DataRow(RobotTestData.ValidHash, RobotTestData.SecondHash, 0, false)]
    [DataRow("abc", RobotTestData.SecondHash, 1, false)]
    [DataRow(RobotTestData.ValidHash, "", 1, false)]
    public void InstallRobotFirmwareValidator_ChecksShape(string sha256, string signature, int size, bool valid)
    {
        var command = new InstallRobotFirmwareCommand(Guid.CreateVersion7(), new byte[size], sha256, signature);

        new InstallRobotFirmwareValidator().Validate(command).IsValid.ShouldBe(valid);
    }
}
