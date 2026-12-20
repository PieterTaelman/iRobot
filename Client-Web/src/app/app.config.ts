import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { provideOptimus } from '@openng/optimus-ui/config';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { API_BASE_URL } from './core/api/api-base-url';
import { RobotHub } from './core/realtime/robot-hub';
import { RobotHubBridge } from './core/realtime/robot-hub-bridge';
import { RobotLinkBridge } from './core/robot-link/robot-link-bridge';
import { IrbPreset } from './core/theme/irb-preset';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withFetch()),
    { provide: API_BASE_URL, useValue: environment.apiBaseUrl },
    provideOptimus({
      theme: {
        preset: IrbPreset,
        options: {
          darkModeSelector: '.app-dark',
          cssLayer: { name: 'optimus', order: 'theme, base, optimus, components, utilities' },
        },
      },
    }),
    MessageService,
    provideAppInitializer(() => {
      // Create the SignalR and RobotLink bridges at startup so stores always hear live events.
      inject(RobotHubBridge);
      inject(RobotLinkBridge);
      void inject(RobotHub).start();
    }),
  ],
};
