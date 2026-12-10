import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SettingsService, Setting } from './settings.service';
import { AppSettingsService } from '../../core/services/app-settings.service';

@Component({
  selector: 'app-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="max-width:860px;margin:24px auto;padding:0 16px">
      <h2 style="margin-bottom:24px;color:#1a237e">
        <mat-icon style="vertical-align:middle;margin-right:8px">settings</mat-icon>
        Restaurant Settings
      </h2>

      <app-loading-spinner *ngIf="loading"></app-loading-spinner>

      <ng-container *ngIf="!loading">

        <!-- Restaurant Info -->
        <mat-card style="margin-bottom:20px">
          <mat-card-title style="font-size:15px;margin-bottom:16px;display:flex;align-items:center;gap:8px">
            <mat-icon>store</mat-icon> Restaurant Information
          </mat-card-title>
          <form [formGroup]="infoForm">
            <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start">
              <mat-form-field appearance="outline" style="flex:1;min-width:220px">
                <mat-label>Restaurant Name</mat-label>
                <input matInput formControlName="restaurantName">
              </mat-form-field>
              <mat-form-field appearance="outline" style="width:120px">
                <mat-label>Currency Symbol</mat-label>
                <input matInput formControlName="currencySymbol">
              </mat-form-field>
            </div>
            <div style="display:flex;gap:12px;align-items:flex-start">
              <mat-form-field appearance="outline" style="flex:1">
                <mat-label>Invoice Footer Message</mat-label>
                <textarea matInput formControlName="invoiceFooter" rows="2"></textarea>
              </mat-form-field>
            </div>
            <div style="display:flex;gap:8px;margin-top:4px">
              <button mat-raised-button color="primary" (click)="saveInfo()" [disabled]="saving">
                <mat-icon>save</mat-icon> {{ saving ? 'Saving…' : 'Save Info' }}
              </button>
            </div>
          </form>
        </mat-card>

        <!-- Billing & Tax -->
        <mat-card style="margin-bottom:20px">
          <mat-card-title style="font-size:15px;margin-bottom:16px;display:flex;align-items:center;gap:8px">
            <mat-icon>payments</mat-icon> Billing & Tax
          </mat-card-title>
          <form [formGroup]="billingForm">
            <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
              <mat-form-field appearance="outline" style="width:220px">
                <mat-label>Max Discount Allowed (%)</mat-label>
                <input matInput type="number" formControlName="maxDiscountPercentage" min="0" max="100">
                <mat-hint>0–100. Applied as cap on all bills.</mat-hint>
              </mat-form-field>
              <button mat-raised-button color="primary" (click)="saveDiscount()" [disabled]="saving" style="margin-bottom:20px">
                <mat-icon>save</mat-icon> Save
              </button>
            </div>
          </form>

          <div style="margin-top:8px">
            <div style="font-size:13px;font-weight:600;color:#555;margin-bottom:8px">GST Slabs (configured per menu item)</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <span *ngFor="let slab of gstSlabs"
                style="background:#e3f2fd;color:#1565c0;font-weight:700;padding:4px 12px;border-radius:16px;font-size:13px">
                {{ slab * 100 }}%
              </span>
            </div>
          </div>
        </mat-card>

        <!-- All Settings Table -->
        <mat-card>
          <mat-card-title style="font-size:15px;margin-bottom:16px;display:flex;align-items:center;gap:8px">
            <mat-icon>tune</mat-icon> All Settings
          </mat-card-title>
          <mat-table [dataSource]="settings">
            <ng-container matColumnDef="key">
              <mat-header-cell *matHeaderCellDef style="font-weight:700;max-width:220px">Key</mat-header-cell>
              <mat-cell *matCellDef="let s" style="font-family:monospace;font-size:12px;max-width:220px;color:#1565c0">
                {{ s.key }}
              </mat-cell>
            </ng-container>
            <ng-container matColumnDef="value">
              <mat-header-cell *matHeaderCellDef style="font-weight:700">Value</mat-header-cell>
              <mat-cell *matCellDef="let s" style="font-size:13px">{{ formatValue(s.value) }}</mat-cell>
            </ng-container>
            <ng-container matColumnDef="description">
              <mat-header-cell *matHeaderCellDef style="font-weight:700">Description</mat-header-cell>
              <mat-cell *matCellDef="let s" style="font-size:12px;color:#888">{{ s.description }}</mat-cell>
            </ng-container>
            <ng-container matColumnDef="updatedAt">
              <mat-header-cell *matHeaderCellDef style="font-weight:700;max-width:140px">Last Updated</mat-header-cell>
              <mat-cell *matCellDef="let s" style="font-size:11px;color:#aaa;max-width:140px">
                {{ s.updatedAt | date:'short' }}
              </mat-cell>
            </ng-container>
            <mat-header-row *matHeaderRowDef="cols"></mat-header-row>
            <mat-row *matRowDef="let row; columns: cols"></mat-row>
          </mat-table>
        </mat-card>

      </ng-container>
    </div>
  `,
})
export class SettingsComponent implements OnInit {
  settings: Setting[] = [];
  gstSlabs: number[] = [];
  loading = true;
  saving = false;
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
    this.saving = true;
    Promise.all([
      this.settingsService.update('restaurantName', restaurantName).toPromise(),
      this.settingsService.update('currencySymbol', currencySymbol).toPromise(),
      this.settingsService.update('invoiceFooter', invoiceFooter).toPromise(),
    ]).then(() => {
      this.saving = false;
      this.snack.open('✅ Restaurant info saved', 'OK', { duration: 2500 });
      this.appSettings.reload();
      this.load();
    }).catch(err => {
      this.saving = false;
      this.snack.open(err?.error?.message || 'Failed to save', 'OK', { duration: 4000 });
      this.cdr.markForCheck();
    });
  }

  saveDiscount(): void {
    const { maxDiscountPercentage } = this.billingForm.value;
    this.saving = true;
    this.settingsService.update('maxDiscountPercentage', maxDiscountPercentage).subscribe({
      next: () => {
        this.saving = false;
        this.snack.open('✅ Discount limit saved', 'OK', { duration: 2500 });
        this.load();
      },
      error: err => {
        this.saving = false;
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
