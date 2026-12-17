import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { routes } from './app.routes';
import { loadingInterceptor } from './core/interceptors/loading.interceptor';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { errorInterceptor } from './core/interceptors/error.interceptor';

const VadhivPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#fdf8f0',
      100: '#faecd6',
      200: '#f2d3a5',
      300: '#e8b36b',
      400: '#db8c2d',
      500: '#b36b00',
      600: '#8a5300',
      700: '#6a4101',
      800: '#543200',
      900: '#3f2500',
      950: '#271600',
    },
    colorScheme: {
      light: {
        primary: {
          color: '#6a4101',
          inverseColor: '#ffffff',
          hoverColor: '#543200',
          activeColor: '#3f2500',
        },
        highlight: {
          background: '#fdf3e3',
          focusBackground: '#faecd6',
          color: '#543200',
          focusColor: '#3f2500',
        },
      },
    },
  },
});

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(
      withFetch(),
      withInterceptors([loadingInterceptor, authInterceptor, errorInterceptor]),
    ),
    providePrimeNG({
      theme: {
        preset: VadhivPreset,
        options: {
          darkModeSelector: false,
        },
      },
      ripple: true,
    }),
    MessageService,
    DialogService,
  ],
};
