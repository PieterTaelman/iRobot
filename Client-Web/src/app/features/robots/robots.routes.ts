import { Routes } from '@angular/router';

export const ROBOTS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/robots-list/robots-list').then((m) => m.RobotsList),
  },
  {
    path: 'new',
    loadComponent: () => import('./pages/robot-detail/robot-detail').then((m) => m.RobotDetail),
  },
  {
    path: ':id',
    data: { updateCard: true },
    loadComponent: () => import('./pages/robot-detail/robot-detail').then((m) => m.RobotDetail),
  },
];
