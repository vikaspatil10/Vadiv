import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api.model';
import { Branch } from '../../core/models/user.model';

@Injectable({ providedIn: 'root' })
export class BranchService {
  private url = `${environment.apiUrl}/branches`;

  constructor(private http: HttpClient) {}

  getBranches(): Observable<ApiResponse<Branch[]>> {
    return this.http.get<ApiResponse<Branch[]>>(this.url);
  }

  createBranch(data: unknown): Observable<ApiResponse<Branch>> {
    return this.http.post<ApiResponse<Branch>>(this.url, data);
  }

  updateBranch(id: string, data: unknown): Observable<ApiResponse<Branch>> {
    return this.http.put<ApiResponse<Branch>>(`${this.url}/${id}`, data);
  }

  deleteBranch(id: string): Observable<ApiResponse<Branch>> {
    return this.http.delete<ApiResponse<Branch>>(`${this.url}/${id}`);
  }
}
