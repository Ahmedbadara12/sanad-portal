import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { Session } from './auth.models';
import { environment } from '../../../environments/environment';

@Component({ selector: 'app-test-blank', template: '' })
class BlankComponent {}

const session = (accessToken: string, refreshToken = 'refresh-1'): Session => ({
  accessToken,
  refreshToken,
  expiresIn: 900,
  obtainedAt: Date.now(),
  user: {
    id: 1,
    email: 'ahmed@sanad.demo',
    fullNameAr: 'أحمد بدر',
    fullNameEn: 'Ahmed Badr',
    role: 'Requester',
    tenant: { id: 1, slug: 'municipality', nameAr: 'أمانة', nameEn: 'Authority' },
  },
});

describe('authInterceptor', () => {
  let httpMock: HttpTestingController;
  let auth: AuthService;
  let client: HttpClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'login', component: BlankComponent }]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    client = TestBed.inject(HttpClient);
    auth.setSession(session('access-1'));
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('attaches the bearer token to API calls', () => {
    client.get(`${environment.apiBaseUrl}/api/requests`).subscribe();

    const request = httpMock.expectOne(`${environment.apiBaseUrl}/api/requests`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer access-1');
    request.flush({});
  });

  it('refreshes once and replays every queued 401 with the new token', () => {
    const results: number[] = [];
    for (const id of [1, 2, 3]) {
      client
        .get(`${environment.apiBaseUrl}/api/requests/${id}`)
        .subscribe({ next: () => results.push(id) });
    }

    // All three fail at once: the burst that a naive interceptor refreshes three times.
    for (const id of [1, 2, 3]) {
      httpMock
        .expectOne(`${environment.apiBaseUrl}/api/requests/${id}`)
        .flush({ code: 'unauthenticated' }, { status: 401, statusText: 'Unauthorized' });
    }

    httpMock.expectOne(`${environment.apiBaseUrl}/api/auth/refresh`).flush(session('access-2'));

    for (const id of [1, 2, 3]) {
      const retried = httpMock.expectOne(`${environment.apiBaseUrl}/api/requests/${id}`);
      expect(retried.request.headers.get('Authorization')).toBe('Bearer access-2');
      retried.flush({ id });
    }

    expect(results.sort()).toEqual([1, 2, 3]);
    expect(auth.accessToken()).toBe('access-2');
  });

  it('signs out when the refresh itself is rejected', () => {
    client.get(`${environment.apiBaseUrl}/api/requests/9`).subscribe({ error: () => undefined });
    httpMock
      .expectOne(`${environment.apiBaseUrl}/api/requests/9`)
      .flush({}, { status: 401, statusText: 'Unauthorized' });

    httpMock
      .expectOne(`${environment.apiBaseUrl}/api/auth/refresh`)
      .flush({ code: 'invalid_refresh_token' }, { status: 401, statusText: 'Unauthorized' });

    expect(auth.isAuthenticated()).toBe(false);

    // Sign-out also revokes the refresh token server-side; the test just drains that call.
    httpMock.expectOne(`${environment.apiBaseUrl}/api/auth/logout`).flush({});
  });
});
