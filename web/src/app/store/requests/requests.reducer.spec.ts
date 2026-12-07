import { FormBuilder } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import {
  requestsAdapter,
  initialRequestsState,
  requestsReducer,
  RequestsState,
} from './requests.reducer';
import { RequestsActions } from './requests.actions';
import { RequestSummary } from './models';

const summary = (overrides: Partial<RequestSummary> = {}): RequestSummary => ({
  id: 1,
  reference: 'SND-2026-0001',
  typeCode: 'CLAIM',
  titleAr: 'مطالبة',
  titleEn: 'Claim',
  status: 'Submitted',
  priority: 'Normal',
  amount: 1500,
  createdAt: '2026-12-01T10:00:00.000Z',
  submittedAt: '2026-12-01T10:00:00.000Z',
  dueAt: '2026-12-11T10:00:00.000Z',
  decidedAt: null,
  requesterNameAr: 'أحمد',
  requesterNameEn: 'Ahmed',
  assigneeNameAr: null,
  assigneeNameEn: null,
  ...overrides,
});

const loadedState: RequestsState = requestsAdapter.setAll(
  [summary(), summary({ id: 2, reference: 'SND-2026-0002' })],
  {
    ...initialRequestsState,
    listStatus: 'loaded',
    total: 2,
  },
);

describe('requestsReducer', () => {
  it('stores a page of requests with its paging metadata', () => {
    const state = requestsReducer(
      initialRequestsState,
      RequestsActions.loadListSuccess({
        page: { items: [summary()], page: 2, pageSize: 10, total: 21, totalPages: 3 },
      }),
    );

    expect(state.ids.length).toBe(1);
    expect(state.total).toBe(21);
    expect(state.totalPages).toBe(3);
    expect(state.listStatus).toBe('loaded');
  });

  it('applies an approve optimistically before the server answers', () => {
    const state = requestsReducer(
      loadedState,
      RequestsActions.decide({
        id: 1,
        decision: 'approve',
        comment: '',
        previousStatus: 'Submitted',
      }),
    );

    expect(state.entities[1]?.status).toBe('Approved');
    expect(state.decidingId).toBe(1);
  });

  it('rolls the row back to its previous status when the decision fails', () => {
    const optimistic = requestsReducer(
      loadedState,
      RequestsActions.decide({
        id: 1,
        decision: 'approve',
        comment: '',
        previousStatus: 'Submitted',
      }),
    );

    const rolledBack = requestsReducer(
      optimistic,
      RequestsActions.decideFailure({
        id: 1,
        previousStatus: 'Submitted',
        error: {
          status: 409,
          code: 'already_decided',
          messageAr: 'مرفوض',
          messageEn: 'Conflict',
          details: null,
          network: false,
        },
      }),
    );

    expect(rolledBack.entities[1]?.status).toBe('Submitted');
    expect(rolledBack.entities[1]?.decidedAt).toBeNull();
    expect(rolledBack.decidingId).toBeNull();
    expect(rolledBack.decisionError?.code).toBe('already_decided');
    // The other row is untouched.
    expect(rolledBack.entities[2]?.status).toBe('Submitted');
  });

  it('resets to page one whenever a filter changes', () => {
    const paged = requestsReducer(loadedState, RequestsActions.setQuery({ patch: { page: 3 } }));
    const filtered = requestsReducer(
      paged,
      RequestsActions.setQuery({ patch: { status: ['Approved'] } }),
    );

    expect(paged.query.page).toBe(3);
    expect(filtered.query.page).toBe(1);
    expect(filtered.query.status).toEqual(['Approved']);
  });
});
