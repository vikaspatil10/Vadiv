import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { User, AuthResponse } from '../models/user.model';
import { ApiResponse } from '../models/api.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly apiUrl = `${environment.apiUrl}/auth`;
  private accessToken: string | null = null;
  private currentUserSubject = new BehaviorSubject<User | null>(null);

  currentUser$ = this.currentUserSubject.asObservable();

  constructor(private http: HttpClient, private router: Router) {}

  get token(): string | null { return this.accessToken; }

  login(email: string, password: string): Observable<ApiResponse<AuthResponse>> {
    return this.http.post<ApiResponse<AuthResponse>>(`${this.apiUrl}/login`, { email, password }).pipe(
      tap(res => {
        this.accessToken = res.data.accessToken;
        this.currentUserSubject.next(res.data.user);
        localStorage.setItem('refreshToken', res.data.refreshToken);
      })
    );
  }

  refresh(): Observable<ApiResponse<{ accessToken: string }>> {
    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) return throwError(() => new Error('No refresh token'));
    return this.http.post<ApiResponse<{ accessToken: string }>>(`${this.apiUrl}/refresh`, { refreshToken }).pipe(
      tap(res => { this.accessToken = res.data.accessToken; })
    );
  }

  logout(): void {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      this.http.post(`${this.apiUrl}/logout`, { refreshToken }).subscribe();
    }
    this.accessToken = null;
    this.currentUserSubject.next(null);
    localStorage.removeItem('refreshToken');
    this.router.navigate(['/auth/login']);
  }

  getCurrentUser(): User | null { return this.currentUserSubject.value; }

  isLoggedIn(): boolean { return !!this.accessToken; }
}
