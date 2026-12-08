import { isDevMode } from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';
import { provideStoreDevtools } from '@ngrx/store-devtools';
import {
  MissingTranslationHandler,
  provideTranslateService,
  TranslateLoader,
} from '@ngx-translate/core';
import { SanadMissingTranslationHandler } from './core/i18n/missing-translation.handler';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { errorInterceptor } from './core/api/error.interceptor';
import { StaticTranslateLoader } from './core/i18n/static-translate-loader';
import { provideSanadIcons } from './shared/ui/icons';
import { RequestsEffects } from './store/requests/requests.effects';
import { requestsReducer } from './store/requests/requests.reducer';

export const appConfig = {
  providers: [
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' }),
    ),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor, errorInterceptor])),
    provideAnimationsAsync(),
    provideSanadIcons(),
    provideTranslateService({
      lang: 'ar',
      fallbackLang: 'en',
      loader: { provide: TranslateLoader, useClass: StaticTranslateLoader },
      missingTranslationHandler: {
        provide: MissingTranslationHandler,
        useClass: SanadMissingTranslationHandler,
      },
    }),
    provideStore({ requests: requestsReducer }),
    provideEffects(RequestsEffects),
    provideStoreDevtools({ maxAge: 30, logOnly: !isDevMode(), name: 'Sanad' }),
  ],
};
