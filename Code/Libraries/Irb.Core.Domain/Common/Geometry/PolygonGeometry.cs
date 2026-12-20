using System.Globalization;
using System.Text.Json;

namespace Irb.Core.Domain.Common.Geometry;

/// <summary>
/// Pure 2D polygon and polyline helpers shared by map domain rules. All distances are in millimetres.
/// </summary>
public static class PolygonGeometry
{
    public const double SquareMillimetersPerSquareMeter = 1_000_000.0;

    /// <summary>
    /// Shoelace formula area in square metres (always non-negative).
    /// </summary>
    public static double AreaSquareMeters(IReadOnlyList<GeoPoint> polygon)
    {
        if (polygon.Count < 3)
        {
            return 0;
        }

        double sum = 0;
        for (var i = 0; i < polygon.Count; i++)
        {
            var a = polygon[i];
            var b = polygon[(i + 1) % polygon.Count];
            sum += (a.X * b.Y) - (b.X * a.Y);
        }

        return Math.Abs(sum) / 2.0 / SquareMillimetersPerSquareMeter;
    }

    public static double Distance(GeoPoint a, GeoPoint b)
    {
        var dx = a.X - b.X;
        var dy = a.Y - b.Y;
        return Math.Sqrt((dx * dx) + (dy * dy));
    }

    public static double DistanceToSegment(GeoPoint p, GeoPoint a, GeoPoint b)
    {
        var dx = b.X - a.X;
        var dy = b.Y - a.Y;
        var len2 = (dx * dx) + (dy * dy);
        var t = len2 > 0 ? (((p.X - a.X) * dx) + ((p.Y - a.Y) * dy)) / len2 : 0;
        t = Math.Clamp(t, 0, 1);
        return Distance(p, new GeoPoint(a.X + (t * dx), a.Y + (t * dy)));
    }

    /// <summary>
    /// Even-odd ray casting check (polygon is closed implicitly).
    /// </summary>
    public static bool PointInPolygon(IReadOnlyList<GeoPoint> polygon, GeoPoint p)
    {
        var inside = false;
        var n = polygon.Count;
        for (int i = 0, j = n - 1; i < n; j = i++)
        {
            var a = polygon[i];
            var b = polygon[j];
            if ((a.Y > p.Y) != (b.Y > p.Y)
                && p.X < ((b.X - a.X) * (p.Y - a.Y) / (b.Y - a.Y)) + a.X)
            {
                inside = !inside;
            }
        }

        return inside;
    }

    /// <summary>
    /// Distance from p to a closed polygon: 0 if inside or on an edge.
    /// </summary>
    public static double DistanceToPolygon(IReadOnlyList<GeoPoint> polygon, GeoPoint p)
    {
        if (polygon.Count == 0)
        {
            return double.PositiveInfinity;
        }

        if (polygon.Count >= 3 && PointInPolygon(polygon, p))
        {
            return 0;
        }

        var best = double.PositiveInfinity;
        for (int i = 0, j = polygon.Count - 1; i < polygon.Count; j = i++)
        {
            var d = DistanceToSegment(p, polygon[j], polygon[i]);
            if (d < best)
            {
                best = d;
            }
        }

        return best;
    }

