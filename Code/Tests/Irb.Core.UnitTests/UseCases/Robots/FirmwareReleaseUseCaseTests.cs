using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Application.UseCases.Robots.Commands.InstallFirmwareRelease;
using Irb.Core.Application.UseCases.Robots.Queries.GetRobotFirmwareRelease;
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
    // This robot runs 0.1.0.
    private readonly Robot _robot = RobotTestData.CreateRobot();

    [TestInitialize]
    public void SetUp() =>
        _robots.Setup(x => x.GetByIdAsync(_robot.Id, It.IsAny<CancellationToken>())).ReturnsAsync(_robot);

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
        var release = FirmwareTestData.CreateRelease("0.2.0");
        _releases.Setup(x => x.GetAsync(It.IsAny<CancellationToken>())).ReturnsAsync(release);
        _client.Setup(x => x.GetFirmwareAsync(_robot, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new RobotFirmwareResponse("abc", "app0", true));

        // Act
        await CreateInstallHandler().Handle(new InstallFirmwareReleaseCommand(_robot.Id), request.Token);

        // Assert
        _client.Verify(
            x => x.InstallAsync(_robot, release.Image, release.Sign("abc"), CancellationToken.None),
            Times.Once);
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
        new(_robots.Object, _releases.Object, _client.Object);
}
