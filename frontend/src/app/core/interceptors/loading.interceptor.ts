import { Injectable } from '@angular/core';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { LoadingService } from '../services/loading.service';

@Injectable()
export class LoadingInterceptor implements HttpInterceptor {
  constructor(private loadingService: LoadingService) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (req.headers.has('X-Silent-Loader')) {
      const cleaned = req.clone({ headers: req.headers.delete('X-Silent-Loader') });
      return next.handle(cleaned);
    }

    this.loadingService.begin();
    return next.handle(req).pipe(
      finalize(() => this.loadingService.end()),
    );
  }
}
