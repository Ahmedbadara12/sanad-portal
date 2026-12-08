import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { AiService } from './ai.service';

describe('AiService', () => {
  function setup(client: Partial<ApiClient>) {
    TestBed.configureTestingModule({
      providers: [{ provide: ApiClient, useValue: client }],
    });
    return TestBed.inject(AiService);
  }

  it('is not configured until the server says so', () => {
    const service = setup({ get: () => of({ configured: true, model: 'gemini' }) as never });
    expect(service.configured()).toBe(false);
    service.loadStatus();
    expect(service.configured()).toBe(true);
  });

  it('stays hidden when the status call fails', () => {
    const service = setup({ get: () => throwError(() => new Error('offline')) as never });
    service.loadStatus();
    expect(service.configured()).toBe(false);
  });

  it('does not probe twice', () => {
    let calls = 0;
    const service = setup({
      get: () => {
        calls += 1;
        return of({ configured: false, model: null }) as never;
      },
    });
    service.loadStatus();
    service.loadStatus();
    expect(calls).toBe(1);
  });
});
