import { describe, expect, it } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { normalizeError } from './api-error';

describe('normalizeError', () => {
  it('maps a network failure to a retryable, human message', () => {
    const error = normalizeError(new HttpErrorResponse({ status: 0 }));

    expect(error.code).toBe('network');
    expect(error.network).toBe(true);
    expect(error.messageAr).not.toBe('');
    expect(error.messageEn).not.toBe('');
  });

  it('keeps the server problem payload when the API sends one', () => {
    const error = normalizeError(
      new HttpErrorResponse({
        status: 409,
        error: {
          code: 'already_decided',
          messageAr: 'تم اتخاذ قرار',
          messageEn: 'Already decided',
        },
      }),
    );

    expect(error.status).toBe(409);
    expect(error.code).toBe('already_decided');
    expect(error.messageEn).toBe('Already decided');
  });

  it('falls back to a status-derived code when the body is empty', () => {
    expect(normalizeError(new HttpErrorResponse({ status: 403 })).code).toBe('forbidden');
    expect(normalizeError(new HttpErrorResponse({ status: 500 })).code).toBe('server_error');
  });

  it('is idempotent: an already normalised error is returned untouched', () => {
    const first = normalizeError(new HttpErrorResponse({ status: 422 }));
    expect(normalizeError(first)).toBe(first);
  });

  it('handles non-HTTP throwables without leaking them to components', () => {
    const error = normalizeError(new Error('boom'));
    expect(error.code).toBe('unknown');
    expect(error.messageEn).toContain('try again');
  });
});
