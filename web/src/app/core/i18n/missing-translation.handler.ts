import { Injectable } from '@angular/core';
import { MissingTranslationHandler, MissingTranslationHandlerParams } from '@ngx-translate/core';

/**
 * Never let a raw dictionary key reach the DOM. Known prefixes are turned into a
 * readable label; anything else falls back to the last key segment.
 */
@Injectable()
export class SanadMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    const key = params.key ?? '';
    const raw = key.includes('.') ? key.slice(key.lastIndexOf('.') + 1) : key;
    const words = raw.replace(/[_-]+/g, ' ').trim().toLowerCase();
    if (!words) {
      return key;
    }
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
}
