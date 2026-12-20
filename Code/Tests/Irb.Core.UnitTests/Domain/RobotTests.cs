using Irb.Core.Domain.Common;
using Irb.Core.Domain.Robots;
using Irb.Core.UnitTests.TestHelpers;
using Shouldly;

namespace Irb.Core.UnitTests.Domain;

[TestClass]
public sealed class RobotTests
{
    [TestMethod]
    public void Register_ValidInput_NormalizesFieldsAndAppliesDefaults()
    {
        // Act
        var robot = Robot.Register(
            "  Roomba 965  ",
            RobotTestData.ValidHash,
            "   ",
            maxDriveSpeedMmPerSec: null,
            maxRecordSpeedMmPerSec: null,
            RobotTestData.FixedNow,
            "pieter");

        // Assert
        robot.Id.ShouldNotBe(Guid.Empty);
        robot.Name.ShouldBe("Roomba 965");
        robot.DirectHost.ShouldBeNull();
        robot.MaxDriveSpeedMmPerSec.ShouldBe(Robot.DefaultMaxDriveSpeed);
        robot.MaxRecordSpeedMmPerSec.ShouldBe(Robot.DefaultMaxRecordSpeed);
        robot.CreatedAt.ShouldBe(RobotTestData.FixedNow);
        robot.CreatedBy.ShouldBe("pieter");
    }

    [TestMethod]
    public void Register_BlankName_ThrowsDomainException()
    {
        Should.Throw<DomainException>(() => Robot.Register(
            "   ",
            RobotTestData.ValidHash,
            null,
            null,
            null,
            RobotTestData.FixedNow,
            "pieter"));
    }

    [TestMethod]
    public void Register_RecordSpeedFasterThanDriveSpeed_ThrowsDomainException()
    {
        Should.Throw<DomainException>(() => Robot.Register(
            "Roomba",
            RobotTestData.ValidHash,
            null,
            maxDriveSpeedMmPerSec: 120,
            maxRecordSpeedMmPerSec: 150,
            RobotTestData.FixedNow,
            "pieter"));
    }

    [TestMethod]
    public void Update_ValidValues_UpdatesFieldsAndAudit()
    {
        // Arrange
        var robot = RobotTestData.CreateRobot();
        var later = RobotTestData.FixedNow.AddHours(1);

        // Act
        robot.Update("  Upstairs Roomba ", " 192.168.1.50 ", 280, 140, later, "editor");

        // Assert
        robot.Name.ShouldBe("Upstairs Roomba");
        robot.DirectHost.ShouldBe("192.168.1.50");
        robot.MaxDriveSpeedMmPerSec.ShouldBe(280);
        robot.MaxRecordSpeedMmPerSec.ShouldBe(140);
        robot.ModifiedAt.ShouldBe(later);
        robot.ModifiedBy.ShouldBe("editor");
    }

    [TestMethod]
    public void RotateApiKey_InvalidHashLength_ThrowsDomainException()
    {
        var robot = RobotTestData.CreateRobot();

        Should.Throw<DomainException>(() => robot.RotateApiKey("short", RobotTestData.FixedNow, "editor"));
    }

    [TestMethod]
    public void SetActiveMap_UpdatesActiveMapId()
    {
        var robot = RobotTestData.CreateRobot();
        var mapId = Guid.CreateVersion7();

        robot.SetActiveMap(mapId, RobotTestData.FixedNow, "editor");

        robot.ActiveMapId.ShouldBe(mapId);
    }
}
