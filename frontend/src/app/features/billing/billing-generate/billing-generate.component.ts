import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BillingService } from '../billing.service';
import { AppSettingsService } from '../../../core/services/app-settings.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-billing-generate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="max-width:720px;margin:24px auto;padding:0 16px">

      <!-- Loading -->
      <app-loading-spinner *ngIf="loading"></app-loading-spinner>

      <!-- Step 1: No bill yet — show generate form -->
      <mat-card *ngIf="!loading && !bill">
        <mat-card-title>Generate Bill</mat-card-title>
        <mat-card-subtitle>Order: {{ orderId }}</mat-card-subtitle>
        <mat-card-content style="padding-top:16px">
          <form [formGroup]="discountForm" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
            <mat-form-field appearance="outline">
              <mat-label>Discount Type</mat-label>
              <mat-select formControlName="discountType">
                <mat-option value="none">No Discount</mat-option>
                <mat-option value="percentage">Percentage (%)</mat-option>
                <mat-option value="fixed">Fixed Amount ({{ currencySymbol || 'currency units' }})</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline"
              *ngIf="discountForm.get('discountType')?.value !== 'none'">
              <mat-label>Value</mat-label>
              <input matInput type="number" formControlName="discountValue" min="0">
            </mat-form-field>
          </form>
        </mat-card-content>
        <mat-card-actions>
          <button mat-raised-button color="primary" (click)="generate()" [disabled]="generating">
            <mat-icon>receipt</mat-icon> {{ generating ? 'Generating…' : 'Generate Bill' }}
          </button>
          <button mat-button (click)="router.navigate(['/orders'])">
            <mat-icon>arrow_back</mat-icon> Back
          </button>
        </mat-card-actions>
      </mat-card>

      <!-- Step 2: Bill exists — show full bill -->
      <ng-container *ngIf="!loading && bill">
        <section class="print-area">

        <!-- Bill header -->
        <mat-card style="margin-bottom:16px">
          <header class="invoice-brand">
            <h1>{{ restaurantName }}</h1>
            <p>Tax Invoice</p>
          </header>
          <div style="display:flex;justify-content:space-between;align-items:flex-start">
            <div>
              <div style="font-size:20px;font-weight:700;color:#1a237e">{{ bill.invoiceNumber }}</div>
              <div style="color:#666;font-size:13px;margin-top:4px">
                Order: {{ bill.orderId?.orderNumber }} &nbsp;·&nbsp;
                Table: {{ bill.tableId?.tableNumber }}
              </div>
              <div style="color:#666;font-size:12px">{{ bill.createdAt | date:'medium' }}</div>
            </div>
            <app-status-badge [status]="bill.status"></app-status-badge>
          </div>
        </mat-card>

        <!-- Items table -->
        <mat-card style="margin-bottom:16px">
          <mat-card-title style="font-size:15px;margin-bottom:8px">Items</mat-card-title>
          <mat-table [dataSource]="bill.items">
            <ng-container matColumnDef="name">
              <mat-header-cell *matHeaderCellDef>Item</mat-header-cell>
              <mat-cell *matCellDef="let r">{{ r.name }}</mat-cell>
            </ng-container>
            <ng-container matColumnDef="qty">
              <mat-header-cell *matHeaderCellDef>Qty</mat-header-cell>
              <mat-cell *matCellDef="let r">{{ r.quantity }}</mat-cell>
            </ng-container>
            <ng-container matColumnDef="price">
              <mat-header-cell *matHeaderCellDef>Unit Price</mat-header-cell>
              <mat-cell *matCellDef="let r">{{ currencySymbol }}{{ r.unitPrice | number:'1.2-2' }}</mat-cell>
            </ng-container>
            <ng-container matColumnDef="gst">
              <mat-header-cell *matHeaderCellDef>GST</mat-header-cell>
              <mat-cell *matCellDef="let r">{{ currencySymbol }}{{ r.gstAmount | number:'1.2-2' }}</mat-cell>
            </ng-container>
            <ng-container matColumnDef="total">
              <mat-header-cell *matHeaderCellDef>Total</mat-header-cell>
              <mat-cell *matCellDef="let r" style="font-weight:500">
                {{ currencySymbol }}{{ (r.lineTotal + r.gstAmount) | number:'1.2-2' }}
              </mat-cell>
            </ng-container>
            <mat-header-row *matHeaderRowDef="['name','qty','price','gst','total']"></mat-header-row>
            <mat-row *matRowDef="let row; columns: ['name','qty','price','gst','total']"></mat-row>
          </mat-table>
        </mat-card>

        <!-- Totals + Edit discount (only for unpaid) -->
        <mat-card style="margin-bottom:16px">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px">

            <!-- GST breakdown -->
            <div>
              <div style="font-size:13px;font-weight:600;margin-bottom:8px;color:#666">GST Breakdown</div>
              <div *ngFor="let g of bill.gstBreakdown" style="font-size:13px;color:#666">
                {{ g.rate * 100 }}% — {{ currencySymbol }}{{ g.gstAmount | number:'1.2-2' }}
              </div>
            </div>

            <!-- Totals -->
            <div style="text-align:right;min-width:220px">
              <div style="font-size:13px;color:#666;margin-bottom:4px">
                Subtotal: {{ currencySymbol }}{{ bill.subtotal | number:'1.2-2' }}
              </div>
              <div style="font-size:13px;color:#666;margin-bottom:4px">
                GST: {{ currencySymbol }}{{ bill.totalGst | number:'1.2-2' }}
              </div>

              <!-- Edit discount inline (unpaid only) -->
              <div *ngIf="bill.status === 'unpaid' && !editingDiscount"
                style="font-size:13px;color:#e53935;margin-bottom:4px;display:flex;align-items:center;justify-content:flex-end;gap:8px">
                <span *ngIf="bill.discountAmount > 0">
                  Discount: -{{ currencySymbol }}{{ bill.discountAmount | number:'1.2-2' }}
                </span>
                <button class="no-print" mat-icon-button style="width:24px;height:24px;line-height:24px"
                  (click)="startEditDiscount()" matTooltip="Edit discount">
                  <mat-icon style="font-size:16px;width:16px;height:16px">edit</mat-icon>
                </button>
              </div>

              <!-- Discount edit form -->
              <div class="no-print" *ngIf="editingDiscount" style="margin-bottom:8px">
                <form [formGroup]="editDiscountForm" style="display:flex;gap:8px;align-items:center;justify-content:flex-end;flex-wrap:wrap">
                  <mat-form-field appearance="outline" style="width:130px">
                    <mat-label>Type</mat-label>
                    <mat-select formControlName="discountType">
                      <mat-option value="none">None</mat-option>
                      <mat-option value="percentage">%</mat-option>
                      <mat-option value="fixed">{{ currencySymbol || 'Fixed amount' }}</mat-option>
                    </mat-select>
                  </mat-form-field>
                  <mat-form-field appearance="outline" style="width:90px"
                    *ngIf="editDiscountForm.get('discountType')?.value !== 'none'">
                    <mat-label>Value</mat-label>
                    <input matInput type="number" formControlName="discountValue" min="0">
                  </mat-form-field>
                  <button mat-raised-button color="primary" (click)="applyDiscount()" [disabled]="applyingDiscount">
                    {{ applyingDiscount ? '…' : 'Apply' }}
                  </button>
                  <button mat-button (click)="editingDiscount = false">Cancel</button>
                </form>
              </div>

              <div style="font-size:22px;font-weight:700;color:#1a237e;border-top:2px solid #e0e0e0;padding-top:8px;margin-top:4px">
                {{ currencySymbol }}{{ bill.grandTotal | number:'1.2-2' }}
              </div>
            </div>
          </div>
        </mat-card>
        <footer class="invoice-footer">{{ invoiceFooter }}</footer>
        </section>

        <!-- Payment section (unpaid only) -->
        <mat-card class="no-print" *ngIf="bill.status === 'unpaid'" style="margin-bottom:16px">
          <mat-card-title style="font-size:15px;margin-bottom:12px">Collect Payment</mat-card-title>
          <form [formGroup]="payForm" (ngSubmit)="pay()"
            style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
            <mat-form-field appearance="outline">
              <mat-label>Payment Method</mat-label>
              <mat-select formControlName="method">
                <mat-option value="cash">💵 Cash</mat-option>
                <mat-option value="card">💳 Card</mat-option>
                <mat-option value="upi">📱 UPI</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline" style="width:160px">
              <mat-label>Amount{{ currencySymbol ? ' (' + currencySymbol + ')' : '' }}</mat-label>
              <input matInput type="number" formControlName="amount">
            </mat-form-field>
            <button mat-raised-button color="primary" type="submit"
              [disabled]="payForm.invalid || paying" style="height:56px">
              <mat-icon>payments</mat-icon>
              {{ paying ? 'Processing…' : 'Collect Payment' }}
            </button>
          </form>
        </mat-card>

        <!-- Paid confirmation -->
        <mat-card class="no-print" *ngIf="bill.status === 'paid'"
          style="margin-bottom:16px;background:#e8f5e9;text-align:center;padding:24px">
          <mat-icon style="color:#2e7d32;font-size:48px;width:48px;height:48px">check_circle</mat-icon>
          <div style="color:#2e7d32;font-size:18px;font-weight:600;margin-top:8px">Payment Received</div>
          <div style="color:#555;font-size:13px;margin-top:4px">
            <span *ngFor="let tx of bill.transactions; let last = last">
              {{ tx.method | titlecase }}: {{ currencySymbol }}{{ tx.amount }}{{ !last ? ' + ' : '' }}
            </span>
          </div>
        </mat-card>

        <!-- Actions -->
        <div class="no-print" style="display:flex;gap:12px;flex-wrap:wrap">
          <button mat-raised-button (click)="print()">
            <mat-icon>print</mat-icon> Print Receipt
          </button>
          <button mat-button (click)="router.navigate(['/orders'])">
            <mat-icon>arrow_back</mat-icon> Back to Orders
          </button>
        </div>
      </ng-container>
    </div>
  `,
})
export class BillingGenerateComponent implements OnInit, OnDestroy {
  orderId = '';
  bill: any = null;
  loading = true;
  generating = false;
  paying = false;
  editingDiscount = false;
  applyingDiscount = false;
  restaurantName = 'Restaurant POS';
  currencySymbol = '';
  invoiceFooter = 'Thank you for dining with us!';

  discountForm!: FormGroup;
  payForm!: FormGroup;
  editDiscountForm!: FormGroup;
  private settingsSub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    public router: Router,
    private fb: FormBuilder,
    private billingService: BillingService,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
    private appSettings: AppSettingsService,
  ) {}

  ngOnInit(): void {
    this.applySettings(this.appSettings.snapshot);
    this.settingsSub = this.appSettings.settings$.subscribe(settings => {
      this.applySettings(settings);
      this.cdr.markForCheck();
    });
    this.orderId = this.route.snapshot.queryParamMap.get('orderId') || '';

    this.discountForm = this.fb.group({
      discountType: ['none'],
      discountValue: [0, Validators.min(0)],
    });
    this.payForm = this.fb.group({
      method: ['cash', Validators.required],
      amount: [null, [Validators.required, Validators.min(0.01)]],
    });
    this.editDiscountForm = this.fb.group({
      discountType: ['none'],
      discountValue: [0, Validators.min(0)],
    });

    // Always try to load existing bill first
    this.billingService.getBillByOrderId(this.orderId).subscribe({
      next: res => {
        this.bill = (res as any).data;
        if (this.bill) this.payForm.patchValue({ amount: this.bill.grandTotal });
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        // No bill yet — show generate form
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  generate(): void {
    this.generating = true;
    const { discountType, discountValue } = this.discountForm.value;
    this.billingService.generateBill({ orderId: this.orderId, discountType, discountValue }).subscribe({
      next: res => {
        this.bill = (res as any).data;
        this.payForm.patchValue({ amount: this.bill.grandTotal });
        this.generating = false;
        this.cdr.markForCheck();
      },
      error: err => {
        this.generating = false;
        if (err.status === 409) {
          // Bill already exists — fetch it
          this.billingService.getBillByOrderId(this.orderId).subscribe(res => {
            this.bill = (res as any).data;
            if (this.bill) this.payForm.patchValue({ amount: this.bill.grandTotal });
            this.cdr.markForCheck();
          });
        } else {
          this.snack.open(err.error?.message || 'Failed to generate bill', 'OK', { duration: 4000 });
        }
        this.cdr.markForCheck();
      },
    });
  }

  startEditDiscount(): void {
    this.editDiscountForm.patchValue({
      discountType: this.bill.discountType || 'none',
      discountValue: this.bill.discountValue || 0,
    });
    this.editingDiscount = true;
  }

  applyDiscount(): void {
    // Cancel current bill and regenerate with new discount
    this.applyingDiscount = true;
    const { discountType, discountValue } = this.editDiscountForm.value;
    this.billingService.cancelBill(this.bill._id, 'Discount adjustment').subscribe({
      next: () => {
        this.billingService.generateBill({ orderId: this.orderId, discountType, discountValue }).subscribe({
          next: res => {
            this.bill = (res as any).data;
            this.payForm.patchValue({ amount: this.bill.grandTotal });
            this.editingDiscount = false;
            this.applyingDiscount = false;
            this.snack.open('Discount applied', 'OK', { duration: 2000 });
            this.cdr.markForCheck();
          },
          error: err => {
            this.applyingDiscount = false;
            this.snack.open(err.error?.message || 'Failed', 'OK', { duration: 4000 });
            this.cdr.markForCheck();
          },
        });
      },
      error: err => {
        this.applyingDiscount = false;
        this.snack.open(err.error?.message || 'Cannot edit a paid bill', 'OK', { duration: 4000 });
        this.cdr.markForCheck();
      },
    });
  }

  pay(): void {
    this.paying = true;
    const { method, amount } = this.payForm.value;
    this.billingService.recordPayment(this.bill._id, [{ method, amount }]).subscribe({
      next: res => {
        this.bill = (res as any).data;
        this.paying = false;
        this.snack.open('✅ Payment collected! Table is now available.', 'OK', { duration: 3000 });
        this.cdr.markForCheck();
      },
      error: err => {
        this.paying = false;
        this.snack.open(err.error?.message || 'Payment failed', 'OK', { duration: 4000 });
        this.cdr.markForCheck();
      },
    });
  }

  print(): void { window.print(); }

  ngOnDestroy(): void { this.settingsSub?.unsubscribe(); }

  private applySettings(settings: { restaurantName: string; currencySymbol: string; invoiceFooter: string }): void {
    this.restaurantName = settings.restaurantName;
    this.currencySymbol = settings.currencySymbol ?? '';
    this.invoiceFooter = settings.invoiceFooter;
  }
}
