import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BillingService } from '../billing.service';
import { AppSettingsService } from '../../../core/services/app-settings.service';
import { ThermalPrinterService } from '../../../core/services/thermal-printer.service';
import { PrinterSettingsDialogComponent } from '../../../shared/components/printer-settings-dialog/printer-settings-dialog.component';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-billing-generate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: 'billinggenerate.html',
  styleUrls: ['./billing-generate.component.scss'],
})
export class BillingGenerateComponent implements OnInit, OnDestroy {
  orderId = '';
  bill: any = null;
  loading = true;
  errorMsg = '';
  paying = false;
  applyingDiscount = false;
  printing = false;
  restaurantName = 'Restaurant POS';
  currencySymbol = '';
  invoiceFooter = 'Thank you for dining with us!';
  maxDiscountPct = 20;

  payForm!: FormGroup;
  discountForm!: FormGroup;
  private settingsSub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    public router: Router,
    private fb: FormBuilder,
    private billingService: BillingService,
    private printer: ThermalPrinterService,
    private dialog: MatDialog,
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

    if (!this.orderId) {
      this.loading = false;
      this.errorMsg = 'No order selected for billing.';
      return;
    }

    this.loadOrAutoGenerateBill();
  }

  private loadOrAutoGenerateBill(): void {
    this.loading = true;
    this.errorMsg = '';
    this.billingService.getBillByOrderId(this.orderId).subscribe({
      next: res => {
        const existing = (res as any).data;
        if (existing && existing.status !== 'cancelled') {
          this.setBill(existing);
          this.loading = false;
          this.cdr.markForCheck();
        } else {
          this.autoGenerateBill();
        }
      },
      error: () => {
        this.autoGenerateBill();
      },
    });
  }

  private autoGenerateBill(): void {
    this.billingService.generateBill({ orderId: this.orderId, discountType: 'none', discountValue: 0 }).subscribe({
      next: res => {
        this.setBill((res as any).data);
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: err => {
        this.loading = false;
        this.errorMsg = err.userMessage || err.error?.message || 'Could not load or generate bill for this order.';
        this.cdr.markForCheck();
      },
    });
  }

  private setBill(bill: any): void {
    this.bill = bill;
    if (bill) {
      this.discountForm.patchValue({
        discountType: bill.discountType || 'none',
        discountValue: bill.discountValue || 0,
      });
      this.payForm.patchValue({ amount: bill.grandTotal });
    }
  }

  applyDiscount(): void {
    if (!this.bill || this.applyingDiscount) return;
    this.applyingDiscount = true;
    const { discountType, discountValue } = this.discountForm.value;
    const cleanValue = discountType === 'none' ? 0 : Math.max(0, Number(discountValue) || 0);

    this.billingService.updateDiscount(this.bill._id, { discountType, discountValue: cleanValue }).subscribe({
      next: res => {
        this.setBill((res as any).data);
        this.applyingDiscount = false;
        this.snack.open('Discount updated', 'OK', { duration: 2000 });
        this.cdr.markForCheck();
      },
      error: err => {
        this.applyingDiscount = false;
        this.snack.open(err.userMessage || err.error?.message || 'Could not update discount', 'OK', { duration: 4000 });
        this.cdr.markForCheck();
      },
    });
  }

  pay(): void {
    this.paying = true;
    const { method, amount } = this.payForm.value;
    this.billingService.recordPayment(this.bill._id, [{ method, amount }]).subscribe({
      next: res => {
        this.setBill((res as any).data);
        this.paying = false;
        this.snack.open('✅ Payment collected! Table is now available.', 'OK', { duration: 3000 });
        this.cdr.markForCheck();
      },
      error: err => {
        this.paying = false;
        this.snack.open(err.userMessage || err.error?.message || 'Payment failed', 'OK', { duration: 4000 });
        this.cdr.markForCheck();
      },
    });
  }

  openPrinterSetup(): void {
    this.dialog.open(PrinterSettingsDialogComponent, {
      width: '460px',
      maxWidth: 'calc(100vw - 32px)',
    });
  }

  async print(): Promise<void> {
    if (!this.bill || this.printing) return;
    this.printing = true;
    try {
      await this.printer.printBill(this.bill);
      if (this.printer.snapshot.mode !== 'browser') {
        this.snack.open('Receipt sent to printer', 'OK', { duration: 2000 });
      }
    } catch (err: any) {
      this.snack.open(err?.message || 'Print failed — check Printer Setup', 'OK', { duration: 4000 });
    } finally {
      this.printing = false;
      this.cdr.markForCheck();
    }
  }

  ngOnDestroy(): void { this.settingsSub?.unsubscribe(); }

  formatTableLabel(tableNumber: any): string {
    const raw = String(tableNumber ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }

  private applySettings(settings: { restaurantName: string; currencySymbol: string; invoiceFooter: string; maxDiscountPercentage?: number }): void {
    this.restaurantName = settings.restaurantName;
    this.currencySymbol = (settings.currencySymbol ?? '').trim();
    this.invoiceFooter = settings.invoiceFooter;
    if (typeof settings.maxDiscountPercentage === 'number') {
      this.maxDiscountPct = settings.maxDiscountPercentage;
    }
  }
}
