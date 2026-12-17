import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../services/auth.service';

const isApiRequest = (url: string): boolean => url.startsWith(environment.apiUrl);

const attachAuthHeaders = (
  req: HttpRequest<unknown>,
  token: string | null,
  isSuperAdmin: boolean,
  branchId: string | null,
): HttpRequest<unknown> => {
  if (!isApiRequest(req.url)) return req;
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (isSuperAdmin && branchId) headers['X-Branch-Id'] = branchId;
  return Object.keys(headers).length ? req.clone({ setHeaders: headers }) : req;
};

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const authReq = attachAuthHeaders(
    req,
    authService.token,
    authService.isSuperAdmin(),
    authService.getActiveBranchId(),
  );

  return next(authReq).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && isApiRequest(req.url) && !req.url.includes('/auth/')) {
        return authService.refresh().pipe(
          switchMap(res => next(attachAuthHeaders(
            req,
            res.data.accessToken,
            authService.isSuperAdmin(),
            authService.getActiveBranchId(),
          ))),
          catchError(refreshErr => {
            authService.logout();
            return throwError(() => refreshErr);
          }),
        );
      }
      return throwError(() => err);
    }),
  );
};
