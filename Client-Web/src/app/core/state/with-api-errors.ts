import { inject } from '@angular/core';
import { signalStoreFeature, withMethods, withProps } from '@ngrx/signals';
import { MessageService } from '@openng/optimus-ui/api';
import { EMPTY, OperatorFunction, catchError, map, of } from 'rxjs';
import { describeHttpError } from '../api/problem-details';

export interface ApiResponseMapping<T, R, E = never> {
  failure: string;
  next: (value: T) => R;
  error?: (error: unknown) => E;
}

/**
 * Shared SignalStore feature: turns failed API calls into Optimus UI error toasts and keeps event streams alive.
 */
export function withApiErrors() {
  return signalStoreFeature(
    withProps(() => ({ _messages: inject(MessageService) })),
    withMethods(({ _messages }) => ({
      showApiError(summary: string, error: unknown): void {
        _messages.add({ severity: 'error', summary, detail: describeHttpError(error) });
      },
    })),
    withMethods((store) => ({
      mapApiResponse<T, R, E = never>(mapping: ApiResponseMapping<T, R, E>): OperatorFunction<T, R | E> {
        return (source) =>
          source.pipe(
            map((value): R | E => mapping.next(value)),
            catchError((error: unknown) => {
              store.showApiError(mapping.failure, error);
              return mapping.error ? of(mapping.error(error)) : EMPTY;
            }),
          );
      },
    })),
  );
}
