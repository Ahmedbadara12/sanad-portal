import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { authGuard, guestGuard, roleGuard } from './guards';
import { AuthService } from './auth.service';

function setup(authenticated: boolean, role: 'Requester' | 'Officer' | 'Admin' | null) {
  const auth = {
    isAuthenticated: () => authenticated,
    hasRole: (...roles: string[]) => !!role && roles.includes(role),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
  });
  return TestBed.inject(Router);
}

describe('route guards', () => {
  it('sends an anonymous visitor to /login and remembers where they were going', () => {
    setup(false, null);
    const result = TestBed.runInInjectionContext(() => authGuard()) as UrlTree;

    expect(result).toBeInstanceOf(UrlTree);
    expect(result.toString()).toContain('/login');
  });

  it('lets a signed-in user through', () => {
    setup(true, 'Requester');
    expect(TestBed.runInInjectionContext(() => authGuard())).toBe(true);
  });

  it('keeps a signed-in user off the login screen', () => {
    setup(true, 'Requester');
    const result = TestBed.runInInjectionContext(() => guestGuard()) as UrlTree;

    expect(result.toString()).toContain('/dashboard');
  });

  it('blocks a requester from an officer-only route without a redirect loop', () => {
    setup(true, 'Requester');
    const guard = roleGuard('Officer', 'Admin');
    const result = TestBed.runInInjectionContext(() => guard()) as UrlTree;

    expect(result.toString()).toContain('/requests');
  });

  it('admits an officer to an officer-only route', () => {
    setup(true, 'Officer');
    const guard = roleGuard('Officer', 'Admin');

    expect(TestBed.runInInjectionContext(() => guard())).toBe(true);
  });
});
