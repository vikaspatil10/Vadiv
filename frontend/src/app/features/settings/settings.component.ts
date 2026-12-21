import { Component, OnInit, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { TextareaModule } from 'primeng/textarea';
import { SettingsService, Setting } from './settings.service';
import { AppSettingsService } from '../../core/services/app-settings.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    ButtonModule,
    CardModule,
    InputTextModule,
    TableModule,
    TextareaModule,
    LoadingSpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss'],
})
export class SettingsComponent implements OnInit {
  private readonly settingsService = inject(SettingsService);
  private readonly appSettings = inject(AppSettingsService);
  private readonly authService = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly settings = signal<Setting[]>([]);
  readonly gstSlabs = signal<number[]>([]);
  readonly loading = signal(true);
  readonly savingInfo = signal(false);
  readonly savingDiscount = signal(false);

  readonly infoForm = this.fb.group({
    restaurantName: ['', Validators.required],
    currencySymbol: [''],
    invoiceFooter: [''],
  });

  readonly billingForm = this.fb.group({
    maxDiscountPercentage: [20, [Validators.required, Validators.min(0), Validators.max(100)]],
    phoneNumber: [''],
    gstNumber: [''],
    foodLicenseNumber: [''],
  });

  ngOnInit(): void {
    this.load();
  }

  private getActiveBranch(): any {
    const branchId = this.authService.getActiveBranchId();
    return this.authService.branches().find(b => b._id === branchId) || this.authService.currentUser()?.branch || null;
  }

  load(): void {
    this.settingsService.getAll().subscribe({
      next: res => {
        const list = res.data || [];
        this.settings.set(list);
        this.loading.set(false);

        const get = (key: string) => list.find(s => s.key === key)?.value;
        const activeBranch = this.getActiveBranch();
        this.infoForm.patchValue({
          restaurantName: get('restaurantName') || '',
          currencySymbol: get('currencySymbol') ?? '',
          invoiceFooter: get('invoiceFooter') || '',
        });
        this.billingForm.patchValue({
          maxDiscountPercentage: get('maxDiscountPercentage') ?? 20,
          phoneNumber: get('phoneNumber') ?? activeBranch?.phone ?? '',
          gstNumber: get('gstNumber') ?? activeBranch?.gstNumber ?? '',
          foodLicenseNumber: get('foodLicenseNumber') ?? '',
        });
        this.gstSlabs.set(get('gstSlabs') || [0, 0.05, 0.12, 0.18]);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Failed to load settings');
      },
    });
  }

  saveInfo(): void {
    if (this.savingInfo()) return;
    const { restaurantName, currencySymbol, invoiceFooter } = this.infoForm.getRawValue();
    this.savingInfo.set(true);
    forkJoin([
      this.settingsService.update('restaurantName', restaurantName),
      this.settingsService.update('currencySymbol', currencySymbol),
      this.settingsService.update('invoiceFooter', invoiceFooter),
    ]).subscribe({
      next: () => {
        this.savingInfo.set(false);
        this.toast.success('Restaurant info saved');
        this.appSettings.reload();
        this.load();
      },
      error: err => {
        this.savingInfo.set(false);
        this.toast.error(err?.error?.message || 'Failed to save');
      },
    });
  }

  saveDiscount(): void {
    if (this.savingDiscount()) return;
    const { maxDiscountPercentage, phoneNumber, gstNumber, foodLicenseNumber } = this.billingForm.getRawValue();
    this.savingDiscount.set(true);
    forkJoin([
      this.settingsService.update('maxDiscountPercentage', maxDiscountPercentage),
      this.settingsService.update('phoneNumber', (phoneNumber ?? '').trim()),
      this.settingsService.update('gstNumber', (gstNumber ?? '').trim()),
      this.settingsService.update('foodLicenseNumber', (foodLicenseNumber ?? '').trim()),
    ]).subscribe({
      next: () => {
        this.savingDiscount.set(false);
        this.toast.success('Billing options saved');
        this.appSettings.reload();
        if (this.authService.isSuperAdmin()) {
          this.authService.loadBranches().subscribe({ error: () => {} });
        }
        this.load();
      },
      error: err => {
        this.savingDiscount.set(false);
        this.toast.error(err?.error?.message || 'Failed to save');
      },
    });
  }

  formatValue(value: any): string {
    if (Array.isArray(value)) return value.map((v: any) => typeof v === 'number' && v < 1 ? `${v * 100}%` : v).join(', ');
    return String(value);
  }
}
