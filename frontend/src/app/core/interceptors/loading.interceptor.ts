import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { LoadingService } from '../services/loading.service';

export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
  const loadingService = inject(LoadingService);

  if (req.headers.has('X-Silent-Loader')) {
    const cleaned = req.clone({ headers: req.headers.delete('X-Silent-Loader') });
    return next(cleaned);
  }

  loadingService.begin();
  return next(req).pipe(
    finalize(() => loadingService.end()),
  );
};
