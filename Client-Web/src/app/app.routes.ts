import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'robots' },
  {
    path: 'robots',
    loadChildren: () => import('./features/robots/robots.routes').then((m) => m.ROBOTS_ROUTES),
  },
  {
    path: 'remote',
    loadComponent: () => import('./features/coming-soon/coming-soon').then((m) => m.ComingSoon),
    data: { title: 'Remote control', phase: 'Phase 3', detail: 'Touch joystick over direct wss:// to the M5StickC Plus.' },
  },
  {
    path: 'map',
    loadComponent: () => import('./features/coming-soon/coming-soon').then((m) => m.ComingSoon),
    data: { title: 'Mapping', phase: 'Phase 4', detail: 'Drive boundaries, no-go zones and channels Navimow-style.' },
  },
  {
    path: 'clean',
    loadComponent: () => import('./features/coming-soon/coming-soon').then((m) => m.ComingSoon),
    data: { title: 'Clean', phase: 'Phase 6', detail: 'Pick work areas, start lane cleaning and watch live progress.' },
  },
  {
    path: 'history',
    loadComponent: () => import('./features/coming-soon/coming-soon').then((m) => m.ComingSoon),
    data: { title: 'History & schedules', phase: 'Phase 6', detail: 'Past cleaning runs, trails and weekly schedules.' },
  },
  { path: '**', redirectTo: 'robots' },
];
