# AGENTS.md — IRobot Client-Web

Mobile-first Angular 22 app for controlling and mapping the Roomba 965.

## Stack

- Angular 22, zoneless change detection + Signals, standalone + `OnPush`
- NgRx SignalStore + Events (`@ngrx/signals`, `@ngrx/signals/events`) — no `@ngrx/store` / `@ngrx/effects`
- Optimus UI (`@openng/optimus-ui`, `@openng/optimus-ui-themes`) + Tailwind CSS 4
- SignalR (`@microsoft/signalr`) connected to `/hubs/robot`
- Vitest (`ng test --watch=false`), Playwright (`npm run e2e`), ESLint 9, Prettier 3

## Commands

```bash
npm start
npm run lint
npm run format:check
npm test
npm run build
npm run e2e
```

## Standards

- Do: standalone components (omit `standalone: true`), `ChangeDetectionStrategy.OnPush`, `inject()`, `input()` /
  `output()`, signals (`signal`, `computed`), `@if` / `@for (track)` / `@switch`, `[class.x]` / `[style.x]`, `host`
  metadata object, selector prefix `irb-`, no file suffixes (`robots-list.ts`, `robots-api.ts`).
- Don't: NgModules, `standalone: true`, `*ngIf` / `*ngFor`, `ngClass` / `ngStyle`, `@HostBinding` / `@HostListener`,
  constructor injection, `any`.
- Mobile ergonomics: one-hand layout, bottom tab bar, touch targets at least 48 px, no hover-only actions.
- State architecture: components dispatch events; stores change state in reducers and call HTTP / realtime services in
  `withEventHandlers`; errors flow through `withApiErrors()`.
