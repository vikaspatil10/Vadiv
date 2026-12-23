import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogService } from 'primeng/dynamicdialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { BillingService } from '../billing.service';
import { SocketService } from '../../../core/services/socket.service';
import { AppSettingsService } from '../../../core/services/app-settings.service';
import { ThermalPrinterService } from '../../../core/services/thermal-printer.service';
import { ToastService } from '../../../core/services/toast.service';
import { PrinterSettingsDialogComponent } from '../../../shared/components/printer-settings-dialog/printer-settings-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { getBillPaymentDetails } from '../../../core/utils/bill-display.helper';

@Component({
  selector: 'app-bill',
  standalone: true,
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    ButtonModule,
    CardModule,
    InputTextModule,
    SelectModule,
    TableModule,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bill.component.html',
  styleUrls: ['./bill.component.scss'],
})
export class BillComponent implements OnInit {
  private readonly billingService = inject(BillingService);
  private readonly socketService = inject(SocketService);
  private readonly printer = inject(ThermalPrinterService);
  private readonly dialog = inject(DialogService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly appSettings = inject(AppSettingsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly bill = signal<any>(null);
  readonly paying = signal(false);
  readonly showPartialAmount = signal(false);
  readonly printing = signal(false);
  readonly paymentSummary = computed(() => getBillPaymentDetails(this.bill()));
  readonly restaurantName = this.appSettings.restaurantName;
  readonly currencySymbol = this.appSettings.currencySymbol;
  readonly invoiceFooter = this.appSettings.invoiceFooter;
  readonly branchPhone = computed(() => this.appSettings.settings().phoneNumber || this.bill()?.branchId?.phone || '');
  readonly branchGstNumber = computed(() => this.appSettings.settings().gstNumber || this.bill()?.branchId?.gstNumber || '');
  readonly branchFoodLicense = computed(() => this.appSettings.settings().foodLicenseNumber || '');
  readonly paymentMethods = [
    { label: 'UPI', value: 'upi', icon: 'pi pi-qrcode' },
    { label: 'Cash', value: 'cash', icon: 'pi pi-money-bill' },
    { label: 'Card', value: 'card', icon: 'pi pi-credit-card' },
  ];

  selectPaymentMethod(method: string): void {
    this.payForm.patchValue({ method });
  }

  togglePartialAmount(): void {
    const next = !this.showPartialAmount();
    this.showPartialAmount.set(next);
    if (!next) this.fillFullAmount();
  }

  fillFullAmount(): void {
    const total = Number(this.bill()?.grandTotal) || 0;
    this.payForm.patchValue({ amount: Number(total.toFixed(2)) });
  }

  get enteredAmount(): number {
    return Number(this.payForm.get('amount')?.value) || 0;
  }

  get paymentDiff(): number {
    const total = Number(this.bill()?.grandTotal) || 0;
    return this.enteredAmount - total;
  }

  get selectedMethodLabel(): string {
    const val = this.payForm.get('method')?.value;
    return this.paymentMethods.find(m => m.value === val)?.label || 'Cash';
  }

  readonly payForm: FormGroup = this.fb.group({
    method: ['upi', Validators.required],
    amount: [null, [Validators.required, Validators.min(0.01)]],
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) this.loadBill(id);

    this.socketService.onBillingCompleted().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (id) this.loadBill(id);
    });
  }

  loadBill(id: string): void {
    this.billingService.getBill(id).subscribe({
      next: res => {
        this.bill.set(res.data);
        const total = Number((res.data as any)?.grandTotal) || 0;
        if (this.payForm.get('amount')?.value == null) {
          this.payForm.patchValue({ amount: Number(total.toFixed(2)) });
        }
      },
      error: err => {
        this.toast.error(err?.userMessage || 'Failed to load bill');
      },
    });
  }

  pay(): void {
    const b = this.bill();
    if (!b || this.paying() || this.payForm.invalid) return;
    this.paying.set(true);
    const { method, amount } = this.payForm.value;
    this.billingService.recordPayment(b._id, [{ method, amount }]).subscribe({
      next: res => {
        this.bill.set((res as any).data);
        this.paying.set(false);
        this.toast.success('Payment recorded');
      },
      error: err => {
        this.paying.set(false);
        this.toast.error(err.userMessage || 'Payment failed');
      },
    });
  }

  openPrinterSetup(): void {
    this.dialog.open(PrinterSettingsDialogComponent, {
      header: 'Thermal Printer Setup (This Device)',
      width: '460px',
      modal: true,
      dismissableMask: true,
    });
  }

  async printReceipt(): Promise<void> {
    const b = this.bill();
    if (!b || this.printing()) return;
    this.printing.set(true);
    try {
      await this.printer.printBill(b);
      if (this.printer.snapshot.mode !== 'browser') {
        this.toast.success('Receipt sent to printer');
      }
    } catch (err: any) {
      this.toast.error(err?.message || 'Print failed — check Printer Setup');
    } finally {
      this.printing.set(false);
    }
  }
}
