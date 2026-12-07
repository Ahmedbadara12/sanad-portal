import { createFeatureSelector, createSelector } from '@ngrx/store';
import { requestsAdapter, RequestsState } from './requests.reducer';

export const selectRequestsState = createFeatureSelector<RequestsState>('requests');

const adapterSelectors = requestsAdapter.getSelectors();

export const selectAllRequests = createSelector(selectRequestsState, adapterSelectors.selectAll);
export const selectRequestEntities = createSelector(
  selectRequestsState,
  adapterSelectors.selectEntities,
);
export const selectQuery = createSelector(selectRequestsState, (state) => state.query);
export const selectTotal = createSelector(selectRequestsState, (state) => state.total);
export const selectTotalPages = createSelector(selectRequestsState, (state) => state.totalPages);
export const selectListStatus = createSelector(selectRequestsState, (state) => state.listStatus);
export const selectListError = createSelector(selectRequestsState, (state) => state.listError);
export const selectIsListLoading = createSelector(
  selectListStatus,
  (status) => status === 'loading',
);
export const selectFacets = createSelector(selectRequestsState, (state) => state.facets);
export const selectDetail = createSelector(selectRequestsState, (state) => state.detail);
export const selectDetailStatus = createSelector(
  selectRequestsState,
  (state) => state.detailStatus,
);
export const selectDetailError = createSelector(selectRequestsState, (state) => state.detailError);
export const selectDecidingId = createSelector(selectRequestsState, (state) => state.decidingId);
export const selectDecisionError = createSelector(
  selectRequestsState,
  (state) => state.decisionError,
);
export const selectCreating = createSelector(selectRequestsState, (state) => state.creating);
export const selectCreateError = createSelector(selectRequestsState, (state) => state.createError);
export const selectUploadProgress = createSelector(
  selectRequestsState,
  (state) => state.uploadProgress,
);
export const selectUploadError = createSelector(selectRequestsState, (state) => state.uploadError);
export const selectLastCreatedId = createSelector(
  selectRequestsState,
  (state) => state.lastCreatedId,
);

export const selectHasActiveFilters = createSelector(
  selectQuery,
  (query) =>
    query.status.length > 0 ||
    query.type.length > 0 ||
    query.priority.length > 0 ||
    query.q.trim().length > 0 ||
    Boolean(query.from) ||
    Boolean(query.to) ||
    query.mine,
);

export const selectIsEmpty = createSelector(
  selectAllRequests,
  selectListStatus,
  (rows, status) => rows.length === 0 && status === 'loaded',
);
