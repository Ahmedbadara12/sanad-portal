import { Observable, of } from 'rxjs';
import { TranslateLoader } from '@ngx-translate/core';
import { Lang, TRANSLATIONS } from './translations';

/**
 * Bundled dictionaries instead of an HTTP fetch: the first paint is already translated,
 * so switching language never flashes a screen of keys.
 */
export class StaticTranslateLoader implements TranslateLoader {
  getTranslation(lang: string): Observable<Record<string, string>> {
    return of(TRANSLATIONS[(lang as Lang) in TRANSLATIONS ? (lang as Lang) : 'ar']);
  }
}
