import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api.model';

export interface Setting {
  key: string;
  value: any;
  description?: string;
  updatedAt?: string;
}

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private url = `${environment.apiUrl}/settings`;

  constructor(private http: HttpClient) {}

  /** GET /api/v1/settings — returns all settings */
  getAll(): Observable<ApiResponse<Setting[]>> {
    return this.http.get<ApiResponse<Setting[]>>(this.url);
  }

  /** PUT /api/v1/settings/:key — update a single setting by key */
  update(key: string, value: any): Observable<ApiResponse<Setting>> {
    return this.http.put<ApiResponse<Setting>>(`${this.url}/${key}`, { value });
  }
}
