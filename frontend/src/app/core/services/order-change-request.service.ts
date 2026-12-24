import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api.model';

export interface OrderChangeRequest {
  _id: string;
  orderId: string;
  orderNumber: string;
  orderType: 'dine_in' | 'parcel';
  tableNumber?: string;
  requestType: 'update_quantity' | 'remove_item' | 'cancel_order';
  itemId?: string;
  itemName?: string;
  currentQuantity?: number;
  requestedQuantity?: number;
  reason: string;
  requestedByName?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

@Injectable({ providedIn: 'root' })
export class OrderChangeRequestService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/order-change-requests`;

  readonly pendingCount = signal(0);

  list(params?: { status?: string; orderId?: string }, silent = false): Observable<ApiResponse<OrderChangeRequest[]>> {
    const query: Record<string, string> = {};
    if (params?.status) query['status'] = params.status;
    if (params?.orderId) query['orderId'] = params.orderId;
    return this.http.get<ApiResponse<OrderChangeRequest[]>>(this.url, {
      params: query,
      ...(silent ? { headers: { 'X-Silent-Loader': '1' } } : {}),
    }).pipe(
      tap(res => {
        if ((!params?.status || params.status === 'pending') && !params?.orderId) {
          this.pendingCount.set((res.data || []).length);
        }
      }),
    );
  }

  refreshPendingCount(): void {
    this.list({ status: 'pending' }, true).subscribe({
      error: () => { /* ignore */ },
    });
  }

  create(
    orderId: string,
    payload: {
      requestType: 'update_quantity' | 'remove_item' | 'cancel_order';
      itemId?: string;
      requestedQuantity?: number;
      reason: string;
    },
  ): Observable<ApiResponse<OrderChangeRequest>> {
    return this.http.post<ApiResponse<OrderChangeRequest>>(`${this.url}/orders/${orderId}`, payload);
  }

  approve(requestId: string, reviewNote = ''): Observable<ApiResponse<{ request: OrderChangeRequest; order?: any }>> {
    return this.http.post<ApiResponse<{ request: OrderChangeRequest; order?: any }>>(
      `${this.url}/${requestId}/approve`,
      { reviewNote },
    );
  }

  reject(requestId: string, reviewNote = ''): Observable<ApiResponse<{ request: OrderChangeRequest }>> {
    return this.http.post<ApiResponse<{ request: OrderChangeRequest }>>(
      `${this.url}/${requestId}/reject`,
      { reviewNote },
    );
  }
}
