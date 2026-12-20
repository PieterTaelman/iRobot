import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import {
  PagedResult,
  RegisterRobotRequest,
  RegisterRobotResponse,
  Robot,
  RobotGridQuery,
  RotateRobotApiKeyResponse,
  UpdateRobotRequest,
} from './robot.models';

@Injectable({ providedIn: 'root' })
export class RobotsApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(API_BASE_URL)}/api/v1/robots`;

  getRobots(query: RobotGridQuery = {}): Observable<PagedResult<Robot>> {
    let params = new HttpParams();
    if (query.page !== undefined) {
      params = params.set('page', query.page);
    }
    if (query.pageSize !== undefined) {
      params = params.set('pageSize', query.pageSize);
    }
    if (query.search) {
      params = params.set('search', query.search);
    }
    if (query.sortBy) {
      params = params.set('sortBy', query.sortBy);
    }
    if (query.sortDescending !== undefined) {
      params = params.set('sortDescending', query.sortDescending);
    }
    return this.http.get<PagedResult<Robot>>(this.baseUrl, { params });
  }

  getRobot(id: string): Observable<Robot> {
    return this.http.get<Robot>(`${this.baseUrl}/${id}`);
  }

  registerRobot(request: RegisterRobotRequest): Observable<RegisterRobotResponse> {
    return this.http.post<RegisterRobotResponse>(this.baseUrl, request);
  }

  updateRobot(id: string, request: UpdateRobotRequest): Observable<Robot> {
    return this.http.put<Robot>(`${this.baseUrl}/${id}`, request);
  }

  rotateApiKey(id: string): Observable<RotateRobotApiKeyResponse> {
    return this.http.post<RotateRobotApiKeyResponse>(`${this.baseUrl}/${id}/rotate-api-key`, {});
  }

  deleteRobot(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
