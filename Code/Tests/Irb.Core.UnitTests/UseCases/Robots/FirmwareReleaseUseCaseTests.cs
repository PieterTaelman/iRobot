using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Robots.Commands.InstallFirmwareRelease;
using Irb.Core.Application.UseCases.Robots.Queries.GetRobotFirmwareRelease;
using Irb.Core.Contracts.Remote;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Common;
using Irb.Core.Domain.Robots;
using Irb.Core.UnitTests.TestHelpers;
using Moq;
using Shouldly;

namespace Irb.Core.UnitTests.UseCases.Robots;

[TestClass]
public sealed class FirmwareReleaseUseCaseTests
{
    private readonly Mock<IRobotRepository> _robots = new();
    private readonly Mock<IFirmwareReleaseSource> _releases = new();
    private readonly Mock<IRobotFirmwareClient> _client = new();
    private readonly Mock<IRobotStateCache> _state = new();
    private readonly Mock<IRobotGateway> _gateway = new();
    // This robot runs 0.1.0.
    private readonly Robot _robot = RobotTestData.CreateRobot();

    [TestInitialize]
    public void SetUp()
    {
        _robots.Setup(x => x.GetByIdAsync(_robot.Id, It.IsAny<CancellationToken>())).ReturnsAsync(_robot);
        SetTelemetry();
    }

    [TestMethod]
    [DataRow("0.2.0", true)]
    [DataRow("0.1.0", false)]
    [DataRow(null, false)]
    public async Task GetReleaseHandler_ComparesWithTheRobot(string? version, bool updateAvailable)
    {
        // Arrange
        _releases.Setup(x => x.GetVersionAsync(It.IsAny<CancellationToken>())).ReturnsAsync(version);
        var handler = new GetRobotFirmwareReleaseHandler(_robots.Object, _releases.Object);

        // Act
        var result = await handler.Handle(new GetRobotFirmwareReleaseQuery(_robot.Id), CancellationToken.None);

        // Assert
        result.ShouldBe(new RobotFirmwareReleaseResponse(version, "0.1.0", updateAvailable));
    }

    [TestMethod]
    public async Task GetReleaseHandler_UnknownRobot_ThrowsKeyNotFound()
    {
        var handler = new GetRobotFirmwareReleaseHandler(_robots.Object, _releases.Object);

        await Should.ThrowAsync<KeyNotFoundException>(() =>
            handler.Handle(new GetRobotFirmwareReleaseQuery(Guid.CreateVersion7()), CancellationToken.None).AsTask());
    }

    [TestMethod]
    public async Task InstallReleaseHandler_NewerVersion_SendsItSignedEvenWhenThePhoneLeaves()
    {
        // Arrange
        using var request = new CancellationTokenSource();
        var release = SetUpNewerRelease(refusals: 0);

        // Act
        await CreateInstallHandler().Handle(new InstallFirmwareReleaseCommand(_robot.Id), request.Token);

        // Assert
        _client.Verify(
            x => x.InstallAsync(_robot, release.Image, release.Sign("abc"), CancellationToken.None),
            Times.Once);
        _gateway.VerifyNoOtherCalls();
    }

    [TestMethod]
    public async Task InstallReleaseHandler_ForgottenRecording_ClosesItAndInstalls()
    {
        SetUpNewerRelease(refusals: 0);
        SetTelemetry(recording: new RobotLiveRecordingDto("boundary", 12, false));

        await CreateInstallHandler().Handle(new InstallFirmwareReleaseCommand(_robot.Id), CancellationToken.None);

        _gateway.Verify(
            x => x.SendMappingCommandAsync(_robot.Id, "rec.cancel", null, null, CancellationToken.None), Times.Once);
        VerifyUploads(1);
    }

    [TestMethod]
    public async Task InstallReleaseHandler_RecordingWhileDriving_KeepsTheRecording()
    {
        SetUpNewerRelease(refusals: InstallFirmwareReleaseHandler.MaxAttempts);
        SetTelemetry(recording: new RobotLiveRecordingDto("boundary", 12, false), wheels: 100);

        await Should.ThrowAsync<DomainException>(() => CreateInstallHandler()
            .Handle(new InstallFirmwareReleaseCommand(_robot.Id), CancellationToken.None).AsTask());

        _gateway.VerifyNoOtherCalls();
    }

    [TestMethod]
    public async Task InstallReleaseHandler_RobotBusyAtFirst_TriesAgain()
    {
        SetUpNewerRelease(refusals: 2);

        await CreateInstallHandler().Handle(new InstallFirmwareReleaseCommand(_robot.Id), CancellationToken.None);

        VerifyUploads(3);
    }