    public static bool SegmentsIntersect(GeoPoint a, GeoPoint b, GeoPoint c, GeoPoint d)
    {
        const double eps = 1e-9;

        var d1 = Cross(c, d, a);
        var d2 = Cross(c, d, b);
        var d3 = Cross(a, b, c);
        var d4 = Cross(a, b, d);

        if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps))
            && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps)))
        {
            return true;
        }

        if (Math.Abs(d1) <= eps && OnSegment(c, d, a))
        {
            return true;
        }

        if (Math.Abs(d2) <= eps && OnSegment(c, d, b))
        {
            return true;
        }

        if (Math.Abs(d3) <= eps && OnSegment(a, b, c))
        {
            return true;
        }

        return Math.Abs(d4) <= eps && OnSegment(a, b, d);
    }

    /// <summary>
    /// Returns true if any two non-adjacent edges of the closed polygon intersect or overlap.
    /// </summary>
    public static bool IsSelfIntersecting(IReadOnlyList<GeoPoint> polygon)
    {
        var n = polygon.Count;
        if (n < 4)
        {
            return false;
        }

        for (var i = 0; i < n; i++)
        {
            var a1 = polygon[i];
            var a2 = polygon[(i + 1) % n];

            for (var j = i + 1; j < n; j++)
            {
                // Adjacent edges share a vertex and wrap around at (0, n - 1).
                if (j == i + 1 || (i == 0 && j == n - 1))
                {
                    continue;
                }

                var b1 = polygon[j];
                var b2 = polygon[(j + 1) % n];

                if (SegmentsIntersect(a1, a2, b1, b2))
                {
                    return true;
                }
            }
        }

        return false;
    }

    /// <summary>
    /// Returns true when two closed polygons overlap, contain each other, or share an edge/point.
    /// </summary>
    public static bool PolygonsOverlapOrTouch(IReadOnlyList<GeoPoint> first, IReadOnlyList<GeoPoint> second)
    {
        if (first.Count < 3 || second.Count < 3)
        {
            return false;
        }

        foreach (var p in first)
        {
            if (PointInPolygon(second, p))
            {
                return true;
            }
        }

        foreach (var p in second)
        {
            if (PointInPolygon(first, p))
            {
                return true;
            }
        }

        for (var i = 0; i < first.Count; i++)
        {
            var a1 = first[i];
            var a2 = first[(i + 1) % first.Count];
            for (var j = 0; j < second.Count; j++)
            {
                var b1 = second[j];
                var b2 = second[(j + 1) % second.Count];
                if (SegmentsIntersect(a1, a2, b1, b2))
                {
                    return true;
                }
            }
        }

        return false;
    }

    public static IReadOnlyList<GeoPoint> SimplifyDouglasPeucker(IReadOnlyList<GeoPoint> points, double tolerance)
    {
        if (points.Count < 3)
        {
            return points.ToArray();
        }

        var keep = new bool[points.Count];
        keep[0] = true;
        keep[^1] = true;
        SimplifyRange(points, 0, points.Count - 1, tolerance, keep);

        var result = new List<GeoPoint>();
        for (var i = 0; i < points.Count; i++)
        {
            if (keep[i])
            {
                result.Add(points[i]);
            }
        }

        return result;
    }

    /// <summary>
    /// Serializes points as compact [[x,y],...] JSON with whole-millimetre rounding.
    /// </summary>
    public static string SerializePoints(IReadOnlyList<GeoPoint> points)
    {
        var pairs = points.Select(p =>
            $"[{Math.Round(p.X).ToString("0", CultureInfo.InvariantCulture)},{Math.Round(p.Y).ToString("0", CultureInfo.InvariantCulture)}]");
        return "[" + string.Join(',', pairs) + "]";
    }

    public static IReadOnlyList<GeoPoint> DeserializePoints(string json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return [];
        }

        using var document = JsonDocument.Parse(json);
        if (document.RootElement.ValueKind != JsonValueKind.Array)
        {
            throw new DomainException("Points JSON must be an array of [x, y] pairs.");
        }

        var points = new List<GeoPoint>(document.RootElement.GetArrayLength());
        foreach (var element in document.RootElement.EnumerateArray())
        {
            if (element.ValueKind != JsonValueKind.Array || element.GetArrayLength() < 2)
            {
                throw new DomainException("Each point must be a [x, y] array.");
            }

            points.Add(new GeoPoint(element[0].GetDouble(), element[1].GetDouble()));
        }

        return points;
    }

    private static double Cross(GeoPoint o, GeoPoint a, GeoPoint b) =>
        ((a.X - o.X) * (b.Y - o.Y)) - ((a.Y - o.Y) * (b.X - o.X));

    private static bool OnSegment(GeoPoint a, GeoPoint b, GeoPoint p) =>
        p.X <= Math.Max(a.X, b.X) + 1e-9
        && p.X >= Math.Min(a.X, b.X) - 1e-9
        && p.Y <= Math.Max(a.Y, b.Y) + 1e-9
        && p.Y >= Math.Min(a.Y, b.Y) - 1e-9;

    private static void SimplifyRange(IReadOnlyList<GeoPoint> points, int start, int end, double tolerance, bool[] keep)
    {
        if (end <= start + 1)
        {
            return;
        }

        double best = -1;
        var index = start;
        for (var i = start + 1; i < end; i++)
        {
            var d = DistanceToSegment(points[i], points[start], points[end]);
            if (d > best)
            {
                best = d;
                index = i;
            }
        }

        if (best > tolerance)
        {
            keep[index] = true;
            SimplifyRange(points, start, index, tolerance, keep);
            SimplifyRange(points, index, end, tolerance, keep);
        }
    }
}
