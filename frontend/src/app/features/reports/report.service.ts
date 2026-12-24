import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api.model';

@Injectable({ providedIn: 'root' })
export class ReportService {
  private url = `${environment.apiUrl}/reports`;
  constructor(private http: HttpClient) {}

  getSalesSummary(p: Record<string, string>): Observable<ApiResponse<unknown>> { return this.http.get<ApiResponse<unknown>>(`${this.url}/sales-summary`, { params: p }); }
  getItemSales(p: Record<string, string>): Observable<ApiResponse<unknown[]>> { return this.http.get<ApiResponse<unknown[]>>(`${this.url}/item-sales`, { params: p }); }
  getPaymentMethods(p: Record<string, string>): Observable<ApiResponse<unknown[]>> { return this.http.get<ApiResponse<unknown[]>>(`${this.url}/payment-methods`, { params: p }); }
  getCancelledOrders(p: Record<string, string>): Observable<ApiResponse<unknown[]>> { return this.http.get<ApiResponse<unknown[]>>(`${this.url}/cancelled-orders`, { params: p }); }
  getTaxReport(p: Record<string, string>): Observable<ApiResponse<unknown[]>> { return this.http.get<ApiResponse<unknown[]>>(`${this.url}/tax`, { params: p }); }
  getExceptions(p: Record<string, string>): Observable<ApiResponse<unknown[]>> { return this.http.get<ApiResponse<unknown[]>>(`${this.url}/exceptions`, { params: p }); }

  exportReport(params: Record<string, string>): Observable<Blob> {
    return this.http.get(`${this.url}/export`, { params, responseType: 'blob' });
  }
}