    [TestMethod]
    public async Task InstallReleaseHandler_RobotKeepsMoving_GivesUpWithTheReason()
    {
        SetUpNewerRelease(refusals: InstallFirmwareReleaseHandler.MaxAttempts);

        var exception = await Should.ThrowAsync<DomainException>(() => CreateInstallHandler()
            .Handle(new InstallFirmwareReleaseCommand(_robot.Id), CancellationToken.None).AsTask());

        exception.Message.ShouldContain("still moving");
        VerifyUploads(InstallFirmwareReleaseHandler.MaxAttempts);
    }

    [TestMethod]
    public async Task InstallReleaseHandler_RobotCleans_DoesNotDisturbIt()
    {
        SetUpNewerRelease(refusals: 0);
        SetTelemetry(run: new RobotLiveRunDto(Guid.CreateVersion7(), "running", 1, 10, 0, 0, 0));

        var exception = await Should.ThrowAsync<DomainException>(() => CreateInstallHandler()
            .Handle(new InstallFirmwareReleaseCommand(_robot.Id), CancellationToken.None).AsTask());

        exception.Message.ShouldContain("cleaning");
        VerifyUploads(0);
        _gateway.VerifyNoOtherCalls();
    }

    [TestMethod]
    [DataRow("0.1.0")]
    [DataRow("0.0.9")]
    public async Task InstallReleaseHandler_NotNewer_SendsNothing(string version)
    {
        _releases.Setup(x => x.GetAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(FirmwareTestData.CreateRelease(version));

        await Should.ThrowAsync<DomainException>(() => CreateInstallHandler()
            .Handle(new InstallFirmwareReleaseCommand(_robot.Id), CancellationToken.None).AsTask());

        _client.VerifyNoOtherCalls();
    }

    [TestMethod]
    public async Task InstallReleaseHandler_NoRelease_Throws() =>
        await Should.ThrowAsync<DomainException>(() => CreateInstallHandler()
            .Handle(new InstallFirmwareReleaseCommand(_robot.Id), CancellationToken.None).AsTask());

    [TestMethod]
    public async Task InstallReleaseHandler_UnknownRobot_ThrowsKeyNotFound() =>
        await Should.ThrowAsync<KeyNotFoundException>(() => CreateInstallHandler()
            .Handle(new InstallFirmwareReleaseCommand(Guid.CreateVersion7()), CancellationToken.None).AsTask());

    [TestMethod]
    public void Validators_EmptyId_AreInvalid()
    {
        new GetRobotFirmwareReleaseValidator().Validate(new GetRobotFirmwareReleaseQuery(Guid.Empty))
            .IsValid.ShouldBeFalse();
        new InstallFirmwareReleaseValidator().Validate(new InstallFirmwareReleaseCommand(Guid.Empty))
            .IsValid.ShouldBeFalse();
    }

    private InstallFirmwareReleaseHandler CreateInstallHandler() =>
        new(
            _robots.Object,
            _releases.Object,
            _client.Object,
            _state.Object,
            _gateway.Object,
            new InstantTimeProvider());

    /// <summary>The M5Stack says "busy" this many times before it takes the update.</summary>
    private FirmwareRelease SetUpNewerRelease(int refusals)
    {
        var release = FirmwareTestData.CreateRelease("0.2.0");
        _releases.Setup(x => x.GetAsync(It.IsAny<CancellationToken>())).ReturnsAsync(release);
        _client.Setup(x => x.GetFirmwareAsync(_robot, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new RobotFirmwareResponse("abc", "app0", true));
        _client.Setup(x => x.InstallAsync(
                _robot, It.IsAny<FirmwareImage>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(() => refusals-- <= 0);
        return release;
    }

    private void SetTelemetry(RobotLiveRunDto? run = null, RobotLiveRecordingDto? recording = null, int wheels = 0)
    {
        var telemetry = new RobotTelemetryDto(
            0, 0, 0, wheels, wheels, 90, "passive", 0, 0, 0, run, recording, RobotTestData.FixedNow);
        _state.Setup(x => x.GetStatus(_robot.Id)).Returns(
            new RobotStatusResponse(_robot.Id, true, "0.1.0", null, null, null, telemetry));
    }

    private void VerifyUploads(int count) => _client.Verify(
        x => x.InstallAsync(_robot, It.IsAny<FirmwareImage>(), It.IsAny<string>(), It.IsAny<CancellationToken>()),
        Times.Exactly(count));
}
