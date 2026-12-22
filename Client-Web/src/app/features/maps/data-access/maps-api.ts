import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import {
  MapDetail,
  MapSummary,
  UpsertChannelRequest,
  UpsertNoGoZoneRequest,
  UpsertWorkAreaRequest,
} from './map.models';

@Injectable({ providedIn: 'root' })
export class MapsApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(API_BASE_URL)}/api/v1/maps`;

  getMaps(robotId?: string): Observable<MapSummary[]> {
    const params = robotId ? new HttpParams().set('robotId', robotId) : undefined;
    return this.http.get<MapSummary[]>(this.baseUrl, { params });
  }

  getMap(id: string): Observable<MapDetail> {
    return this.http.get<MapDetail>(`${this.baseUrl}/${id}`);
  }

  createMap(robotId: string, name: string): Observable<MapDetail> {
    return this.http.post<MapDetail>(this.baseUrl, { robotId, name });
  }

  deleteMap(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  addWorkArea(mapId: string, req: UpsertWorkAreaRequest): Observable<MapDetail> {
    return this.http.post<MapDetail>(`${this.baseUrl}/${mapId}/work-areas`, req);
  }

  deleteWorkArea(mapId: string, areaId: string): Observable<MapDetail> {
    return this.http.delete<MapDetail>(`${this.baseUrl}/${mapId}/work-areas/${areaId}`);
  }

  addNoGoZone(mapId: string, req: UpsertNoGoZoneRequest): Observable<MapDetail> {
    return this.http.post<MapDetail>(`${this.baseUrl}/${mapId}/no-go-zones`, req);
  }

  deleteNoGoZone(mapId: string, zoneId: string): Observable<MapDetail> {
    return this.http.delete<MapDetail>(`${this.baseUrl}/${mapId}/no-go-zones/${zoneId}`);
  }

  addChannel(mapId: string, req: UpsertChannelRequest): Observable<MapDetail> {
    return this.http.post<MapDetail>(`${this.baseUrl}/${mapId}/channels`, req);
  }

  deleteChannel(mapId: string, channelId: string): Observable<MapDetail> {
    return this.http.delete<MapDetail>(`${this.baseUrl}/${mapId}/channels/${channelId}`);
  }
}
