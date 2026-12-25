using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.UseCases.Remote.Commands.SetTagScan;
using Moq;
using Shouldly;

namespace Irb.Core.UnitTests.UseCases.Remote;

[TestClass]
public sealed class SetTagScanTests
{
    [TestMethod]
    [DataRow(true)]
    [DataRow(false)]
    public async Task Handle_OnOrOff_SendsItToTheRobot(bool on)
    {
        var gateway = new Mock<IRobotGateway>();
        var robotId = Guid.NewGuid();

        await new SetTagScanHandler(gateway.Object)
            .Handle(new SetTagScanCommand(robotId, on), CancellationToken.None);

        gateway.Verify(x => x.SendTagScanAsync(robotId, on, It.IsAny<CancellationToken>()), Times.Once);
    }

    [TestMethod]
    public void Validate_RobotId_IsRequired()
    {
        var validator = new SetTagScanValidator();

        validator.Validate(new SetTagScanCommand(Guid.NewGuid(), true)).IsValid.ShouldBeTrue();
        validator.Validate(new SetTagScanCommand(Guid.Empty, true)).IsValid.ShouldBeFalse();
    }
}
