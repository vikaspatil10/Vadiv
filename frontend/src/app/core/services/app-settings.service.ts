import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AppSettings {
  restaurantName: string;
  currencySymbol: string;
  invoiceFooter: string;
  maxDiscountPercentage: number;
  gstSlabs: number[];
}

const DEFAULTS: AppSettings = {
  restaurantName: 'Restaurant POS',
  currencySymbol: '',
  invoiceFooter: 'Thank you for dining with us!',
  maxDiscountPercentage: 20,
  gstSlabs: [0, 0.05, 0.12, 0.18],
};

@Injectable({ providedIn: 'root' })
export class AppSettingsService {
  private subject = new BehaviorSubject<AppSettings>(DEFAULTS);

  /** Observable stream of current settings */
  settings$ = this.subject.asObservable();

  constructor(private http: HttpClient) {}

  /** Get current snapshot */
  get snapshot(): AppSettings { return this.subject.value; }

  /** Load settings from backend — call once on app init */
  load(): void {
    this.http.get<any>(`${environment.apiUrl}/settings`).subscribe({
      next: res => {
        const list: any[] = res.data || [];
        const get = (key: string, fallback: any) => {
          const found = list.find(s => s.key === key);
          return found !== undefined ? found.value : fallback;
        };
        this.subject.next({
          restaurantName: get('restaurantName', DEFAULTS.restaurantName),
          currencySymbol: get('currencySymbol', DEFAULTS.currencySymbol) ?? '',
          invoiceFooter: get('invoiceFooter', DEFAULTS.invoiceFooter),
          maxDiscountPercentage: get('maxDiscountPercentage', DEFAULTS.maxDiscountPercentage),
          gstSlabs: get('gstSlabs', DEFAULTS.gstSlabs),
        });
        // Apply restaurant name to browser tab
        document.title = this.subject.value.restaurantName;
      },
      error: () => { /* use defaults silently */ },
    });
  }

  /** Reload after settings are saved */
  reload(): void { this.load(); }
}
