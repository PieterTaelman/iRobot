using Irb.Core.Domain.Common;
using Irb.Core.Domain.Common.Geometry;
using Irb.Core.Domain.Maps;
using Irb.Core.UnitTests.TestHelpers;
using Shouldly;

namespace Irb.Core.UnitTests.Domain;

[TestClass]
public sealed class MapTests
{
    private static readonly GeoPoint[] RoomA = [new(0, 0), new(2000, 0), new(2000, 2000), new(0, 2000)];
    private static readonly GeoPoint[] RoomB = [new(2800, 0), new(4800, 0), new(4800, 2000), new(2800, 2000)];

    [TestMethod]
    public void AddWorkArea_ValidPolygon_IncrementsVersion()
    {
        var map = Map.Create(Guid.CreateVersion7(), "Downstairs", RobotTestData.FixedNow, "tester");

        var area = map.AddWorkArea("Kitchen", RoomA, GeometrySource.Driven, true, RobotTestData.FixedNow, "tester");

        area.Name.ShouldBe("Kitchen");
        map.Version.ShouldBe(2);
        map.WorkAreas.Count.ShouldBe(1);
    }

    [TestMethod]
    public void AddWorkArea_TooSmall_ThrowsDomainException()
    {
        var map = Map.Create(Guid.CreateVersion7(), "Downstairs", RobotTestData.FixedNow, "tester");
        GeoPoint[] tiny = [new(0, 0), new(400, 0), new(400, 400), new(0, 400)];

        Should.Throw<DomainException>(() =>
            map.AddWorkArea("Tiny", tiny, GeometrySource.Drawn, true, RobotTestData.FixedNow, "tester"));
    }

    [TestMethod]
    public void AddWorkArea_SelfCrossing_ThrowsDomainException()
    {
        var map = Map.Create(Guid.CreateVersion7(), "Downstairs", RobotTestData.FixedNow, "tester");
        GeoPoint[] bowtie = [new(0, 0), new(2000, 2000), new(2000, 0), new(0, 2000)];

        Should.Throw<DomainException>(() =>
            map.AddWorkArea("Bowtie", bowtie, GeometrySource.Drawn, true, RobotTestData.FixedNow, "tester"));
    }

    [TestMethod]
    public void AddWorkArea_OverlappingExistingArea_Succeeds()
    {
        var map = Map.Create(Guid.CreateVersion7(), "Downstairs", RobotTestData.FixedNow, "tester");
        GeoPoint[] overlapping = [new(1000, 1000), new(3000, 1000), new(3000, 3000), new(1000, 3000)];

        map.AddWorkArea("Living", RoomA, GeometrySource.Driven, true, RobotTestData.FixedNow, "tester");
        map.AddWorkArea("Dining", overlapping, GeometrySource.Driven, true, RobotTestData.FixedNow, "tester");

        map.WorkAreas.Count.ShouldBe(2);
        map.Version.ShouldBe(3);
    }

    [TestMethod]
    public void AddNoGoZone_StandaloneOrOverlapping_Succeeds()
    {
        var map = Map.Create(Guid.CreateVersion7(), "Downstairs", RobotTestData.FixedNow, "tester");
        GeoPoint[] far = [new(5000, 5000), new(5500, 5000), new(5500, 5500), new(5000, 5500)];

        var zone = map.AddNoGoZone("Stairs", far, GeometrySource.Driven, RobotTestData.FixedNow, "tester");

        zone.Name.ShouldBe("Stairs");
        map.NoGoZones.Count.ShouldBe(1);
        map.Version.ShouldBe(2);
    }

    [TestMethod]
    public void AddChannel_EndpointsWithin500mm_Succeeds()
    {
        var map = Map.Create(Guid.CreateVersion7(), "Downstairs", RobotTestData.FixedNow, "tester");
        map.AddWorkArea("A", RoomA, GeometrySource.Driven, true, RobotTestData.FixedNow, "tester");
        map.AddWorkArea("B", RoomB, GeometrySource.Driven, true, RobotTestData.FixedNow, "tester");

        var ch = map.AddChannel("Door", [new(1900, 1000), new(2900, 1000)], 400, RobotTestData.FixedNow, "tester");

        ch.WidthMm.ShouldBe(400);
        map.Version.ShouldBe(4);
    }

    [TestMethod]
    public void AddChannel_FreelyDrivenConnectingZones_Succeeds()
    {
        var map = Map.Create(Guid.CreateVersion7(), "Downstairs", RobotTestData.FixedNow, "tester");

        var ch = map.AddChannel("Hallway", [new(0, 0), new(4000, 1000)], 400, RobotTestData.FixedNow, "tester");

        ch.Name.ShouldBe("Hallway");
        map.Channels.Count.ShouldBe(1);
        map.Version.ShouldBe(2);
    }
}
