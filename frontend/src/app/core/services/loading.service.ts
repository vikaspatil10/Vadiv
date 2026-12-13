import { Injectable, NgZone } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class LoadingService {
  private activeRequests = 0;
  private loadingSubject = new BehaviorSubject<boolean>(false);

  loading$ = this.loadingSubject.asObservable();

  constructor(private ngZone: NgZone) {}

  begin(): void {
    this.activeRequests++;
    if (this.activeRequests === 1) {
      this.ngZone.run(() => this.loadingSubject.next(true));
    }
  }

  end(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    if (this.activeRequests === 0) {
      this.ngZone.run(() => this.loadingSubject.next(false));
    }
  }
}
