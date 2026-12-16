import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { tap, finalize, shareReplay } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api.model';
import { AuthService } from '../../core/services/auth.service';
import { SocketService } from '../../core/services/socket.service';

const MENU_CACHE_TTL_MS = 60_000;

/**
 * Matches menu items using case-insensitive multi-word substring checks on name and description.
 */
export function matchesMenuSearch(item: { name?: string; description?: string }, rawQuery?: string | null): boolean {
  const trimmed = (rawQuery || '').trim().toLowerCase();
  if (!trimmed) return true;
  const haystack = `${item.name || ''} ${item.description || ''}`.toLowerCase();
  return trimmed.split(/\s+/).every(term => haystack.includes(term));
}

@Injectable({ providedIn: 'root' })
export class MenuService {
  private catUrl = `${environment.apiUrl}/menu/categories`;
  private itemUrl = `${environment.apiUrl}/menu/items`;

  private categoriesCache: { branchId: string; ts: number; data: ApiResponse<unknown[]> } | null = null;
  private categoriesInFlight: { branchId: string; obs$: Observable<ApiResponse<unknown[]>> } | null = null;

  private itemsCache: { branchId: string; key: string; ts: number; data: ApiResponse<unknown[]> } | null = null;
  private itemsInFlight: { branchId: string; key: string; obs$: Observable<ApiResponse<unknown[]>> } | null = null;

  constructor(
    private http: HttpClient,
    private auth: AuthService,
    private socketService: SocketService,
  ) {
    this.auth.activeBranchId$.subscribe(() => this.invalidateCache());
    this.socketService.onMenuItemAvailabilityChanged().subscribe(() => this.invalidateItemsCache());
  }

  private getBranchKey(): string {
    return this.auth.getActiveBranchId() || 'default';
  }

  invalidateCache(): void {
    this.categoriesCache = null;
    this.categoriesInFlight = null;
    this.invalidateItemsCache();
  }

  private invalidateItemsCache(): void {
    this.itemsCache = null;
    this.itemsInFlight = null;
  }

  // Categories
  getCategories(): Observable<ApiResponse<unknown[]>> {
    const branchId = this.getBranchKey();
    const now = Date.now();
    if (this.categoriesCache && this.categoriesCache.branchId === branchId && (now - this.categoriesCache.ts) < MENU_CACHE_TTL_MS) {
      return of(this.categoriesCache.data);
    }
    if (this.categoriesInFlight && this.categoriesInFlight.branchId === branchId) {
      return this.categoriesInFlight.obs$;
    }
    const obs$ = this.http.get<ApiResponse<unknown[]>>(this.catUrl).pipe(
      tap(res => {
        if (this.getBranchKey() === branchId) {
          this.categoriesCache = { branchId, ts: Date.now(), data: res };
        }
      }),
      finalize(() => {
        if (this.categoriesInFlight?.obs$ === obs$) this.categoriesInFlight = null;
      }),
      shareReplay(1),
    );
    this.categoriesInFlight = { branchId, obs$ };
    return obs$;
  }

  createCategory(d: unknown): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(this.catUrl, d).pipe(tap(() => this.invalidateCache()));
  }

  updateCategory(id: string, d: unknown): Observable<ApiResponse<unknown>> {
    return this.http.put<ApiResponse<unknown>>(`${this.catUrl}/${id}`, d).pipe(tap(() => this.invalidateCache()));
  }

  deleteCategory(id: string): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.catUrl}/${id}`).pipe(tap(() => this.invalidateCache()));
  }

  // Items
  getItems(params?: Record<string, string>): Observable<ApiResponse<unknown[]>> {
    const key = params ? JSON.stringify(Object.keys(params).sort().map(k => [k, params[k]])) : '';
    const paramKeys = params ? Object.keys(params) : [];
    const isCacheableList = paramKeys.length === 0 || (
      paramKeys.length === 1 && params?.['pageSize'] === '500'
    );
    if (!isCacheableList) {
      return this.http.get<ApiResponse<unknown[]>>(this.itemUrl, { params });
    }

    const branchId = this.getBranchKey();
    const now = Date.now();
    if (
      this.itemsCache &&
      this.itemsCache.branchId === branchId &&
      this.itemsCache.key === key &&
      (now - this.itemsCache.ts) < MENU_CACHE_TTL_MS
    ) {
      return of(this.itemsCache.data);
    }
    if (this.itemsInFlight && this.itemsInFlight.branchId === branchId && this.itemsInFlight.key === key) {
      return this.itemsInFlight.obs$;
    }

    const obs$ = this.http.get<ApiResponse<unknown[]>>(this.itemUrl, { params }).pipe(
      tap(res => {
        if (this.getBranchKey() === branchId) {
          this.itemsCache = { branchId, key, ts: Date.now(), data: res };
        }
      }),
      finalize(() => {
        if (this.itemsInFlight?.obs$ === obs$) this.itemsInFlight = null;
      }),
      shareReplay(1),
    );
    this.itemsInFlight = { branchId, key, obs$ };
    return obs$;
  }

  createItem(d: unknown): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(this.itemUrl, d).pipe(tap(() => this.invalidateItemsCache()));
  }

  updateItem(id: string, d: unknown): Observable<ApiResponse<unknown>> {
    return this.http.put<ApiResponse<unknown>>(`${this.itemUrl}/${id}`, d).pipe(tap(() => this.invalidateItemsCache()));
  }

  toggleAvailability(id: string): Observable<ApiResponse<unknown>> {
    return this.http.patch<ApiResponse<unknown>>(`${this.itemUrl}/${id}/availability`, {}).pipe(tap(() => this.invalidateItemsCache()));
  }

  deleteItem(id: string): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.itemUrl}/${id}`).pipe(tap(() => this.invalidateItemsCache()));
  }

  uploadImage(file: File): Observable<ApiResponse<{ imageUrl: string }>> {
    const fd = new FormData(); fd.append('image', file);
    return this.http.post<ApiResponse<{ imageUrl: string }>>(`${this.itemUrl}/upload-image`, fd);
  }
}
