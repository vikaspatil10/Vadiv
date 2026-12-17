import { Injectable, NgZone, inject, signal } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class LoadingService {
  private readonly ngZone = inject(NgZone);
  private activeRequests = 0;
  private loadingSubject = new BehaviorSubject<boolean>(false);

  /** Angular 21 Signal state for reactive template bindings */
  readonly loading = signal(false);
  /** RxJS stream kept for interop */
  readonly loading$ = this.loadingSubject.asObservable();

  begin(): void {
    this.activeRequests++;
    if (this.activeRequests === 1) {
      this.ngZone.run(() => {
        this.loading.set(true);
        this.loadingSubject.next(true);
      });
    }
  }

  end(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    if (this.activeRequests === 0) {
      this.ngZone.run(() => {
        this.loading.set(false);
        this.loadingSubject.next(false);
      });
    }
  }
}
