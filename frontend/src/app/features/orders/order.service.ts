import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api.model';

@Injectable({ providedIn: 'root' })
export class OrderService {
  private url = `${environment.apiUrl}/orders`;
  constructor(private http: HttpClient) {}

  getOrders(params?: Record<string, string>, silent = false): Observable<ApiResponse<unknown[]>> {
    return this.http.get<ApiResponse<unknown[]>>(this.url, {
      params,
      ...(silent ? { headers: { 'X-Silent-Loader': '1' } } : {}),
    });
  }
  getOrder(id: string): Observable<ApiResponse<unknown>> {
    return this.http.get<ApiResponse<unknown>>(`${this.url}/${id}`);
  }
  createOrder(data: unknown): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(this.url, data);
  }
  updateStatus(id: string, status: string, reason?: string): Observable<ApiResponse<unknown>> {
    return this.http.patch<ApiResponse<unknown>>(`${this.url}/${id}/status`, { status, reason });
  }
  addItems(id: string, items: unknown[]): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.url}/${id}/items`, { items });
  }
  updateItem(orderId: string, itemId: string, quantity: number): Observable<ApiResponse<unknown>> {
    return this.http.patch<ApiResponse<unknown>>(`${this.url}/${orderId}/items/${itemId}`, { quantity });
  }
  cancelItem(orderId: string, itemId: string): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.url}/${orderId}/items/${itemId}`);
  }
  splitOrder(id: string, itemIds: string[]): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.url}/${id}/split`, { itemIds });
  }
  cancelOrder(id: string, reason: string): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.url}/${id}`, { body: { reason } });
  }
}
