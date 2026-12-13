import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api.model';

@Injectable({ providedIn: 'root' })
export class UserService {
  private url = `${environment.apiUrl}/users`;
  constructor(private http: HttpClient) {}

  getUsers(params?: Record<string, string>): Observable<ApiResponse<unknown[]>> {
    return this.http.get<ApiResponse<unknown[]>>(this.url, { params });
  }
  getRoles(): Observable<ApiResponse<Array<{ _id: string; name: string }>>> {
    return this.http.get<ApiResponse<Array<{ _id: string; name: string }>>>(`${this.url}/roles`);
  }
  getUser(id: string): Observable<ApiResponse<unknown>> {
    return this.http.get<ApiResponse<unknown>>(`${this.url}/${id}`);
  }
  createUser(data: unknown): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(this.url, data);
  }
  updateUser(id: string, data: unknown): Observable<ApiResponse<unknown>> {
    return this.http.put<ApiResponse<unknown>>(`${this.url}/${id}`, data);
  }
  resetPassword(id: string, data: { password: string }): Observable<ApiResponse<null>> {
    return this.http.post<ApiResponse<null>>(`${this.url}/${id}/password-reset`, data);
  }
  deactivateUser(id: string): Observable<ApiResponse<unknown>> {
    return this.http.patch<ApiResponse<unknown>>(`${this.url}/${id}/deactivate`, {});
  }
  deleteUser(id: string): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.url}/${id}`);
  }
}
