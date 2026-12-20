import { HttpErrorResponse } from '@angular/common/http';

export interface ProblemDetails {
  title?: string;
  detail?: string;
  status?: number;
  errors?: Record<string, string[]>;
}

/** Turns any HTTP error into one readable sentence for a toast. */
export function describeHttpError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const problem = error.error as ProblemDetails | null;
    const validation = problem?.errors ? Object.values(problem.errors).flat().join(' ') : '';
    return validation || problem?.detail || problem?.title || error.message;
  }
  return 'Something went wrong.';
}
