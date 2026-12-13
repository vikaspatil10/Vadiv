import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api.model';

@Injectable({ providedIn: 'root' })
export class BillingService {
  private url = `${environment.apiUrl}/billing/bills`;
  constructor(private http: HttpClient) {}

  generateBill(data: unknown): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(this.url, data);
  }
  updateDiscount(id: string, data: { discountType: string; discountValue: number }): Observable<ApiResponse<unknown>> {
    return this.http.patch<ApiResponse<unknown>>(`${this.url}/${id}/discount`, data);
  }
  getBill(id: string): Observable<ApiResponse<unknown>> {
    return this.http.get<ApiResponse<unknown>>(`${this.url}/${id}`);
  }
  getBillByOrderId(orderId: string): Observable<ApiResponse<unknown>> {
    return this.http.get<ApiResponse<unknown>>(`${environment.apiUrl}/billing/bills/by-order/${orderId}`);
  }
  recordPayment(id: string, transactions: unknown[]): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.url}/${id}/pay`, { transactions });
  }
  cancelBill(id: string, reason: string): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.url}/${id}`, { body: { reason } });
  }
  refundBill(id: string, data: unknown): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.url}/${id}/refund`, data);
  }
  getReceipt(id: string): Observable<ApiResponse<unknown>> {
    return this.http.get<ApiResponse<unknown>>(`${this.url}/${id}/receipt`);
  }
}
