import { describe, expect, it } from 'vitest';
import { en } from './en';
import { ar } from './ar';
import { SanadMissingTranslationHandler } from './missing-translation.handler';

const REQUEST_TYPES = ['LICENSE_RENEWAL', 'HR_LEAVE', 'CLAIM', 'ATTESTATION', 'MAINTENANCE'];

describe('i18n dictionaries', () => {
  it('has the same keys in Arabic and English', () => {
    const enKeys = Object.keys(en).sort();
    const arKeys = Object.keys(ar).sort();
    expect(arKeys).toEqual(enKeys);
  });

  it('labels every request type in both languages', () => {
    for (const code of REQUEST_TYPES) {
      expect(en['type.' + code], 'en type.' + code).toBeTruthy();
      expect(ar['type.' + code], 'ar type.' + code).toBeTruthy();
    }
  });

  it('never renders a raw key when a label is missing', () => {
    const handler = new SanadMissingTranslationHandler();
    expect(handler.handle({ key: 'type.maintenance' } as never)).toBe('Maintenance');
    expect(handler.handle({ key: 'type.HR_LEAVE' } as never)).toBe('Hr leave');
    expect(handler.handle({ key: 'someUnknown.key' } as never)).toBe('Key');
  });
});
