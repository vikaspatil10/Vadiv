import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subscription } from 'rxjs';
import { BillingService } from '../billing.service';
import { SocketService } from '../../../core/services/socket.service';
import { AppSettingsService } from '../../../core/services/app-settings.service';
import { ThermalPrinterService } from '../../../core/services/thermal-printer.service';
import { PrinterSettingsDialogComponent } from '../../../shared/components/printer-settings-dialog/printer-settings-dialog.component';

@Component({
  selector: 'app-bill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bill.component.html',
  styleUrls: ['./bill.component.scss'],
})
export class BillComponent implements OnInit, OnDestroy {
  bill: any = null;
  paying = false;
  printing = false;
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
    private printer: ThermalPrinterService,
    private dialog: MatDialog,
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
    if (this.paying || this.payForm.invalid) return;
    this.paying = true;
    const { method, amount } = this.payForm.value;
    this.billingService.recordPayment(this.bill._id, [{ method, amount }]).subscribe({
      next: res => {
        this.bill = (res as any).data;
        this.paying = false;
        this.snack.open('Payment recorded', 'OK', { duration: 3000 });
        this.cdr.markForCheck();
      },
      error: err => {
        this.paying = false;
        this.snack.open(err.userMessage || 'Payment failed', 'OK', { duration: 4000 });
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

  async printReceipt(): Promise<void> {
    if (!this.bill || this.printing) return;
    this.printing = true;
    this.cdr.markForCheck();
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
