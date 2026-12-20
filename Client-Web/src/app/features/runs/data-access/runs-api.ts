import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import { PagedResult } from '../../robots/data-access/robot.models';
import { CleaningRunDetail, CleaningRunSummary, StartCleaningRunRequest } from './run.models';

@Injectable({ providedIn: 'root' })
export class RunsApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(API_BASE_URL)}/api/v1/runs`;

  getRuns(page = 1, pageSize = 25): Observable<PagedResult<CleaningRunSummary>> {
    const params = new HttpParams().set('page', page).set('pageSize', pageSize);
    return this.http.get<PagedResult<CleaningRunSummary>>(this.baseUrl, { params });
  }

  getRun(id: string): Observable<CleaningRunDetail> {
    return this.http.get<CleaningRunDetail>(`${this.baseUrl}/${id}`);
  }

  startRun(req: StartCleaningRunRequest): Observable<CleaningRunDetail> {
    return this.http.post<CleaningRunDetail>(this.baseUrl, req);
  }

  stopRun(id: string): Observable<CleaningRunDetail> {
    return this.http.post<CleaningRunDetail>(`${this.baseUrl}/${id}/stop`, {});
  }
}
