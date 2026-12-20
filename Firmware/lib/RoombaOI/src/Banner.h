#pragma once
// Picks the firmware/version info out of the robot's boot banner, e.g.
//   2021-07-28-1711-L
//   roomba-mobility/branches/v2.4.17:5958 CLEAN
//   bootloader id: 31B8 4204 9191 3600
//   robot-assembly: d / mobility-board-revision: rev-d / ui-board-revision: b
//   audio: El Paso PP EU, language en-UK
//   battery-current-zero 252
// The banner appears when the robot wakes, boots or is plugged in, or after OI Reset (7).

#include <string>
#include <utility>
#include <vector>

class BannerInfo {
public:
    // Feed every text line from the robot. Returns true if the line was taken as banner.
    bool addLine(const std::string& line);

    // Value of a parsed field, or "" if absent.
    std::string get(const std::string& key) const;

    std::string toJson() const;

    std::vector<std::pair<std::string, std::string>> fields;
    std::vector<std::string> lines;  // raw banner lines

private:
    void set(const std::string& key, const std::string& value);
    int capture_ = 0;  // lines still to take after the build line
};
