import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, throwError, timer } from 'rxjs';
import { catchError, retry, timeout } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ApiError, normalizeError } from './api-error';

export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  params?: Record<string, QueryValue>;
  /** Idempotent GETs are retried with backoff; mutations never are. */
  retryable?: boolean;
}

/**
 * The single door to the API. Owns the base URL, query serialisation, a cold-start tolerant
 * timeout, backoff retries for idempotent reads, and error normalisation.
 */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl.replace(/\/$/, '');

  /** Free hosting spins down when idle: allow a slow first byte rather than failing a demo. */
  private readonly requestTimeout = 60_000;

  get<T>(path: string, options: RequestOptions = {}): Observable<T> {
    return this.request<T>('GET', path, undefined, { retryable: true, ...options });
  }

  post<T>(path: string, body: unknown = {}, options: RequestOptions = {}): Observable<T> {
    return this.request<T>('POST', path, body, options);
  }

  put<T>(path: string, body: unknown = {}, options: RequestOptions = {}): Observable<T> {
    return this.request<T>('PUT', path, body, options);
  }

  patch<T>(path: string, body: unknown = {}, options: RequestOptions = {}): Observable<T> {
    return this.request<T>('PATCH', path, body, options);
  }

  delete<T>(path: string, options: RequestOptions = {}): Observable<T> {
    return this.request<T>('DELETE', path, undefined, options);
  }

  /** Multipart upload with progress events, kept here so components never touch HttpClient directly. */
  upload<T>(
    path: string,
    file: File,
    field = 'file',
  ): Observable<import('@angular/common/http').HttpEvent<T>> {
    const form = new FormData();
    form.append(field, file, file.name);
    return this.http
      .request<T>('POST', `${this.base}${path}`, {
        body: form,
        reportProgress: true,
        observe: 'events',
      })
      .pipe(catchError((error: unknown) => throwError(() => normalizeError(error))));
  }

  /** Authenticated binary download (attachments), kept on the same client for the auth header. */
  download(path: string): Observable<Blob> {
    return this.http
      .get(`${this.base}${path}`, { responseType: 'blob' })
      .pipe(catchError((error: unknown) => throwError(() => normalizeError(error))));
  }

  private request<T>(
    method: string,
    path: string,
    body: unknown,
    options: RequestOptions,
  ): Observable<T> {
    const request$ = this.http
      .request<T>(method, `${this.base}${path}`, { body, params: toParams(options.params) })
      .pipe(
        timeout({ each: this.requestTimeout }),
        catchError((error: unknown) => throwError(() => normalizeError(error))),
      );

    if (!options.retryable) return request$;

    return request$.pipe(
      retry({
        count: 2,
        delay: (error: ApiError, attempt: number) => {
          if (!isTransient(error)) return throwError(() => error);
          return timer(400 * 2 ** (attempt - 1));
        },
      }),
    );
  }
}

export function isTransient(error: ApiError | null | undefined): boolean {
  return !!error && (error.network || error.status >= 500);
}

function toParams(source?: Record<string, QueryValue>): HttpParams {
  let params = new HttpParams();
  if (!source) return params;
  for (const [key, value] of Object.entries(source)) {
    if (value === null || value === undefined || value === '') continue;
    params = params.set(key, String(value));
  }
  return params;
}
