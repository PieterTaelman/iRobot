---
name: angular-development
description: Use when building or reviewing Angular 22 features, NgRx SignalStore + Events stores, Optimus UI components, Vitest specs or Playwright tests in Client-Web.
---

# IRobot Angular Development Checklist

Follow `Client-Web/AGENTS.md` strictly:
- Standalone components (no `standalone: true`), `ChangeDetectionStrategy.OnPush`, `inject()`, `input()`/`output()`, signals, `@if`/`@for (track)`/`@switch`.
- Mobile-first: buttons ≥ 48 px touch target, thumb-zone controls, no hover-only actions.
- State via NgRx SignalStore + Events (`eventGroup`, `withReducer`, `withEventHandlers`, `withApiErrors()`). Components dispatch events; stores handle HTTP calls and realtime events from `RobotHubBridge`.
- Optimus UI imports from `@openng/optimus-ui/<component>`; mutable arrays for `p-select` `[options]`; `<p-sortIcon field="..." />`.
- Selector prefix `irb-`. No file suffixes (e.g. `robots-list.ts`, `robots-api.ts`).
- Every store and HTTP service gets a Vitest `.spec.ts` next to it.
