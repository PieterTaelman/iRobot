#include "Planner.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <functional>
#include <queue>

namespace {

struct Grid {
    double x0 = 0, y0 = 0, cell = 50;
    int w = 0, h = 0;
    std::vector<uint8_t> pass;  // robot centre may be here

    int idx(int c, int r) const { return r * w + c; }
    bool inside(int c, int r) const { return c >= 0 && r >= 0 && c < w && r < h; }
    Point center(int c, int r) const { return {x0 + (c + 0.5) * cell, y0 + (r + 0.5) * cell}; }
    void cellOf(Point p, int& c, int& r) const {
        c = static_cast<int>(std::floor((p.x - x0) / cell));
        r = static_cast<int>(std::floor((p.y - y0) / cell));
    }
    bool passable(Point p) const {
        int c, r;
        cellOf(p, c, r);
        return inside(c, r) && pass[idx(c, r)];
    }
};

void grow(double& minX, double& minY, double& maxX, double& maxY, Point p) {
    minX = std::min(minX, p.x);
    minY = std::min(minY, p.y);
    maxX = std::max(maxX, p.x);
    maxY = std::max(maxY, p.y);
}

// Straight line a->b stays on passable cells.
bool lineClear(const Grid& g, Point a, Point b) {
    const double d = dist(a, b);
    const int steps = std::max(1, static_cast<int>(d / (g.cell / 2)));
    for (int i = 0; i <= steps; ++i) {
        const double t = static_cast<double>(i) / steps;
        if (!g.passable({a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t})) return false;
    }
    return true;
}

// A* from a to b over passable cells (a itself may be blocked: the robot is where it is).
// Returns the smoothed waypoints after a, ending exactly at b; empty if unreachable.
std::vector<Point> route(const Grid& g, Point a, Point b, bool& ok) {
    ok = true;
    if (dist(a, b) < g.cell) return {b};
    if (lineClear(g, a, b)) return {b};

    int ac, ar, bc, br;
    g.cellOf(a, ac, ar);
    g.cellOf(b, bc, br);
    if (!g.inside(ac, ar) || !g.inside(bc, br) || !g.pass[g.idx(bc, br)]) {
        ok = false;
        return {};
    }
    const int n = g.w * g.h;
    std::vector<float> cost(n, 1e30f);
    std::vector<int> from(n, -1);
    using Item = std::pair<float, int>;
    std::priority_queue<Item, std::vector<Item>, std::greater<Item>> open;
    const int start = g.idx(ac, ar), goal = g.idx(bc, br);
    auto heur = [&](int c, int r) { return static_cast<float>(std::hypot(c - bc, r - br)); };
    cost[start] = 0;
    open.push({heur(ac, ar), start});
    static const int dc[8] = {1, -1, 0, 0, 1, 1, -1, -1};
    static const int dr[8] = {0, 0, 1, -1, 1, -1, 1, -1};
    while (!open.empty()) {
        auto [f, cur] = open.top();
        open.pop();
        if (cur == goal) break;
        const int c = cur % g.w, r = cur / g.w;
        if (f - heur(c, r) > cost[cur] + 1e-3f) continue;  // stale entry
        for (int k = 0; k < 8; ++k) {
            const int nc = c + dc[k], nr = r + dr[k];
            if (!g.inside(nc, nr)) continue;
            const int ni = g.idx(nc, nr);
            if (!g.pass[ni]) continue;
            // no corner cutting past blocked cells
            if (k >= 4 && (!g.pass[g.idx(c + dc[k], r)] || !g.pass[g.idx(c, r + dr[k])])) continue;
            const float nc2 = cost[cur] + (k < 4 ? 1.0f : 1.41421f);
            if (nc2 < cost[ni]) {
                cost[ni] = nc2;
                from[ni] = cur;
                open.push({nc2 + heur(nc, nr), ni});
            }
        }
    }
    if (from[goal] < 0) {
        ok = false;
        return {};
    }
    std::vector<Point> cells;
    for (int i = goal; i != start && i >= 0; i = from[i]) cells.push_back(g.center(i % g.w, i / g.w));
    std::reverse(cells.begin(), cells.end());
    cells.back() = b;

    // Smooth: from each point jump to the farthest point still in straight sight.
    std::vector<Point> out;
    Point cur = a;
    size_t i = 0;
    while (i < cells.size()) {
        size_t best = i;
        for (size_t k = cells.size(); k-- > i;) {
            if (lineClear(g, cur, cells[k])) {
                best = k;
                break;
            }
        }
        out.push_back(cells[best]);
        cur = cells[best];
        i = best + 1;
    }
    return out;
}

struct Lane {
    Point a, b;
};

}  // namespace

bool touchesNoGo(const MapData& map, Point p, const PlanParams& params) {
    for (const Zone& z : map.zones)
        if (z.type == ZoneType::NoGo && nearOrInside(z.poly, p, params.robotRadius + params.noGoMargin / 2))
            return true;
    return false;
}

