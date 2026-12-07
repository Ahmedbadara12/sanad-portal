import { createEntityAdapter, EntityAdapter, EntityState } from '@ngrx/entity';
import { createReducer, on } from '@ngrx/store';
import { ApiError } from '../../core/api/api-error';
import {
  DEFAULT_QUERY,
  RequestDetail,
  RequestQuery,
  RequestStatus,
  RequestSummary,
} from './models';
import { RequestsActions } from './requests.actions';

export interface RequestsState extends EntityState<RequestSummary> {
  query: RequestQuery;
  total: number;
  totalPages: number;
  listStatus: 'idle' | 'loading' | 'loaded' | 'error';
  listError: ApiError | null;
  facets: { status: RequestStatus; count: number }[];
  detail: RequestDetail | null;
  detailStatus: 'idle' | 'loading' | 'loaded' | 'error';
  detailError: ApiError | null;
  decidingId: number | null;
  decisionError: ApiError | null;
  creating: boolean;
  createError: ApiError | null;
  uploadProgress: number | null;
  uploadError: ApiError | null;
  lastCreatedId: number | null;
}

export const requestsAdapter: EntityAdapter<RequestSummary> = createEntityAdapter<RequestSummary>({
  sortComparer: false,
});

export const initialRequestsState: RequestsState = requestsAdapter.getInitialState({
  query: DEFAULT_QUERY,
  total: 0,
  totalPages: 0,
  listStatus: 'idle',
  listError: null,
  facets: [],
  detail: null,
  detailStatus: 'idle',
  detailError: null,
  decidingId: null,
  decisionError: null,
  creating: false,
  createError: null,
  uploadProgress: null,
  uploadError: null,
  lastCreatedId: null,
});

export const requestsReducer = createReducer(
  initialRequestsState,

  on(RequestsActions.loadList, (state, { query }) => ({
    ...state,
    query,
    listStatus: 'loading' as const,
    listError: null,
  })),

  on(RequestsActions.loadListSuccess, (state, { page }) => ({
    ...requestsAdapter.setAll(page.items, state),
    total: page.total,
    totalPages: page.totalPages,
    listStatus: 'loaded' as const,
    listError: null,
  })),

  on(RequestsActions.loadListFailure, (state, { error }) => ({
    ...state,
    listStatus: 'error' as const,
    listError: error,
  })),

  on(RequestsActions.setQuery, (state, { patch }) => ({
    ...state,
    query: { ...state.query, ...patch, page: patch.page ?? 1 },
  })),

  on(RequestsActions.loadFacetsSuccess, (state, { facets }) => ({ ...state, facets })),

  on(RequestsActions.loadDetail, (state) => ({
    ...state,
    detailStatus: 'loading' as const,
    detailError: null,
  })),

  on(RequestsActions.loadDetailSuccess, (state, { detail }) => ({
    ...requestsAdapter.upsertOne(toSummary(detail), state),
    detail,
    detailStatus: 'loaded' as const,
    detailError: null,
  })),

  on(RequestsActions.loadDetailFailure, (state, { error }) => ({
    ...state,
    detailStatus: 'error' as const,
    detailError: error,
  })),

  on(RequestsActions.clearDetail, (state) => ({
    ...state,
    detail: null,
    detailStatus: 'idle' as const,
    detailError: null,
  })),

  // --- optimistic decision -------------------------------------------------
  on(RequestsActions.decide, (state, { id, decision }) => {
    const nextStatus: RequestStatus = decision === 'approve' ? 'Approved' : 'Rejected';
    return {
      ...requestsAdapter.updateOne(
        { id, changes: { status: nextStatus, decidedAt: new Date().toISOString() } },
        state,
      ),
      decidingId: id,
      decisionError: null,
    };
  }),

  on(RequestsActions.decideSuccess, (state, { detail }) => ({
    ...requestsAdapter.upsertOne(toSummary(detail), state),
    detail: state.detail?.id === detail.id ? detail : state.detail,
    decidingId: null,
    decisionError: null,
  })),

  // Rollback: the optimistic status is replaced with what the server still has.
  on(RequestsActions.decideFailure, (state, { id, previousStatus, error }) => ({
    ...requestsAdapter.updateOne(
      { id, changes: { status: previousStatus, decidedAt: null } },
      state,
    ),
    decidingId: null,
    decisionError: error,
  })),

  on(RequestsActions.createRequest, (state) => ({ ...state, creating: true, createError: null })),

  on(RequestsActions.createRequestSuccess, (state, { detail }) => ({
    ...requestsAdapter.upsertOne(toSummary(detail), state),
    detail,
    creating: false,
    createError: null,
    lastCreatedId: detail.id,
  })),

  on(RequestsActions.createRequestFailure, (state, { error }) => ({
    ...state,
    creating: false,
    createError: error,
  })),

  on(RequestsActions.uploadAttachment, (state) => ({
    ...state,
    uploadProgress: 0,
    uploadError: null,
  })),

  on(RequestsActions.uploadProgress, (state, { progress }) => ({
    ...state,
    uploadProgress: progress,
  })),

  on(RequestsActions.uploadSuccess, (state, { attachment }) => ({
    ...state,
    uploadProgress: null,
    uploadError: null,
    detail: state.detail
      ? { ...state.detail, attachments: [...state.detail.attachments, attachment] }
      : state.detail,
  })),

  on(RequestsActions.uploadFailure, (state, { error }) => ({
    ...state,
    uploadProgress: null,
    uploadError: error,
  })),

  on(RequestsActions.cancelRequestSuccess, (state, { detail }) => ({
    ...requestsAdapter.upsertOne(toSummary(detail), state),
    detail: state.detail?.id === detail.id ? detail : state.detail,
  })),

  on(RequestsActions.resetErrors, (state) => ({
    ...state,
    listError: null,
    detailError: null,
    decisionError: null,
    createError: null,
    uploadError: null,
  })),
);

/** A detail row is a superset of a list row; the list keeps the summary shape. */
function toSummary(detail: RequestDetail): RequestSummary {
  return {
    id: detail.id,
    reference: detail.reference,
    typeCode: detail.typeCode,
    titleAr: detail.titleAr,
    titleEn: detail.titleEn,
    status: detail.status,
    priority: detail.priority,
    amount: detail.amount,
    createdAt: detail.createdAt,
    submittedAt: detail.submittedAt,
    dueAt: detail.dueAt,
    decidedAt: detail.decidedAt,
    requesterNameAr: detail.requesterNameAr,
    requesterNameEn: detail.requesterNameEn,
    assigneeNameAr: detail.assigneeNameAr,
    assigneeNameEn: detail.assigneeNameEn,
  };
}
