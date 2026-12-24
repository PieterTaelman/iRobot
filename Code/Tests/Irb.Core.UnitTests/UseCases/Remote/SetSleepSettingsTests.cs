using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.UseCases.Remote.Commands.SetSleepSettings;
using Moq;
using Shouldly;

namespace Irb.Core.UnitTests.UseCases.Remote;

[TestClass]
public sealed class SetSleepSettingsTests
{
    [TestMethod]
    public async Task Handle_ValidSettings_SendsThemToTheRobot()
    {
        var gateway = new Mock<IRobotGateway>();
        var robotId = Guid.NewGuid();

        await new SetSleepSettingsHandler(gateway.Object)
            .Handle(new SetSleepSettingsCommand(robotId, 60, 40), CancellationToken.None);

        gateway.Verify(x => x.SendSleepSettingsAsync(robotId, 60, 40, It.IsAny<CancellationToken>()), Times.Once);
    }

    [TestMethod]
    [DataRow(0, 10, true)]
    [DataRow(480, 90, true)]
    [DataRow(-1, 25, false)]
    [DataRow(481, 25, false)]
    [DataRow(30, 9, false)]
    [DataRow(30, 91, false)]
    public void Validate_Settings_ChecksTheLimits(int minutes, int battery, bool valid)
    {
        var result = new SetSleepSettingsValidator()
            .Validate(new SetSleepSettingsCommand(Guid.NewGuid(), minutes, battery));

        result.IsValid.ShouldBe(valid);
    }
}
