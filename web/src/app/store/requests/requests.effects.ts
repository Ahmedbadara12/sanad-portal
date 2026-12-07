import { HttpEventType } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';
import {
  catchError,
  concatMap,
  exhaustMap,
  filter,
  map,
  mergeMap,
  switchMap,
  tap,
  withLatestFrom,
} from 'rxjs/operators';
import { ToastService } from '../../core/toast/toast.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { RequestsApi } from './requests.api';
import { RequestsActions } from './requests.actions';
import { Attachment } from './models';
import { selectQuery } from './requests.selectors';

@Injectable()
export class RequestsEffects {
  private readonly actions$ = inject(Actions);
  private readonly api = inject(RequestsApi);
  private readonly store = inject(Store);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  /** switchMap: a new filter change cancels the in-flight list request instead of racing it. */
  loadList$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RequestsActions.loadList),
      switchMap(({ query }) =>
        this.api.list(query).pipe(
          map((page) => RequestsActions.loadListSuccess({ page })),
          catchError((error) => of(RequestsActions.loadListFailure({ error }))),
        ),
      ),
    ),
  );

  loadFacets$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RequestsActions.loadFacets, RequestsActions.setQuery),
      withLatestFrom(this.store.select(selectQuery)),
      mergeMap(([, query]) =>
        this.api.facets(query).pipe(
          map((facets) => RequestsActions.loadFacetsSuccess({ facets })),
          catchError((error) => of(RequestsActions.loadFacetsFailure({ error }))),
        ),
      ),
    ),
  );

  loadDetail$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RequestsActions.loadDetail),
      switchMap(({ id }) =>
        this.api.detail(id).pipe(
          map((detail) => RequestsActions.loadDetailSuccess({ detail })),
          catchError((error) => of(RequestsActions.loadDetailFailure({ error }))),
        ),
      ),
    ),
  );

  /** concatMap: one decision at a time, so two quick clicks cannot reorder server state. */
  decide$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RequestsActions.decide),
      concatMap(({ id, decision, comment, previousStatus }) =>
        this.api.decide(id, decision, comment).pipe(
          map((detail) => RequestsActions.decideSuccess({ detail })),
          tap(() => this.toast.success(this.i18n.t('detail.decisionDone'), 'Decision recorded.')),
          catchError((error) => {
            this.toast.error(
              this.i18n.t('detail.decisionFailed'),
              'The decision failed and was rolled back.',
            );
            return of(RequestsActions.decideFailure({ id, previousStatus, error }));
          }),
        ),
      ),
    ),
  );

  create$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RequestsActions.createRequest),
      exhaustMap(({ payload }) =>
        this.api.create(payload).pipe(
          map((detail) => RequestsActions.createRequestSuccess({ detail })),
          catchError((error) => of(RequestsActions.createRequestFailure({ error }))),
        ),
      ),
    ),
  );

  upload$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RequestsActions.uploadAttachment),
      switchMap(({ requestId, file }) =>
        this.api.upload(requestId, file).pipe(
          tap((event) => {
            if (event.type === HttpEventType.UploadProgress && event.total) {
              this.store.dispatch(
                RequestsActions.uploadProgress({
                  progress: Math.round((event.loaded / event.total) * 100),
                }),
              );
            }
          }),
          // Only the final response carries the attachment.
          filter((event) => event.type === HttpEventType.Response && !!event.body),
          map((event) =>
            RequestsActions.uploadSuccess({
              attachment: (event as unknown as { body: Attachment }).body,
            }),
          ),
          catchError((error) => of(RequestsActions.uploadFailure({ error }))),
        ),
      ),
    ),
  );

  cancel$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RequestsActions.cancelRequest),
      concatMap(({ id }) =>
        this.api.cancel(id).pipe(
          map((detail) => RequestsActions.cancelRequestSuccess({ detail })),
          catchError((error) => of(RequestsActions.cancelRequestFailure({ error }))),
        ),
      ),
    ),
  );
}
