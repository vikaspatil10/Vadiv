import { Injectable, Injector } from '@angular/core';
import { HttpRequest, HttpHandler, HttpEvent, HttpInterceptor, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError, BehaviorSubject } from 'rxjs';
import { catchError, filter, switchMap, take } from 'rxjs/operators';
import { AuthService } from '../services/auth.service';

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  private refreshing = false;
  private refreshSubject = new BehaviorSubject<string | null>(null);
  private authServiceRef?: AuthService;

  constructor(private injector: Injector) {}

  private get authService(): AuthService {
    if (!this.authServiceRef) {
      this.authServiceRef = this.injector.get(AuthService);
    }
    return this.authServiceRef;
  }

  private attachHeaders(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (this.authService.isSuperAdmin()) {
      const branchId = this.authService.getActiveBranchId();
      if (branchId) headers['X-Branch-Id'] = branchId;
    }
    return Object.keys(headers).length ? req.clone({ setHeaders: headers }) : req;
  }

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const authReq = this.attachHeaders(req, this.authService.token);

    return next.handle(authReq).pipe(
      catchError((err: HttpErrorResponse) => {
        if (err.status === 401 && !req.url.includes('/auth/')) {
          return this.handle401(req, next);
        }
        return throwError(() => err);
      })
    );
  }

  private handle401(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (this.refreshing) {
      return this.refreshSubject.pipe(
        filter(t => t !== null), take(1),
        switchMap(token => next.handle(this.attachHeaders(req, token)))
      );
    }

    this.refreshing = true;
    this.refreshSubject.next(null);

    return this.authService.refresh().pipe(
      switchMap(res => {
        this.refreshing = false;
        this.refreshSubject.next(res.data.accessToken);
        return next.handle(this.attachHeaders(req, res.data.accessToken));
      }),
      catchError(err => {
        this.refreshing = false;
        this.authService.logout();
        return throwError(() => err);
      })
    );
  }
}
