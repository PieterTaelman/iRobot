import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import { CreateScheduleRequest, Schedule, UpdateScheduleRequest } from './schedule.models';

@Injectable({ providedIn: 'root' })
export class SchedulesApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(API_BASE_URL)}/api/v1/schedules`;

  getSchedules(robotId?: string): Observable<Schedule[]> {
    const params = robotId ? new HttpParams().set('robotId', robotId) : undefined;
    return this.http.get<Schedule[]>(this.baseUrl, { params });
  }

  createSchedule(req: CreateScheduleRequest): Observable<Schedule> {
    return this.http.post<Schedule>(this.baseUrl, req);
  }

  updateSchedule(id: string, req: UpdateScheduleRequest): Observable<Schedule> {
    return this.http.put<Schedule>(`${this.baseUrl}/${id}`, req);
  }

  deleteSchedule(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
