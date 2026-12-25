import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'clean' },
  {
    path: 'robots',
    loadChildren: () => import('./features/robots/robots.routes').then((m) => m.ROBOTS_ROUTES),
  },
  {
    path: 'remote',
    data: { fullscreen: true, landscape: true },
    loadComponent: () => import('./features/remote/pages/remote-page').then((m) => m.RemotePage),
  },
  {
    path: 'map',
    loadComponent: () => import('./features/maps/pages/maps-page').then((m) => m.MapsPage),
  },
  {
    path: 'map/wizard',
    data: { fullscreen: true },
    loadComponent: () => import('./features/mapping/pages/mapping-wizard-page').then((m) => m.MappingWizardPage),
  },
  {
    path: 'clean',
    data: { floatingNotice: true },
    loadComponent: () => import('./features/runs/pages/clean-page').then((m) => m.CleanPage),
  },
  {
    path: 'radar',
    loadComponent: () => import('./features/radar/pages/radar-page').then((m) => m.RadarPage),
  },
  {
    path: 'history',
    loadComponent: () => import('./features/runs/pages/history-page').then((m) => m.HistoryPage),
  },
  {
    path: 'settings',
    data: { updateCard: true },
    loadComponent: () => import('./features/settings/pages/settings-page').then((m) => m.SettingsPage),
  },
  { path: '**', redirectTo: 'clean' },
];
