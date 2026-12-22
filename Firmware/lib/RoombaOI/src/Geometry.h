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

inline double polygonAreaMm2(const Poly& poly) {
    if (poly.size() < 3) return 0;
    double sum = 0;
    for (size_t i = 0; i < poly.size(); ++i) {
        const Point& a = poly[i];
        const Point& b = poly[(i + 1) % poly.size()];
        sum += a.x * b.y - b.x * a.y;
    }
    return std::fabs(sum) / 2.0;
}

inline double cross2d(Point o, Point a, Point b) {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

inline bool onSegment2d(Point a, Point b, Point p) {
    constexpr double eps = 1e-9;
    return p.x <= std::fmax(a.x, b.x) + eps && p.x >= std::fmin(a.x, b.x) - eps &&
           p.y <= std::fmax(a.y, b.y) + eps && p.y >= std::fmin(a.y, b.y) - eps;
}

inline bool segmentsIntersect(Point a, Point b, Point c, Point d) {
    constexpr double eps = 1e-9;
    const double d1 = cross2d(c, d, a);
    const double d2 = cross2d(c, d, b);
    const double d3 = cross2d(a, b, c);
    const double d4 = cross2d(a, b, d);
    if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
        ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps)))
        return true;
    if (std::fabs(d1) <= eps && onSegment2d(c, d, a)) return true;
    if (std::fabs(d2) <= eps && onSegment2d(c, d, b)) return true;
    if (std::fabs(d3) <= eps && onSegment2d(a, b, c)) return true;
    return std::fabs(d4) <= eps && onSegment2d(a, b, d);
}

inline bool isSelfIntersecting(const Poly& poly) {
    const size_t n = poly.size();
    if (n < 4) return false;
    for (size_t i = 0; i < n; ++i) {
        const Point& a1 = poly[i];
        const Point& a2 = poly[(i + 1) % n];
        for (size_t j = i + 1; j < n; ++j) {
            if (j == i + 1 || (i == 0 && j == n - 1)) continue;
            if (segmentsIntersect(a1, a2, poly[j], poly[(j + 1) % n])) return true;
        }
    }
    return false;
}

inline double distToPolyline(const std::vector<Point>& line, Point p) {
    if (line.empty()) return 1e18;
    if (line.size() == 1) return dist(p, line[0]);
    double best = 1e18;
    for (size_t i = 1; i < line.size(); ++i)
        best = std::fmin(best, distToSegment(p, line[i - 1], line[i]));
    return best;
}

inline double distToPolygon(const Poly& poly, Point p) {
    if (poly.empty()) return 1e18;
    if (poly.size() >= 3 && pointInPolygon(poly, p)) return 0;
    return distToPolygonEdge(poly, p);
}

inline bool polygonsOverlap(const Poly& a, const Poly& b) {
    if (a.size() < 3 || b.size() < 3) return false;
    for (const Point& p : a)
        if (pointInPolygon(b, p)) return true;
    for (const Point& p : b)
        if (pointInPolygon(a, p)) return true;
    for (size_t i = 0; i < a.size(); ++i) {
        for (size_t j = 0; j < b.size(); ++j) {
            if (segmentsIntersect(a[i], a[(i + 1) % a.size()], b[j], b[(j + 1) % b.size()])) return true;
        }
    }
    return false;
}
