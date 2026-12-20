#include "Planner.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <functional>
#include <limits>
#include <queue>

namespace {

constexpr uint16_t kInfCost = std::numeric_limits<uint16_t>::max();
constexpr uint16_t kOrthoCost = 10;
constexpr uint16_t kDiagCost = 14;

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

uint16_t heur(int c, int r, int bc, int br) {
    const int dx = std::abs(c - bc);
    const int dy = std::abs(r - br);
    const int mn = std::min(dx, dy);
    const int mx = std::max(dx, dy);
    // Octile distance scaled by 10 (matches kOrthoCost = 10, kDiagCost = 14).
    const int h = mn * kDiagCost + (mx - mn) * kOrthoCost;
    return h >= kInfCost ? kInfCost - 1 : static_cast<uint16_t>(h);
}

// A* using uint16_t costs (cost * 10) to fit ESP32-PICO-D4 SRAM without PSRAM.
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
    std::vector<uint16_t> cost(n, kInfCost);
    std::vector<int32_t> from(n, -1);
    using Item = std::pair<uint16_t, int32_t>;
    std::priority_queue<Item, std::vector<Item>, std::greater<Item>> open;
    const int32_t start = g.idx(ac, ar), goal = g.idx(bc, br);
    cost[start] = 0;
    open.push({heur(ac, ar, bc, br), start});
    static const int dc[8] = {1, -1, 0, 0, 1, 1, -1, -1};
    static const int dr[8] = {0, 0, 1, -1, 1, -1, 1, -1};
    while (!open.empty()) {
        auto [f, cur] = open.top();
        open.pop();
        if (cur == goal) break;
        const int c = cur % g.w, r = cur / g.w;
        const uint16_t hCur = heur(c, r, bc, br);
        if (f > cost[cur] + hCur) continue;  // stale entry
        for (int k = 0; k < 8; ++k) {
            const int nc = c + dc[k], nr = r + dr[k];
            if (!g.inside(nc, nr)) continue;
            const int32_t ni = g.idx(nc, nr);
            if (!g.pass[ni]) continue;
            if (k >= 4 && (!g.pass[g.idx(c + dc[k], r)] || !g.pass[g.idx(c, r + dr[k])])) continue;
            const uint32_t cand = static_cast<uint32_t>(cost[cur]) + (k < 4 ? kOrthoCost : kDiagCost);
            if (cand < cost[ni] && cand < kInfCost) {
                cost[ni] = static_cast<uint16_t>(cand);
                from[ni] = cur;
                const uint32_t prio = cand + heur(nc, nr, bc, br);
                open.push({prio < kInfCost ? static_cast<uint16_t>(prio) : kInfCost - 1, ni});
            }
        }
    }
    if (from[goal] < 0) {
        ok = false;
        return {};
    }
    std::vector<Point> cells;
    for (int32_t i = goal; i != start && i >= 0; i = from[i]) cells.push_back(g.center(i % g.w, i / g.w));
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

bool insideAnyCleanAreaOrChannel(const MapData& map, Point p) {
    for (const Zone& z : map.zones) {
        if (z.type == ZoneType::Clean && pointInPolygon(z.poly, p)) return true;
    }
    for (const Channel& ch : map.channels) {
        if (ch.polyline.size() >= 2 && distToPolyline(ch.polyline, p) <= ch.widthMm / 2.0) return true;
    }
    return false;
}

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

    // ---- grid bounds & adaptive resolution (ESP32 memory budget)
    double minX = 1e18, minY = 1e18, maxX = -1e18, maxY = -1e18;
    grow(minX, minY, maxX, maxY, start);
    grow(minX, minY, maxX, maxY, home);
    for (const Point& p : map.outline) grow(minX, minY, maxX, maxY, p);
    for (const Zone& z : map.zones)
        for (const Point& p : z.poly) grow(minX, minY, maxX, maxY, p);
    for (const Channel& ch : map.channels)
        for (const Point& p : ch.polyline) grow(minX, minY, maxX, maxY, p);

    const double span = std::max(maxX - minX, maxY - minY);
    const double pad = 500;
    Grid g;
    g.cell = (span > P.largeMapSpanMm && P.cell < 100.0) ? 100.0 : P.cell;
    plan.cellUsed = g.cell;
    g.x0 = minX - pad;
    g.y0 = minY - pad;
    g.w = static_cast<int>(std::ceil((maxX - minX + 2 * pad) / g.cell));
    g.h = static_cast<int>(std::ceil((maxY - minY + 2 * pad) / g.cell));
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
            bool ok = false;
            if (haveOutline) {
                ok = pointInPolygon(map.outline, p) || dist(p, start) < P.startFreeRadius ||
                     dist(p, home) < P.startFreeRadius;
            } else {
                // Navimow mode: only work areas + channel corridors are passable.
                ok = insideAnyCleanAreaOrChannel(map, p) || dist(p, start) < P.startFreeRadius ||
                     dist(p, home) < P.startFreeRadius;
            }
            for (const Zone& z : map.zones)
                if (ok && z.type == ZoneType::NoGo && nearOrInside(z.poly, p, clearance)) ok = false;
            g.pass[g.idx(c, r)] = ok;
        }
    }

    // ---- plan one work area at a time (keeps RAM & travel tidy across channels)
    Point cur = start;
    for (const Zone* z : zones) {
        std::vector<Lane> lanes;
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
    }

    if (plan.lanes == 0) {
        plan.error =
            "the selected zones have no reachable area (too small, outside the outline, or blocked by forbidden zones)";
        return plan;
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
    return plan;
}
