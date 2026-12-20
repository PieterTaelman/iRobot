using Irb.Core.Domain.Common.Geometry;
using Shouldly;

namespace Irb.Core.UnitTests.Domain;

[TestClass]
public sealed class PolygonGeometryTests
{
    [TestMethod]
    public void AreaSquareMeters_Rectangle_ReturnsExactArea()
    {
        GeoPoint[] rect = [new(0, 0), new(2000, 0), new(2000, 1500), new(0, 1500)];

        PolygonGeometry.AreaSquareMeters(rect).ShouldBe(3.0, 1e-6);
    }

    [TestMethod]
    public void IsSelfIntersecting_Bowtie_ReturnsTrue()
    {
        GeoPoint[] bowtie = [new(0, 0), new(1000, 1000), new(1000, 0), new(0, 1000)];

        PolygonGeometry.IsSelfIntersecting(bowtie).ShouldBeTrue();
    }

    [TestMethod]
    public void IsSelfIntersecting_SimpleSquare_ReturnsFalse()
    {
        GeoPoint[] square = [new(0, 0), new(1000, 0), new(1000, 1000), new(0, 1000)];

        PolygonGeometry.IsSelfIntersecting(square).ShouldBeFalse();
    }

    [TestMethod]
    public void PointInPolygon_InsideAndOutside_ReturnsExpected()
    {
        GeoPoint[] square = [new(0, 0), new(1000, 0), new(1000, 1000), new(0, 1000)];

        PolygonGeometry.PointInPolygon(square, new(500, 500)).ShouldBeTrue();
        PolygonGeometry.PointInPolygon(square, new(1500, 500)).ShouldBeFalse();
    }

    [TestMethod]
    public void DistanceToPolygon_InsideIsZero_OutsideIsShortestDistance()
    {
        GeoPoint[] square = [new(0, 0), new(1000, 0), new(1000, 1000), new(0, 1000)];

        PolygonGeometry.DistanceToPolygon(square, new(500, 500)).ShouldBe(0, 1e-6);
        PolygonGeometry.DistanceToPolygon(square, new(1300, 500)).ShouldBe(300, 1e-6);
    }

    [TestMethod]
    public void PolygonsOverlapOrTouch_DetectsOverlapAndDisjoint()
    {
        GeoPoint[] a = [new(0, 0), new(1000, 0), new(1000, 1000), new(0, 1000)];
        GeoPoint[] inside = [new(200, 200), new(400, 200), new(400, 400), new(200, 400)];
        GeoPoint[] far = [new(2000, 0), new(3000, 0), new(3000, 1000), new(2000, 1000)];

        PolygonGeometry.PolygonsOverlapOrTouch(a, inside).ShouldBeTrue();
        PolygonGeometry.PolygonsOverlapOrTouch(a, far).ShouldBeFalse();
    }

    [TestMethod]
    public void SimplifyDouglasPeucker_CollinearPoints_ReducesToEndpoints()
    {
        GeoPoint[] line = [new(0, 0), new(100, 2), new(200, -1), new(300, 0)];

        var simplified = PolygonGeometry.SimplifyDouglasPeucker(line, 20);

        simplified.Count.ShouldBe(2);
        simplified[0].ShouldBe(new GeoPoint(0, 0));
        simplified[1].ShouldBe(new GeoPoint(300, 0));
    }

    [TestMethod]
    public void SerializeAndDeserializePoints_RoundTrips()
    {
        GeoPoint[] pts = [new(0, 0), new(1234.4, -567.6)];

        var json = PolygonGeometry.SerializePoints(pts);
        var restored = PolygonGeometry.DeserializePoints(json);

        restored.ShouldBe([new(0, 0), new(1234, -568)]);
    }
}
