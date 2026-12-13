import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api.model';

@Injectable({ providedIn: 'root' })
export class TableService {
  private url = `${environment.apiUrl}/tables`;
  constructor(private http: HttpClient) {}

  getTables(params?: Record<string, string>, silent = false): Observable<ApiResponse<unknown[]>> {
    return this.http.get<ApiResponse<unknown[]>>(this.url, {
      params,
      ...(silent ? { headers: { 'X-Silent-Loader': '1' } } : {}),
    });
  }
  getTable(id: string): Observable<ApiResponse<unknown>> {
    return this.http.get<ApiResponse<unknown>>(`${this.url}/${id}`);
  }
  createTable(data: unknown): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(this.url, data);
  }
  updateTable(id: string, data: unknown): Observable<ApiResponse<unknown>> {
    return this.http.put<ApiResponse<unknown>>(`${this.url}/${id}`, data);
  }
  deleteTable(id: string): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.url}/${id}`);
  }
}
