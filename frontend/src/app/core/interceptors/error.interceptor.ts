import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';

export const errorInterceptor: HttpInterceptorFn = (req, next) =>
  next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      const message = err.error?.message || err.message || 'An unexpected error occurred';
      // Attach userMessage directly so `err instanceof HttpErrorResponse` remains true
      const enriched = Object.assign(err, { userMessage: message });
      return throwError(() => enriched);
    }),
  );
