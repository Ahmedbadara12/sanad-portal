import { HttpErrorResponse } from '@angular/common/http';

/** One normalised error shape for the whole app: no component ever reads a raw HttpErrorResponse. */
export interface ApiError {
  status: number;
  code: string;
  messageAr: string;
  messageEn: string;
  details: string[] | null;
  /** True when the request never reached the server (offline, DNS, cold-start timeout). */
  network: boolean;
}

const FALLBACK = {
  ar: 'تعذّر إتمام الطلب. حاول مرة أخرى.',
  en: 'We could not complete that request. Please try again.',
};

export function normalizeError(error: unknown): ApiError {
  if (isApiError(error)) return error;

  if (error instanceof HttpErrorResponse) {
    const body = error.error as Partial<{
      code: string;
      messageAr: string;
      messageEn: string;
      details: string[];
    }> | null;

    if (error.status === 0) {
      return {
        status: 0,
        code: 'network',
        messageAr: 'تعذّر الاتصال بالخدمة. تحقّق من الاتصال ثم أعد المحاولة.',
        messageEn: 'Could not reach the service. Check your connection and try again.',
        details: null,
        network: true,
      };
    }

    return {
      status: error.status,
      code: body?.code ?? httpCode(error.status),
      messageAr: body?.messageAr ?? FALLBACK.ar,
      messageEn: body?.messageEn ?? FALLBACK.en,
      details: body?.details ?? null,
      network: false,
    };
  }

  return {
    status: 0,
    code: 'unknown',
    messageAr: FALLBACK.ar,
    messageEn: FALLBACK.en,
    details: null,
    network: false,
  };
}

function httpCode(status: number): string {
  switch (status) {
    case 400:
      return 'bad_request';
    case 401:
      return 'unauthenticated';
    case 403:
      return 'forbidden';
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    case 413:
      return 'payload_too_large';
    case 415:
      return 'unsupported_media_type';
    case 422:
      return 'validation_failed';
    case 429:
      return 'rate_limited';
    default:
      return status >= 500 ? 'server_error' : 'request_failed';
  }
}

export function isApiError(value: unknown): value is ApiError {
  return (
    !!value &&
    typeof value === 'object' &&
    'code' in value &&
    'messageAr' in value &&
    'network' in value
  );
}
