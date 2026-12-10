import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api.model';

@Injectable({ providedIn: 'root' })
export class MenuService {
  private catUrl = `${environment.apiUrl}/menu/categories`;
  private itemUrl = `${environment.apiUrl}/menu/items`;
  constructor(private http: HttpClient) {}

  // Categories
  getCategories(): Observable<ApiResponse<unknown[]>> { return this.http.get<ApiResponse<unknown[]>>(this.catUrl); }
  createCategory(d: unknown): Observable<ApiResponse<unknown>> { return this.http.post<ApiResponse<unknown>>(this.catUrl, d); }
  updateCategory(id: string, d: unknown): Observable<ApiResponse<unknown>> { return this.http.put<ApiResponse<unknown>>(`${this.catUrl}/${id}`, d); }
  deleteCategory(id: string): Observable<ApiResponse<unknown>> { return this.http.delete<ApiResponse<unknown>>(`${this.catUrl}/${id}`); }

  // Items
  getItems(params?: Record<string, string>): Observable<ApiResponse<unknown[]>> { return this.http.get<ApiResponse<unknown[]>>(this.itemUrl, { params }); }
  createItem(d: unknown): Observable<ApiResponse<unknown>> { return this.http.post<ApiResponse<unknown>>(this.itemUrl, d); }
  updateItem(id: string, d: unknown): Observable<ApiResponse<unknown>> { return this.http.put<ApiResponse<unknown>>(`${this.itemUrl}/${id}`, d); }
  toggleAvailability(id: string): Observable<ApiResponse<unknown>> { return this.http.patch<ApiResponse<unknown>>(`${this.itemUrl}/${id}/availability`, {}); }
  deleteItem(id: string): Observable<ApiResponse<unknown>> { return this.http.delete<ApiResponse<unknown>>(`${this.itemUrl}/${id}`); }
  uploadImage(file: File): Observable<ApiResponse<{ imageUrl: string }>> {
    const fd = new FormData(); fd.append('image', file);
    return this.http.post<ApiResponse<{ imageUrl: string }>>(`${this.itemUrl}/upload-image`, fd);
  }
}
