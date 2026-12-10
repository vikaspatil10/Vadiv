import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { User, AuthResponse } from '../models/user.model';
import { ApiResponse } from '../models/api.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly apiUrl = `${environment.apiUrl}/auth`;
  private readonly accessTokenKey = 'accessToken';
  private readonly userKey = 'currentUser';
  private accessToken: string | null = null;
  private currentUserSubject = new BehaviorSubject<User | null>(null);

  currentUser$ = this.currentUserSubject.asObservable();

  constructor(private http: HttpClient, private router: Router) {
    this.accessToken = localStorage.getItem(this.accessTokenKey);

    const storedUser = localStorage.getItem(this.userKey);
    if (storedUser) {
      try {
        this.currentUserSubject.next(JSON.parse(storedUser) as User);
      } catch {
        this.clearSession();
      }
    } else if (this.accessToken) {
      this.restoreUserFromToken(this.accessToken);
    }
  }

  get token(): string | null { return this.accessToken; }

  login(email: string, password: string): Observable<ApiResponse<AuthResponse>> {
    return this.http.post<ApiResponse<AuthResponse>>(`${this.apiUrl}/login`, { email, password }).pipe(
      tap(res => {
        this.accessToken = res.data.accessToken;
        this.currentUserSubject.next(res.data.user);
        localStorage.setItem(this.accessTokenKey, res.data.accessToken);
        localStorage.setItem(this.userKey, JSON.stringify(res.data.user));
        localStorage.setItem('refreshToken', res.data.refreshToken);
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

  getCurrentUser(): User | null { return this.currentUserSubject.value; }

  isLoggedIn(): boolean { return !!this.accessToken; }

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
      };
      this.currentUserSubject.next(user);
      localStorage.setItem(this.userKey, JSON.stringify(user));
    } catch {
      this.clearSession();
    }
  }

  private clearSession(): void {
    this.accessToken = null;
    this.currentUserSubject.next(null);
    localStorage.removeItem(this.accessTokenKey);
    localStorage.removeItem(this.userKey);
    localStorage.removeItem('refreshToken');
  }
}
