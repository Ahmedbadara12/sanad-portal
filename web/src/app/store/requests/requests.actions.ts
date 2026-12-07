import { createActionGroup, emptyProps, props } from '@ngrx/store';
import { ApiError } from '../../core/api/api-error';
import {
  Attachment,
  CreateRequestPayload,
  PagedRequests,
  RequestDetail,
  RequestQuery,
  RequestStatus,
  StatusCount,
} from './models';

export const RequestsActions = createActionGroup({
  source: 'Requests',
  events: {
    'Load List': props<{ query: RequestQuery }>(),
    'Load List Success': props<{ page: PagedRequests }>(),
    'Load List Failure': props<{ error: ApiError }>(),

    'Set Query': props<{ patch: Partial<RequestQuery> }>(),

    'Load Facets': emptyProps(),
    'Load Facets Success': props<{ facets: StatusCount[] }>(),
    'Load Facets Failure': props<{ error: ApiError }>(),

    'Load Detail': props<{ id: number }>(),
    'Load Detail Success': props<{ detail: RequestDetail }>(),
    'Load Detail Failure': props<{ error: ApiError }>(),
    'Clear Detail': emptyProps(),

    /** Optimistic: the reducer flips the row before the request leaves the browser. */
    Decide: props<{
      id: number;
      decision: 'approve' | 'reject';
      comment: string;
      previousStatus: RequestStatus;
    }>(),
    'Decide Success': props<{ detail: RequestDetail }>(),
    'Decide Failure': props<{ id: number; previousStatus: RequestStatus; error: ApiError }>(),

    'Create Request': props<{ payload: CreateRequestPayload }>(),
    'Create Request Success': props<{ detail: RequestDetail }>(),
    'Create Request Failure': props<{ error: ApiError }>(),

    'Upload Attachment': props<{ requestId: number; file: File }>(),
    'Upload Progress': props<{ progress: number }>(),
    'Upload Success': props<{ attachment: Attachment }>(),
    'Upload Failure': props<{ error: ApiError }>(),

    'Cancel Request': props<{ id: number }>(),
    'Cancel Request Success': props<{ detail: RequestDetail }>(),
    'Cancel Request Failure': props<{ error: ApiError }>(),

    'Reset Errors': emptyProps(),
  },
});
