import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subscription } from 'rxjs';
import { BillingService } from '../billing.service';
import { SocketService } from '../../../core/services/socket.service';
import { AppSettingsService } from '../../../core/services/app-settings.service';

@Component({
  selector: 'app-bill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="max-width:700px;margin:24px auto;padding:0 16px" *ngIf="bill">
      <mat-card>
        <section class="print-area">
          <header class="invoice-brand">
            <h1>{{ restaurantName }}</h1>
            <p>Tax Invoice</p>
          </header>
        <mat-card-title>Invoice {{ bill.invoiceNumber }}</mat-card-title>
        <mat-card-subtitle>Order {{ bill.orderId?.orderNumber }} · Table {{ bill.tableId?.tableNumber }}</mat-card-subtitle>

        <mat-table [dataSource]="bill.items" style="margin:16px 0">
          <ng-container matColumnDef="name"><mat-header-cell *matHeaderCellDef>Item</mat-header-cell><mat-cell *matCellDef="let r">{{ r.name }}</mat-cell></ng-container>
          <ng-container matColumnDef="qty"><mat-header-cell *matHeaderCellDef>Qty</mat-header-cell><mat-cell *matCellDef="let r">{{ r.quantity }}</mat-cell></ng-container>
          <ng-container matColumnDef="price"><mat-header-cell *matHeaderCellDef>Price</mat-header-cell><mat-cell *matCellDef="let r">{{ currencySymbol }}{{ r.unitPrice | number:'1.2-2' }}</mat-cell></ng-container>
          <ng-container matColumnDef="gst"><mat-header-cell *matHeaderCellDef>GST</mat-header-cell><mat-cell *matCellDef="let r">{{ currencySymbol }}{{ r.gstAmount | number:'1.2-2' }}</mat-cell></ng-container>
          <ng-container matColumnDef="total"><mat-header-cell *matHeaderCellDef>Total</mat-header-cell><mat-cell *matCellDef="let r">{{ currencySymbol }}{{ r.lineTotal + r.gstAmount | number:'1.2-2' }}</mat-cell></ng-container>
          <mat-header-row *matHeaderRowDef="billCols"></mat-header-row>
          <mat-row *matRowDef="let row; columns: billCols"></mat-row>
        </mat-table>

        <div style="text-align:right;padding:8px 0">
          <div>Subtotal: {{ currencySymbol }}{{ bill.subtotal | number:'1.2-2' }}</div>
          <div>GST: {{ currencySymbol }}{{ bill.totalGst | number:'1.2-2' }}</div>
          <div *ngIf="bill.discountAmount > 0">Discount: -{{ currencySymbol }}{{ bill.discountAmount | number:'1.2-2' }}</div>
          <div style="font-size:18px;font-weight:600;margin-top:8px">Grand Total: {{ currencySymbol }}{{ bill.grandTotal | number:'1.2-2' }}</div>
        </div>
          <footer class="invoice-footer">{{ invoiceFooter }}</footer>
        </section>

        <div class="no-print" *ngIf="bill.status === 'unpaid'" style="margin-top:16px">
          <form [formGroup]="payForm" (ngSubmit)="pay()">
            <div style="display:flex;gap:12px;align-items:center">
              <mat-form-field appearance="outline">
                <mat-label>Method</mat-label>
                <mat-select formControlName="method">
                  <mat-option value="cash">Cash</mat-option>
                  <mat-option value="card">Card</mat-option>
                  <mat-option value="upi">UPI</mat-option>
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Amount</mat-label>
                <input matInput type="number" formControlName="amount">
              </mat-form-field>
              <button mat-raised-button color="primary" type="submit" [disabled]="payForm.invalid">Pay</button>
            </div>
          </form>
        </div>

        <mat-card-actions class="no-print">
          <button mat-button (click)="printReceipt()"><mat-icon>print</mat-icon> Print</button>
          <app-status-badge [status]="bill.status"></app-status-badge>
        </mat-card-actions>
      </mat-card>
    </div>
    <app-loading-spinner *ngIf="!bill"></app-loading-spinner>
  `,
})
export class BillComponent implements OnInit, OnDestroy {
  bill: any = null;
  restaurantName = 'Restaurant POS';
  currencySymbol = '';
  invoiceFooter = 'Thank you for dining with us!';
  billCols = ['name', 'qty', 'price', 'gst', 'total'];
  payForm!: FormGroup;
  private sub!: Subscription;
  private settingsSub?: Subscription;

  constructor(
    private billingService: BillingService,
    private socketService: SocketService,
    private route: ActivatedRoute,
    private fb: FormBuilder,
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
    this.payForm = this.fb.group({
      method: ['cash', Validators.required],
      amount: [null, [Validators.required, Validators.min(0.01)]],
    });

    const id = this.route.snapshot.paramMap.get('id');
    if (id) this.loadBill(id);

    this.sub = this.socketService.onBillingCompleted().subscribe(() => {
      if (id) this.loadBill(id);
    });
  }

  loadBill(id: string): void {
    this.billingService.getBill(id).subscribe(res => {
      this.bill = res.data;
      this.cdr.markForCheck();
    });
  }

  pay(): void {
    const { method, amount } = this.payForm.value;
    this.billingService.recordPayment(this.bill._id, [{ method, amount }]).subscribe({
      next: res => { this.bill = (res as any).data; this.snack.open('Payment recorded', 'OK', { duration: 3000 }); this.cdr.markForCheck(); },
      error: err => this.snack.open(err.userMessage || 'Payment failed', 'OK', { duration: 4000 }),
    });
  }

  printReceipt(): void {
    this.billingService.getReceipt(this.bill._id).subscribe(() => window.print());
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.settingsSub?.unsubscribe();
  }

  private applySettings(settings: { restaurantName: string; currencySymbol: string; invoiceFooter: string }): void {
    this.restaurantName = settings.restaurantName;
    this.currencySymbol = settings.currencySymbol ?? '';
    this.invoiceFooter = settings.invoiceFooter;
  }
}
