import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { Observable, firstValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { RequestsEffects } from './requests.effects';
import { RequestsActions } from './requests.actions';
import { RequestsApi } from './requests.api';
import { ToastService } from '../../core/toast/toast.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ApiError } from '../../core/api/api-error';
import { DEFAULT_QUERY, RequestDetail } from './models';

const detail: RequestDetail = {
  id: 7,
  reference: 'SND-2026-0007',
  typeCode: 'CLAIM',
  titleAr: 'مطالبة',
  titleEn: 'Claim',
  status: 'Approved',
  priority: 'Normal',
  amount: 500,
  createdAt: '2026-12-01T10:00:00.000Z',
  submittedAt: '2026-12-01T10:00:00.000Z',
  dueAt: null,
  decidedAt: '2026-12-07T10:00:00.000Z',
  requesterNameAr: 'أحمد',
  requesterNameEn: 'Ahmed',
  assigneeNameAr: null,
  assigneeNameEn: null,
  descriptionAr: 'وصف',
  descriptionEn: 'Description',
  decisionComment: 'ok',
  items: [],
  attachments: [],
  events: [],
};

const conflict: ApiError = {
  status: 409,
  code: 'already_decided',
  messageAr: 'تم اتخاذ قرار بالفعل',
  messageEn: 'Already decided',
  details: null,
  network: false,
};

function setup(api: Partial<RequestsApi>, actions: Observable<unknown>) {
  const toast = {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    show: vi.fn(),
    dismiss: vi.fn(),
  };

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      RequestsEffects,
      provideMockActions(() => actions),
      provideMockStore({}),
      { provide: RequestsApi, useValue: api },
      { provide: ToastService, useValue: toast },
      {
        provide: I18nService,
        useValue: { t: (key: string) => key, lang: () => 'en', locale: () => 'en-GB' },
      },
    ],
  });

  return { effects: TestBed.inject(RequestsEffects), toast };
}

describe('RequestsEffects', () => {
  it('turns an approve into a success action and a toast', async () => {
    const decide = vi.fn(() => of(detail));
    const { effects, toast } = setup(
      { decide } as Partial<RequestsApi>,
      of(
        RequestsActions.decide({
          id: 7,
          decision: 'approve',
          comment: 'ok',
          previousStatus: 'Submitted',
        }),
      ),
    );

    const action = await firstValueFrom(effects.decide$);

    expect(action).toEqual(RequestsActions.decideSuccess({ detail }));
    expect(decide).toHaveBeenCalledWith(7, 'approve', 'ok');
    expect(toast.success).toHaveBeenCalled();
  });

  it('reports a failed decision as a rollback carrying the previous status', async () => {
    const decide = vi.fn(() => throwError(() => conflict));
    const { effects, toast } = setup(
      { decide } as Partial<RequestsApi>,
      of(
        RequestsActions.decide({
          id: 7,
          decision: 'reject',
          comment: '',
          previousStatus: 'InReview',
        }),
      ),
    );

    const action = await firstValueFrom(effects.decide$);

    expect(action).toEqual(
      RequestsActions.decideFailure({ id: 7, previousStatus: 'InReview', error: conflict }),
    );
    expect(toast.error).toHaveBeenCalled();
  });

  it('maps a list failure to an error action instead of throwing', async () => {
    const { effects } = setup(
      { list: vi.fn(() => throwError(() => conflict)) } as Partial<RequestsApi>,
      of(RequestsActions.loadList({ query: DEFAULT_QUERY })),
    );

    const action = await firstValueFrom(effects.loadList$);

    expect(action).toEqual(RequestsActions.loadListFailure({ error: conflict }));
  });
});
