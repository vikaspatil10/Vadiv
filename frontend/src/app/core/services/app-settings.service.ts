import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, EMPTY, Observable, catchError } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AppSettings {
  restaurantName: string;
  currencySymbol: string;
  invoiceFooter: string;
  maxDiscountPercentage: number;
  gstSlabs: number[];
  phoneNumber: string;
  gstNumber: string;
  foodLicenseNumber: string;
}

const DEFAULTS: AppSettings = {
  restaurantName: 'Vadhiv Akkha Masoor',
  currencySymbol: '₹',
  invoiceFooter: 'Thank you for dining with us!',
  maxDiscountPercentage: 20,
  gstSlabs: [0, 0.05, 0.12, 0.18],
  phoneNumber: '',
  gstNumber: '',
  foodLicenseNumber: '',
};

@Injectable({ providedIn: 'root' })
export class AppSettingsService {
  private readonly http = inject(HttpClient);
  private readonly subject = new BehaviorSubject<AppSettings>(DEFAULTS);

  /** Angular 21 Signal state + computed helpers */
  readonly settings = signal<AppSettings>(DEFAULTS);
  readonly restaurantName = computed(() => this.settings().restaurantName);
  readonly currencySymbol = computed(() => this.settings().currencySymbol);
  readonly invoiceFooter = computed(() => this.settings().invoiceFooter);

  /** Observable stream of current settings */
  readonly settings$ = this.subject.asObservable();

  constructor() {
    effect(() => {
      if (typeof document !== 'undefined') {
        document.title = this.settings().restaurantName || 'Vadhiv Akkha Masoor POS';
      }
    });
  }

  /** Get current snapshot */
  get snapshot(): AppSettings { return this.settings(); }

  /** Load settings from backend — call once on app init or branch switch */
  load(): void {
    this.http.get<any>(`${environment.apiUrl}/settings`).pipe(
      catchError(() => EMPTY),
    ).subscribe(res => {
      const list: any[] = res?.data || [];
      const get = (key: string, fallback: any) => {
        const found = list.find(s => s.key === key);
        return found !== undefined ? found.value : fallback;
      };
      const next: AppSettings = {
        restaurantName: get('restaurantName', DEFAULTS.restaurantName),
        currencySymbol: get('currencySymbol', DEFAULTS.currencySymbol) ?? '',
        invoiceFooter: get('invoiceFooter', DEFAULTS.invoiceFooter),
        maxDiscountPercentage: get('maxDiscountPercentage', DEFAULTS.maxDiscountPercentage),
        gstSlabs: get('gstSlabs', DEFAULTS.gstSlabs),
        phoneNumber: get('phoneNumber', DEFAULTS.phoneNumber) ?? '',
        gstNumber: get('gstNumber', DEFAULTS.gstNumber) ?? '',
        foodLicenseNumber: get('foodLicenseNumber', DEFAULTS.foodLicenseNumber) ?? '',
      };
      this.settings.set(next);
      this.subject.next(next);
    });
  }

  /** Reload after settings are saved */
  reload(): void { this.load(); }
}
