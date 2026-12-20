#pragma once
// Small 2-D helpers. Units: mm, radians. Map frame: origin = robot on the dock,
// +x = the direction the robot faces while docked, +y = to its left.

#include <cmath>
#include <vector>

struct Point {
    double x = 0, y = 0;
};

using Poly = std::vector<Point>;

constexpr double kPi = 3.14159265358979323846;

inline double dist(Point a, Point b) { return std::hypot(a.x - b.x, a.y - b.y); }

inline double normalizeAngle(double a) {
    while (a > kPi) a -= 2 * kPi;
    while (a < -kPi) a += 2 * kPi;
    return a;
}

// Even-odd rule; works for any simple polygon (closed implicitly).
inline bool pointInPolygon(const Poly& poly, Point p) {
    bool inside = false;
    const size_t n = poly.size();
    for (size_t i = 0, j = n - 1; i < n; j = i++) {
        const Point& a = poly[i];
        const Point& b = poly[j];
        if ((a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

inline double distToSegment(Point p, Point a, Point b) {
    const double dx = b.x - a.x, dy = b.y - a.y;
    const double len2 = dx * dx + dy * dy;
    double t = len2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return dist(p, {a.x + t * dx, a.y + t * dy});
}

// Distance from p to the polygon's border (0 if the polygon is empty).
inline double distToPolygonEdge(const Poly& poly, Point p) {
    if (poly.empty()) return 0;
    double best = 1e18;
    for (size_t i = 0, j = poly.size() - 1; i < poly.size(); j = i++)
        best = std::fmin(best, distToSegment(p, poly[j], poly[i]));
    return best;
}

// True if p is inside the polygon or within `margin` of its border.
inline bool nearOrInside(const Poly& poly, Point p, double margin) {
    if (poly.size() < 3) return false;
    return pointInPolygon(poly, p) || distToPolygonEdge(poly, p) < margin;
}

// Douglas-Peucker simplification of an open polyline.
inline void simplifyRange(const std::vector<Point>& pts, size_t a, size_t b, double tol, std::vector<bool>& keep) {
    if (b <= a + 1) return;
    double best = -1;
    size_t idx = a;
    for (size_t i = a + 1; i < b; ++i) {
        double d = distToSegment(pts[i], pts[a], pts[b]);
        if (d > best) {
            best = d;
            idx = i;
        }
    }
    if (best > tol) {
        keep[idx] = true;
        simplifyRange(pts, a, idx, tol, keep);
        simplifyRange(pts, idx, b, tol, keep);
    }
}

inline std::vector<Point> simplify(const std::vector<Point>& pts, double tol) {
    if (pts.size() < 3) return pts;
    std::vector<bool> keep(pts.size(), false);
    keep.front() = keep.back() = true;
    simplifyRange(pts, 0, pts.size() - 1, tol, keep);
    std::vector<Point> out;
    for (size_t i = 0; i < pts.size(); ++i)
        if (keep[i]) out.push_back(pts[i]);
    return out;
}
