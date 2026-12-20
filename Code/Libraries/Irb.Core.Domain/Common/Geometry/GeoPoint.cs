namespace Irb.Core.Domain.Common.Geometry;

/// <summary>
/// A 2D point in millimetres relative to the robot's dock at (0, 0).
/// +X points forward from the dock; +Y points left.
/// </summary>
public readonly record struct GeoPoint(double X, double Y);
