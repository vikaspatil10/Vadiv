import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { User, AuthResponse, Branch } from '../models/user.model';
import { ApiResponse } from '../models/api.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly apiUrl = `${environment.apiUrl}/auth`;
  private readonly branchesUrl = `${environment.apiUrl}/branches`;
  private readonly accessTokenKey = 'accessToken';
  private readonly userKey = 'currentUser';
  private readonly activeBranchKey = 'activeBranchId';
  private accessToken: string | null = null;
  private currentUserSubject = new BehaviorSubject<User | null>(null);
  private activeBranchIdSubject = new BehaviorSubject<string | null>(null);
  private branchesSubject = new BehaviorSubject<Branch[]>([]);

  currentUser$ = this.currentUserSubject.asObservable();
  activeBranchId$ = this.activeBranchIdSubject.asObservable();
  branches$ = this.branchesSubject.asObservable();

  constructor(private http: HttpClient, private router: Router) {
    this.accessToken = localStorage.getItem(this.accessTokenKey);

    const storedUser = localStorage.getItem(this.userKey);
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser) as User;
        this.currentUserSubject.next(parsed);
        this.syncBranchFromUser(parsed);
      } catch {
        this.clearSession();
      }
    } else if (this.accessToken) {
      this.restoreUserFromToken(this.accessToken);
    }
  }

  get token(): string | null { return this.accessToken; }

  isSuperAdmin(): boolean {
    return this.currentUserSubject.value?.role === 'super_admin';
  }

  getActiveBranchId(): string | null {
    return this.activeBranchIdSubject.value;
  }

  getActiveBranchName(): string {
    const user = this.currentUserSubject.value;
    if (!user) return '';
    if (user.role !== 'super_admin') {
      return user.branch ? `${user.branch.name} (${user.branch.code})` : '';
    }
    const id = this.activeBranchIdSubject.value;
    const found = this.branchesSubject.value.find(b => b._id === id);
    return found ? `${found.name} (${found.code})` : 'Select Branch';
  }

  setActiveBranch(branchId: string | null): void {
    if (!this.isSuperAdmin()) return;
    if (branchId) {
      localStorage.setItem(this.activeBranchKey, branchId);
    } else {
      localStorage.removeItem(this.activeBranchKey);
    }
    this.activeBranchIdSubject.next(branchId);
  }

  loadBranches(): Observable<Branch[]> {
    if (!this.isSuperAdmin()) return of([]);
    return this.http.get<ApiResponse<Branch[]>>(this.branchesUrl).pipe(
      map(res => res.data || []),
      tap(branches => {
        this.branchesSubject.next(branches);
        const current = this.activeBranchIdSubject.value;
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
      catchError(() => of([]))
    );
  }

  login(email: string, password: string): Observable<ApiResponse<AuthResponse>> {
    return this.http.post<ApiResponse<AuthResponse>>(`${this.apiUrl}/login`, { email, password }).pipe(
      tap(res => {
        this.accessToken = res.data.accessToken;
        this.currentUserSubject.next(res.data.user);
        localStorage.setItem(this.accessTokenKey, res.data.accessToken);
        localStorage.setItem(this.userKey, JSON.stringify(res.data.user));
        localStorage.setItem('refreshToken', res.data.refreshToken);
        this.syncBranchFromUser(res.data.user);
      })
    );
  }

  refresh(): Observable<ApiResponse<{ accessToken: string }>> {
    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) return throwError(() => new Error('No refresh token'));
    return this.http.post<ApiResponse<{ accessToken: string }>>(`${this.apiUrl}/refresh`, { refreshToken }).pipe(
      tap(res => {
        this.accessToken = res.data.accessToken;
        this.restoreUserFromToken(res.data.accessToken);
        localStorage.setItem(this.accessTokenKey, res.data.accessToken);
      })
    );
  }

  restoreSession(): Observable<boolean> {
    if (this.accessToken) return of(true);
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
      this.http.post(`${this.apiUrl}/logout`, { refreshToken }).subscribe();
    }
    this.clearSession();
    this.router.navigate(['/auth/login']);
  }

  changePassword(currentPassword: string, newPassword: string): Observable<ApiResponse<null>> {
    return this.http.post<ApiResponse<null>>(`${this.apiUrl}/change-password`, { currentPassword, newPassword });
  }

  getCurrentUser(): User | null { return this.currentUserSubject.value; }

  isLoggedIn(): boolean { return !!this.accessToken; }

  private syncBranchFromUser(user: User): void {
    if (user.role === 'super_admin') {
      const saved = localStorage.getItem(this.activeBranchKey);
      this.activeBranchIdSubject.next(saved || null);
    } else {
      const branchId = user.branchId || user.branch?.id || null;
      this.activeBranchIdSubject.next(branchId);
    }
  }

  private restoreUserFromToken(token: string): void {
    if (this.currentUserSubject.value) return;
    try {
      const payloadPart = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(payloadPart.padEnd(Math.ceil(payloadPart.length / 4) * 4, '=')));
      const user: User = {
        id: payload.id,
        name: '',
        email: '',
        role: payload.role,
        permissions: payload.permissions,
        branchId: payload.branchId || null,
      };
      this.currentUserSubject.next(user);
      localStorage.setItem(this.userKey, JSON.stringify(user));
      this.syncBranchFromUser(user);
    } catch {
      this.clearSession();
    }
  }

  private clearSession(): void {
    this.accessToken = null;
    this.currentUserSubject.next(null);
    this.activeBranchIdSubject.next(null);
    this.branchesSubject.next([]);
    localStorage.removeItem(this.accessTokenKey);
    localStorage.removeItem(this.userKey);
    localStorage.removeItem('refreshToken');
    localStorage.removeItem(this.activeBranchKey);
  }
}
