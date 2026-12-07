import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { RefreshCoordinator } from './refresh-coordinator';
import { AuthApi } from './auth.api';
import { AuthService } from './auth.service';
import { Session } from './auth.models';

const session: Session = {
  accessToken: 'new-access',
  refreshToken: 'new-refresh',
  expiresIn: 900,
  obtainedAt: Date.now(),
  user: {
    id: 1,
    email: 'ahmed@sanad.demo',
    fullNameAr: 'أحمد',
    fullNameEn: 'Ahmed',
    role: 'Requester',
    tenant: { id: 1, slug: 'municipality', nameAr: 'أمانة', nameEn: 'Authority' },
  },
};

describe('RefreshCoordinator', () => {
  it('collapses a burst of 401s into one refresh call', () => {
    const refresh$ = new Subject<Session>();
    const api = { refresh: vi.fn(() => refresh$) };
    const auth = { refreshToken: () => 'refresh-1', setSession: vi.fn() };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        RefreshCoordinator,
        { provide: AuthApi, useValue: api },
        { provide: AuthService, useValue: auth },
      ],
    });

    const coordinator = TestBed.inject(RefreshCoordinator);
    const results: Session[] = [];

    coordinator.refresh().subscribe((value) => results.push(value));
    coordinator.refresh().subscribe((value) => results.push(value));
    coordinator.refresh().subscribe((value) => results.push(value));

    refresh$.next(session);
    refresh$.complete();

    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(results.length).toBe(3);
    expect(auth.setSession).toHaveBeenCalledTimes(1);
    expect(auth.setSession).toHaveBeenCalledWith(session);
  });

  it('refuses to refresh without a stored refresh token', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        RefreshCoordinator,
        { provide: AuthApi, useValue: { refresh: vi.fn() } },
        { provide: AuthService, useValue: { refreshToken: () => null, setSession: vi.fn() } },
      ],
    });

    expect(() => TestBed.inject(RefreshCoordinator).refresh()).toThrowError();
  });
});
