#include "Banner.h"

#include <cctype>

#include "Json.h"

namespace {

constexpr int kLinesAfterBuild = 10;

std::string trim(const std::string& s) {
    size_t a = s.find_first_not_of(" \t");
    if (a == std::string::npos) return "";
    size_t b = s.find_last_not_of(" \t");
    return s.substr(a, b - a + 1);
}

// "2021-07-28-1711-L": starts with YYYY-MM-DD.
bool isBuildLine(const std::string& s) {
    if (s.size() < 10) return false;
    for (int i : {0, 1, 2, 3, 5, 6, 8, 9})
        if (!std::isdigit(static_cast<unsigned char>(s[i]))) return false;
    return s[4] == '-' && s[7] == '-';
}

}  // namespace

void BannerInfo::set(const std::string& key, const std::string& value) {
    for (auto& kv : fields) {
        if (kv.first == key) {
            kv.second = value;
            return;
        }
    }
    fields.emplace_back(key, value);
}

std::string BannerInfo::get(const std::string& key) const {
    for (const auto& kv : fields)
        if (kv.first == key) return kv.second;
    return "";
}

bool BannerInfo::addLine(const std::string& raw) {
    const std::string line = trim(raw);
    if (line.empty()) return false;

    if (isBuildLine(line)) {
        // A new banner: forget the old one.
        fields.clear();
        lines.clear();
        set("build", line);
        lines.push_back(line);
        capture_ = kLinesAfterBuild;
        return true;
    }

    const size_t br = line.find("/branches/");
    if (br != std::string::npos) {
        // roomba-mobility/branches/v2.4.17:5958 CLEAN
        set("firmware", line);
        set("product", line.substr(0, br));
        std::string rest = line.substr(br + 10);
        size_t end = rest.find_first_of(": ");
        set("version", rest.substr(0, end));
        if (end != std::string::npos && rest[end] == ':') {
            std::string rev = rest.substr(end + 1);
            size_t sp = rev.find(' ');
            set("revision", rev.substr(0, sp));
            if (sp != std::string::npos) set("build type", trim(rev.substr(sp + 1)));
        }
        lines.push_back(line);
        return true;
    }

    if (capture_ <= 0) return false;
    --capture_;
    lines.push_back(line);

    // "key: value / key: value" or "key value"
    size_t start = 0;
    while (start <= line.size()) {
        size_t sep = line.find(" / ", start);
        std::string part = trim(line.substr(start, sep == std::string::npos ? std::string::npos : sep - start));
        size_t colon = part.find(": ");
        if (colon != std::string::npos) {
            set(trim(part.substr(0, colon)), trim(part.substr(colon + 2)));
        } else {
            size_t sp = part.rfind(' ');
            if (sp != std::string::npos) set(part.substr(0, sp), part.substr(sp + 1));
        }
        if (sep == std::string::npos) break;
        start = sep + 3;
    }
    return true;
}

std::string BannerInfo::toJson() const {
    std::string j = "{\"fields\":[";
    for (size_t i = 0; i < fields.size(); ++i) {
        if (i) j += ',';
        j += '[' + jsonEscape(fields[i].first) + ',' + jsonEscape(fields[i].second) + ']';
    }
    j += "],\"lines\":[";
    for (size_t i = 0; i < lines.size(); ++i) {
        if (i) j += ',';
        j += jsonEscape(lines[i]);
    }
    return j + "]}";
}
