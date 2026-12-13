import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SettingsService, Setting } from './settings.service';
import { AppSettingsService } from '../../core/services/app-settings.service';

@Component({
  selector: 'app-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss'],
})
export class SettingsComponent implements OnInit {
  settings: Setting[] = [];
  gstSlabs: number[] = [];
  loading = true;
  savingInfo = false;
  savingDiscount = false;
  cols = ['key', 'value', 'description', 'updatedAt'];

  infoForm!: FormGroup;
  billingForm!: FormGroup;

  constructor(
    private settingsService: SettingsService,
    private appSettings: AppSettingsService,
    private fb: FormBuilder,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.infoForm = this.fb.group({
      restaurantName: ['', Validators.required],
      currencySymbol: [''],
      invoiceFooter: [''],
    });
    this.billingForm = this.fb.group({
      maxDiscountPercentage: [20, [Validators.required, Validators.min(0), Validators.max(100)]],
    });
    this.load();
  }

  load(): void {
    this.settingsService.getAll().subscribe({
      next: res => {
        this.settings = res.data || [];
        this.loading = false;

        const get = (key: string) => this.settings.find(s => s.key === key)?.value;

        this.infoForm.patchValue({
          restaurantName: get('restaurantName') || '',
          currencySymbol: get('currencySymbol') ?? '',
          invoiceFooter: get('invoiceFooter') || '',
        });
        this.billingForm.patchValue({
          maxDiscountPercentage: get('maxDiscountPercentage') ?? 20,
        });
        this.gstSlabs = get('gstSlabs') || [0, 0.05, 0.12, 0.18];
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.snack.open('Failed to load settings', 'OK', { duration: 3000 });
        this.cdr.markForCheck();
      },
    });
  }

  saveInfo(): void {
    const { restaurantName, currencySymbol, invoiceFooter } = this.infoForm.value;
    this.savingInfo = true;
    this.cdr.markForCheck();
    Promise.all([
      this.settingsService.update('restaurantName', restaurantName).toPromise(),
      this.settingsService.update('currencySymbol', currencySymbol).toPromise(),
      this.settingsService.update('invoiceFooter', invoiceFooter).toPromise(),
    ]).then(() => {
      this.savingInfo = false;
      this.snack.open('✅ Restaurant info saved', 'OK', { duration: 2500 });
      this.appSettings.reload();
      this.load();
    }).catch(err => {
      this.savingInfo = false;
      this.snack.open(err?.error?.message || 'Failed to save', 'OK', { duration: 4000 });
      this.cdr.markForCheck();
    });
  }

  saveDiscount(): void {
    const { maxDiscountPercentage } = this.billingForm.value;
    this.savingDiscount = true;
    this.cdr.markForCheck();
    this.settingsService.update('maxDiscountPercentage', maxDiscountPercentage).subscribe({
      next: () => {
        this.savingDiscount = false;
        this.snack.open('✅ Discount limit saved', 'OK', { duration: 2500 });
        this.load();
      },
      error: err => {
        this.savingDiscount = false;
        this.snack.open(err?.error?.message || 'Failed to save', 'OK', { duration: 4000 });
        this.cdr.markForCheck();
      },
    });
  }

  formatValue(value: any): string {
    if (Array.isArray(value)) return value.map((v: any) => typeof v === 'number' && v < 1 ? `${v * 100}%` : v).join(', ');
    return String(value);
  }
}