Plan planCoverage(const MapData& map, const std::vector<int>& zoneIds, Point start, Point home,
                  const PlanParams& P) {
    Plan plan;
    std::vector<const Zone*> zones;
    for (int id : zoneIds) {
        const Zone* z = map.find(id);
        if (z && z->type == ZoneType::Clean) zones.push_back(z);
    }
    if (zones.empty()) {
        plan.error = "no clean zone selected";
        return plan;
    }

    // ---- grid
    double minX = 1e18, minY = 1e18, maxX = -1e18, maxY = -1e18;
    grow(minX, minY, maxX, maxY, start);
    grow(minX, minY, maxX, maxY, home);
    for (const Point& p : map.outline) grow(minX, minY, maxX, maxY, p);
    for (const Zone& z : map.zones)
        for (const Point& p : z.poly) grow(minX, minY, maxX, maxY, p);
    const double pad = 500;
    Grid g;
    g.cell = P.cell;
    g.x0 = minX - pad;
    g.y0 = minY - pad;
    g.w = static_cast<int>(std::ceil((maxX - minX + 2 * pad) / P.cell));
    g.h = static_cast<int>(std::ceil((maxY - minY + 2 * pad) / P.cell));
    if (static_cast<long long>(g.w) * g.h > 2000000) {
        plan.error = "map too large for the planner grid";
        return plan;
    }
    g.pass.assign(static_cast<size_t>(g.w) * g.h, 0);
    const bool haveOutline = map.outline.size() >= 3;
    const double clearance = P.robotRadius + P.noGoMargin;
    for (int r = 0; r < g.h; ++r) {
        for (int c = 0; c < g.w; ++c) {
            const Point p = g.center(c, r);
            bool ok = !haveOutline || pointInPolygon(map.outline, p) || dist(p, start) < P.startFreeRadius ||
                      dist(p, home) < P.startFreeRadius;
            for (const Zone& z : map.zones)
                if (ok && z.type == ZoneType::NoGo && nearOrInside(z.poly, p, clearance)) ok = false;
            g.pass[g.idx(c, r)] = ok;
        }
    }

    // ---- lanes (horizontal rows through each zone)
    std::vector<Lane> lanes;
    for (const Zone* z : zones) {
        double zMinY = 1e18, zMaxY = -1e18;
        for (const Point& p : z->poly) {
            zMinY = std::min(zMinY, p.y);
            zMaxY = std::max(zMaxY, p.y);
        }
        std::vector<double> ys;
        if (zMaxY - zMinY < P.laneSpacing) {
            ys.push_back((zMinY + zMaxY) / 2);
        } else {
            for (double y = zMinY + P.laneSpacing / 2; y <= zMaxY - P.laneSpacing / 4; y += P.laneSpacing)
                ys.push_back(y);
        }
        for (double y : ys) {
            int c0, r;
            g.cellOf({0, y}, c0, r);
            if (r < 0 || r >= g.h) continue;
            int runStart = -1;
            for (int c = 0; c <= g.w; ++c) {
                bool cov = false;
                if (c < g.w) {
                    const Point p = g.center(c, r);
                    cov = g.pass[g.idx(c, r)] && pointInPolygon(z->poly, p);
                }
                if (cov && runStart < 0) runStart = c;
                if (!cov && runStart >= 0) {
                    Point a = g.center(runStart, r), b = g.center(c - 1, r);
                    a.y = b.y = y;
                    if (dist(a, b) >= P.minLane) lanes.push_back({a, b});
                    runStart = -1;
                }
            }
        }
    }
    if (lanes.empty()) {
        plan.error = "the selected zones have no reachable area (too small, outside the outline, or blocked by forbidden zones)";
        return plan;
    }

    // ---- order: nearest lane end next (gives back-and-forth on simple zones)
    Point cur = start;
    std::vector<bool> done(lanes.size(), false);
    for (size_t n = 0; n < lanes.size(); ++n) {
        size_t best = lanes.size();
        bool flip = false;
        double bestD = 1e18;
        for (size_t i = 0; i < lanes.size(); ++i) {
            if (done[i]) continue;
            double da = dist(cur, lanes[i].a), db = dist(cur, lanes[i].b);
            if (std::min(da, db) < bestD) {
                bestD = std::min(da, db);
                best = i;
                flip = db < da;
            }
        }
        done[best] = true;
        Point entry = flip ? lanes[best].b : lanes[best].a;
        Point exit = flip ? lanes[best].a : lanes[best].b;
        bool ok;
        std::vector<Point> r = route(g, cur, entry, ok);
        if (!ok) {
            ++plan.skipped;
            continue;
        }
        for (const Point& p : r) {
            plan.length += dist(cur, p);
            plan.path.push_back(p);
            cur = p;
        }
        plan.length += dist(cur, exit);
        plan.path.push_back(exit);
        cur = exit;
        ++plan.lanes;
    }

    // ---- back home
    bool ok;
    std::vector<Point> r = route(g, cur, home, ok);
    if (ok) {
        for (const Point& p : r) {
            plan.length += dist(cur, p);
            plan.path.push_back(p);
            cur = p;
        }
    }
    // If home can't be reached the run ends at the last lane; Seek Dock takes over from there.
    // (No straight-line fallback: it could cross a forbidden zone.)
    if (plan.lanes == 0) plan.error = "no lane could be reached from the start";
    return plan;
}
