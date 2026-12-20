# 2026-12-20 — Initial architecture, stack and hardware decisions (Phase 0)

## Context

We want to control a Roomba 965 from a phone, map rooms Navimow-style (drive boundaries, add no-go zones and channels),
clean work areas in lanes, and persist maps, runs and schedules on a home server (Beelink Ubuntu). Step 0 confirmed on
2026-12-19 that the Roomba 965 micro-USB service port enumerates as standard USB CDC-ACM (`VID_27A6&PID_0002`, 115200
8N1, DTR on) and speaks the iRobot Open Interface (packet 100 returns 94 bytes whose first 80 bytes follow the OI spec).

## Decisions

| # | Area | Decision |
|---|---|---|
| 1 | Robot hardware | **M5StickC Plus + M5 USB Module v1.2 (MAX3421E over SPI)** wired with jumper wires. The Stick's classic ESP32 lacks native USB host; the module provides a USB-A host port for the Roomba's micro-USB cable. |
| 2 | Naming & prefix | Project `IRobot`, C# prefix `Irb` (`Irb.Core.Domain`, `Irb.WebApi`, …), Angular selector prefix `irb-`, SQL database `IRobotDatabase`. |
| 3 | Hosting | Rootless Podman container + Quadlet on the Beelink (same pattern as StockPilot), SQL Server 2022 Express container, Angular build served from `Irb.WebApi/wwwroot`, Tailscale for remote access. |
| 4 | Server ↔ Stick link | Outgoing WebSocket from Stick to `ws://<beelink-lan>:5180/ws/robot` (LAN subnet firewall rule only) authenticated with a per-robot API key. Rest of the API stays behind `127.0.0.1` + Tailscale. |
| 5 | Direct Phone ↔ Stick link | HTTPS + `wss://` on the Stick (`esp_https_server`, 1 controller at a time) signed by a home Certificate Authority installed on the phone (`irobot.local` + fixed DHCP IP). Fallback: LAN HTTP or server relay. |
| 6 | Authentication | None initially (`ICurrentUser` stub returning `"anonymous"`), matching StockPilot; network isolation (Tailscale + LAN) and per-robot API keys / direct pairing token protect endpoints. |
| 7 | CI/CD | GitHub Actions for PRs (`.NET 10`, Angular 22, PlatformIO `pio test -e native` + `pio run -e stickcplus`); Azure Pipelines for Beelink releases. |
| 8 | Server & Web stack | .NET 10 Clean Architecture, `martinothamar/Mediator` v3, FluentValidation 12, EF Core 10 + SSDT `.sqlproj` (no EF migrations), Quartz.NET 4, Aspire 13.6 (local dev only), Angular 22 + NgRx SignalStore/Events + Optimus UI + Tailwind 4. |

## Hardware wiring table (§3.1)

Confirmed pin mapping from the M5 USB Module v1.2 M-Bus header to the M5StickC Plus free GPIOs:

| Signal | Module M-Bus pin | M5StickC Plus pin | Notes |
|---|---|---|---|
| SCLK | 11 | **G26** | Output, no boot strapping role |
| MOSI | 7 | **G32** (Grove) | Output |
| MISO | 9 | **G36** | Shared with G25: configure G25 as floating `INPUT` |
| CS | 20, 22 or 24 (DIP) | **G0** | Idles HIGH so G0 stays HIGH at boot (not download mode); mic unused |
| INT | 2 or 26 (DIP) | **G33** (Grove) | Input |
| EN | 6 | **3V3** | Verify polarity on `SCH_USBHost_V1.2.pdf` before soldering |
| 3V3 / GND | 12 / 1, 3, 5 | **3V3 / GND** | Logic supply and common ground |
| 5V (VBUS) | 28 | **External 5.0 V buck converter** | Do NOT power VBUS from the Stick; Roomba port draws 100–500 mA |

## Pre-soldering hardware checklist (Phase 0 gate)

- [ ] Parts on hand: 1 A inline fuse, 14.4 V → 5.0 V (≥ 1.5 A) buck converter, jumper wires / crimp connectors.
- [ ] Verify buck converter output measures **5.0 V** (4.8–5.2 V) with a multimeter before connecting M5StickC Plus or USB Module.
- [ ] Verify in `SCH_USBHost_V1.2.pdf` that USB-A VBUS is fed directly from M-Bus pin 28 (5V) and that EN (pin 6) enables the MAX3421E / VBUS switch when tied to 3V3.
- [ ] Set DIP switches on USB Module v1.2 for chosen CS (20/22/24) and INT (2/26) pins and document the physical switch positions here.
- [ ] Confirm strain relief / holder under Roomba 965 top cover so wires cannot loosen while driving.

## Consequences

- `RoombaOI` stays pure portable C++17 so all navigation, safety and protocol logic is tested natively in milliseconds before flashing the ESP32.
- Classic ESP32 (520 KB SRAM, no PSRAM) limits TLS to one direct client and requires compact planner grids (Phase 4) and live heap watermarking on the Stick display (Phase 2).
- Verify.MSTest is omitted (licence check SC021), matching StockPilot.
