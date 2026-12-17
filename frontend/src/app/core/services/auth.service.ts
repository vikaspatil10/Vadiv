import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { catchError, finalize, map, shareReplay, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { User, AuthResponse, Branch } from '../models/user.model';
import { ApiResponse } from '../models/api.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly apiUrl = `${environment.apiUrl}/auth`;
  private readonly branchesUrl = `${environment.apiUrl}/branches`;
  private readonly accessTokenKey = 'accessToken';
  private readonly userKey = 'currentUser';
  private readonly activeBranchKey = 'activeBranchId';

  private accessToken: string | null = null;
  private refreshInFlight$: Observable<ApiResponse<{ accessToken: string }>> | null = null;

  private readonly currentUserSubject = new BehaviorSubject<User | null>(null);
  private readonly activeBranchIdSubject = new BehaviorSubject<string | null>(null);
  private readonly branchesSubject = new BehaviorSubject<Branch[]>([]);

  /** Angular 21 Signals for reactive state & fine-grained updates */
  readonly currentUser = signal<User | null>(null);
  readonly activeBranchId = signal<string | null>(null);
  readonly branches = signal<Branch[]>([]);
  readonly isSuperAdminSignal = computed(() => this.currentUser()?.role === 'super_admin');
  readonly activeBranchName = computed(() => {
    const user = this.currentUser();
    if (!user) return '';
    if (user.role !== 'super_admin') {
      return user.branch ? `${user.branch.name} (${user.branch.code})` : '';
    }
    const id = this.activeBranchId();
    const found = this.branches().find(b => b._id === id);
    return found ? `${found.name} (${found.code})` : 'Select Branch';
  });

  readonly currentUser$ = this.currentUserSubject.asObservable();
  readonly activeBranchId$ = this.activeBranchIdSubject.asObservable();
  readonly branches$ = this.branchesSubject.asObservable();

  constructor() {
    this.accessToken = localStorage.getItem(this.accessTokenKey);

    const storedUser = localStorage.getItem(this.userKey);
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser) as User;
        this.setCurrentUserState(parsed);
        this.syncBranchFromUser(parsed);
      } catch {
        this.clearSession();
      }
    } else if (this.accessToken) {
      this.restoreUserFromToken(this.accessToken);
    }
  }

  get token(): string | null { return this.accessToken; }

  private setCurrentUserState(user: User | null): void {
    this.currentUser.set(user);
    this.currentUserSubject.next(user);
  }

  private setActiveBranchState(branchId: string | null): void {
    this.activeBranchId.set(branchId);
    this.activeBranchIdSubject.next(branchId);
  }

  private setBranchesState(branches: Branch[]): void {
    this.branches.set(branches);
    this.branchesSubject.next(branches);
  }

  isSuperAdmin(): boolean {
    return this.currentUser()?.role === 'super_admin';
  }

  getActiveBranchId(): string | null {
    return this.activeBranchId();
  }

  getActiveBranchName(): string {
    return this.activeBranchName();
  }

  setActiveBranch(branchId: string | null): void {
    if (!this.isSuperAdmin()) return;
    if (branchId) {
      localStorage.setItem(this.activeBranchKey, branchId);
    } else {
      localStorage.removeItem(this.activeBranchKey);
    }
    this.setActiveBranchState(branchId);
  }

  loadBranches(): Observable<Branch[]> {
    if (!this.isSuperAdmin()) return of([]);
    return this.http.get<ApiResponse<Branch[]>>(this.branchesUrl).pipe(
      map(res => res.data || []),
      tap(branches => {
        this.setBranchesState(branches);
        const current = this.activeBranchId();
        const activeBranches = branches.filter(b => b.isActive);
        const validCurrent = branches.find(b => b._id === current && b.isActive);
        if (validCurrent) {
          this.setActiveBranch(validCurrent._id);
        } else if (activeBranches.length > 0) {
          this.setActiveBranch(activeBranches[0]._id);
        } else if (branches.length > 0) {
          this.setActiveBranch(branches[0]._id);
        } else {
          this.setActiveBranch(null);
        }
      }),
      catchError(() => of([])),
    );
  }

  login(email: string, password: string): Observable<ApiResponse<AuthResponse>> {
    return this.http.post<ApiResponse<AuthResponse>>(`${this.apiUrl}/login`, { email, password }).pipe(
      tap(res => {
        this.accessToken = res.data.accessToken;
        this.setCurrentUserState(res.data.user);
        localStorage.setItem(this.accessTokenKey, res.data.accessToken);
        localStorage.setItem(this.userKey, JSON.stringify(res.data.user));
        localStorage.setItem('refreshToken', res.data.refreshToken);
        this.syncBranchFromUser(res.data.user);
      }),
    );
  }

  refresh(): Observable<ApiResponse<{ accessToken: string }>> {
    if (this.refreshInFlight$) return this.refreshInFlight$;

    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) return throwError(() => new Error('No refresh token'));

    this.refreshInFlight$ = this.http.post<ApiResponse<{ accessToken: string }>>(`${this.apiUrl}/refresh`, { refreshToken }).pipe(
      tap(res => {
        this.accessToken = res.data.accessToken;
        this.restoreUserFromToken(res.data.accessToken);
        localStorage.setItem(this.accessTokenKey, res.data.accessToken);
      }),
      finalize(() => { this.refreshInFlight$ = null; }),
      shareReplay(1),
    );
    return this.refreshInFlight$;
  }

  restoreSession(): Observable<boolean> {
    if (this.isLoggedIn()) return of(true);
    if (!localStorage.getItem('refreshToken')) return of(false);

    return this.refresh().pipe(
      map(() => true),
      catchError(() => {
        this.clearSession();
        return of(false);
      }),
    );
  }

  logout(): void {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      this.http.post(`${this.apiUrl}/logout`, { refreshToken }).pipe(catchError(() => of(null))).subscribe();
    }
    this.clearSession();
    this.router.navigate(['/auth/login']);
  }

  changePassword(currentPassword: string, newPassword: string): Observable<ApiResponse<null>> {
    return this.http.post<ApiResponse<null>>(`${this.apiUrl}/change-password`, { currentPassword, newPassword });
  }

  getCurrentUser(): User | null { return this.currentUser(); }

  isLoggedIn(): boolean {
    return !!this.accessToken && !this.isTokenExpired(this.accessToken);
  }

  private decodeJwtPayload(token: string): Record<string, any> | null {
    try {
      const parts = token.split('.');
      if (parts.length < 2) return null;
      const payloadPart = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(atob(payloadPart.padEnd(Math.ceil(payloadPart.length / 4) * 4, '=')));
    } catch {
      return null;
    }
  }

  private isTokenExpired(token: string): boolean {
    const payload = this.decodeJwtPayload(token);
    if (!payload) return true;
    if (typeof payload['exp'] !== 'number') return false;
    return payload['exp'] * 1000 <= Date.now() + 5000;
  }

  private syncBranchFromUser(user: User): void {
    if (user.role === 'super_admin') {
      const saved = localStorage.getItem(this.activeBranchKey);
      this.setActiveBranchState(saved || null);
    } else {
      const branchId = user.branchId || user.branch?.id || null;
      this.setActiveBranchState(branchId);
    }
  }

  private restoreUserFromToken(token: string): void {
    if (this.currentUser()) return;
    const payload = this.decodeJwtPayload(token);
    if (!payload) {
      this.clearSession();
      return;
    }
    const user: User = {
      id: payload['id'],
      name: '',
      email: '',
      role: payload['role'],
      permissions: payload['permissions'],
      branchId: payload['branchId'] || null,
    };
    this.setCurrentUserState(user);
    localStorage.setItem(this.userKey, JSON.stringify(user));
    this.syncBranchFromUser(user);
  }

  private clearSession(): void {
    this.accessToken = null;
    this.setCurrentUserState(null);
    this.setActiveBranchState(null);
    this.setBranchesState([]);
    localStorage.removeItem(this.accessTokenKey);
    localStorage.removeItem(this.userKey);
    localStorage.removeItem('refreshToken');
    localStorage.removeItem(this.activeBranchKey);
  }
}
