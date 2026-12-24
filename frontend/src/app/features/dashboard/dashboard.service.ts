import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api.model';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private url = `${environment.apiUrl}/dashboard`;
  constructor(private http: HttpClient) {}

  getSummary(silent = false): Observable<ApiResponse<unknown>> {
    return this.http.get<ApiResponse<unknown>>(
      `${this.url}/summary`,
      silent ? { headers: { 'X-Silent-Loader': '1' } } : undefined,
    );
  }
  getRevenueTrend(params?: Record<string, string>): Observable<ApiResponse<unknown[]>> {
    return this.http.get<ApiResponse<unknown[]>>(`${this.url}/revenue-trend`, params ? { params } : undefined);
  }
  getWaiterPerformance(params?: Record<string, string>): Observable<ApiResponse<unknown[]>> {
    return this.http.get<ApiResponse<unknown[]>>(`${this.url}/waiter-performance`, params ? { params } : undefined);
  }
  getKitchenEfficiency(): Observable<ApiResponse<unknown[]>> { return this.http.get<ApiResponse<unknown[]>>(`${this.url}/kitchen-efficiency`); }
}
