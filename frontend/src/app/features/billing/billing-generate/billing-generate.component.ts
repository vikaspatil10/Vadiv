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
  templateUrl:'billinggenerate.html',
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
