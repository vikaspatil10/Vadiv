import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, TitleCasePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogService } from 'primeng/dynamicdialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { BillingService } from '../billing.service';
import { AppSettingsService } from '../../../core/services/app-settings.service';
import { OrderChangeRequest, OrderChangeRequestService } from '../../../core/services/order-change-request.service';
import { SocketService } from '../../../core/services/socket.service';
import { ThermalPrinterService } from '../../../core/services/thermal-printer.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { PrinterSettingsDialogComponent } from '../../../shared/components/printer-settings-dialog/printer-settings-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { getBillPaymentDetails, getBillTotalQuantity } from '../../../core/utils/bill-display.helper';

@Component({
  selector: 'app-billing-generate',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    TitleCasePipe,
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
  templateUrl: 'billinggenerate.html',
  styleUrls: ['./billing-generate.component.scss'],
})
export class BillingGenerateComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly billingService = inject(BillingService);
  private readonly printer = inject(ThermalPrinterService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly appSettings = inject(AppSettingsService);
  private readonly changeReqService = inject(OrderChangeRequestService);
  private readonly socketService = inject(SocketService);
  private readonly destroyRef = inject(DestroyRef);

  orderId = '';
  readonly bill = signal<any>(null);
  readonly pendingRequests = signal<OrderChangeRequest[]>([]);
  readonly loading = signal(true);
  readonly errorMsg = signal('');
  readonly paying = signal(false);
  readonly showPartialAmount = signal(false);
  readonly applyingDiscount = signal(false);
  readonly printing = signal(false);

  readonly restaurantName = this.appSettings.restaurantName;
  readonly currencySymbol = computed(() => (this.appSettings.currencySymbol() || '').trim());
  readonly invoiceFooter = this.appSettings.invoiceFooter;
  readonly maxDiscountPct = computed(() => this.appSettings.settings().maxDiscountPercentage ?? 20);

  readonly discountTypes = computed(() => [
    { label: 'No Discount', value: 'none' },
    { label: 'Percentage (%)', value: 'percentage' },
    { label: `Fixed (${this.currencySymbol() || 'Amt'})`, value: 'fixed' },
  ]);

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

  readonly discountForm: FormGroup = this.fb.group({
    discountType: ['none'],
    discountValue: [0, Validators.min(0)],
  });

  readonly payForm: FormGroup = this.fb.group({
    method: ['upi', Validators.required],
    amount: [null, [Validators.required, Validators.min(0.01)]],
  });

  ngOnInit(): void {
    this.orderId = this.route.snapshot.queryParamMap.get('orderId') || '';

    if (!this.orderId) {
      this.loading.set(false);
      this.errorMsg.set('No order selected for billing.');
      return;
    }

    this.loadOrAutoGenerateBill();
    this.loadPendingRequests();

    this.socketService.on<{ request: any }>('order:change_requested').pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ request }) => {
      if (String(request?.orderId) === String(this.orderId)) this.loadPendingRequests();
    });

    this.socketService.on<{ request: any }>('order:change_resolved').pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ request }) => {
      if (String(request?.orderId) === String(this.orderId)) {
        this.loadPendingRequests();
        if (request?.status === 'approved') {
          this.loadOrAutoGenerateBill();
        }
      }
    });
  }

  private loadPendingRequests(): void {
    if (!this.orderId) return;
    this.changeReqService.list({ status: 'pending', orderId: this.orderId }, true).subscribe({
      next: res => this.pendingRequests.set(res.data || []),
      error: () => { /* ignore */ },
    });
  }

  private loadOrAutoGenerateBill(): void {
    this.loading.set(true);
    this.errorMsg.set('');
    this.billingService.getBillByOrderId(this.orderId).subscribe({
      next: res => {
        const existing = (res as any).data;
        if (existing && existing.status !== 'cancelled') {
          this.setBill(existing);
          this.loading.set(false);
        } else {
          this.autoGenerateBill();
        }
      },
      error: err => {
        if (err?.status === 404) {
          this.autoGenerateBill();
        } else {
          this.loading.set(false);
          this.errorMsg.set(err?.userMessage || err?.error?.message || 'Could not load bill for this order.');
        }
      },
    });
  }

  private autoGenerateBill(): void {
    this.billingService.generateBill({ orderId: this.orderId, discountType: 'none', discountValue: 0 }).subscribe({
      next: res => {
        this.setBill((res as any).data);
        this.loading.set(false);
      },
      error: err => {
        this.loading.set(false);
        this.errorMsg.set(err.userMessage || err.error?.message || 'Could not load or generate bill for this order.');
      },
    });
  }

  private setBill(bill: any): void {
    this.bill.set(bill);
    if (bill) {
      this.discountForm.patchValue({
        discountType: bill.discountType || 'none',
        discountValue: bill.discountValue || 0,
      });
      this.payForm.patchValue({ amount: Number((Number(bill.grandTotal) || 0).toFixed(2)) });
      this.showPartialAmount.set(false);
    }
  }

  applyDiscount(): void {
    const b = this.bill();
    if (!b || this.applyingDiscount()) return;
    this.applyingDiscount.set(true);
    const { discountType, discountValue } = this.discountForm.value;
    const cleanValue = discountType === 'none' ? 0 : Math.max(0, Number(discountValue) || 0);

    this.billingService.updateDiscount(b._id, { discountType, discountValue: cleanValue }).subscribe({
      next: res => {
        this.setBill((res as any).data);
        this.applyingDiscount.set(false);
        this.toast.success('Discount updated');
      },
      error: err => {
        this.applyingDiscount.set(false);
        this.toast.error(err.userMessage || err.error?.message || 'Could not update discount');
      },
    });
  }

  pay(): void {
    const b = this.bill();
    if (!b || this.paying() || this.payForm.invalid) return;
    if (this.pendingRequests().length > 0 && b.status === 'unpaid') {
      this.toast.error('Resolve pending change request (Approve/Reject) before collecting payment');
      return;
    }
    this.executePayment(b);
  }

  private executePayment(b: any): void {
    this.paying.set(true);
    const { method, amount } = this.payForm.value;
    this.billingService.recordPayment(b._id, [{ method, amount }]).subscribe({
      next: res => {
        this.setBill((res as any).data);
        this.paying.set(false);
        this.toast.success('Payment collected! Table is now available.');
      },
      error: err => {
        this.paying.set(false);
        this.toast.error(err.userMessage || err.error?.message || 'Payment failed');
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

  async print(): Promise<void> {
    const b = this.bill();
    if (!b || this.printing()) return;
    if (this.pendingRequests().length > 0 && b.status === 'unpaid') {
      this.toast.error('Resolve pending change request (Approve/Reject) before printing the bill');
      return;
    }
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

  formatTableLabel(tableNumber: any): string {
    const raw = String(tableNumber ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }

  readonly paymentSummary = computed(() => getBillPaymentDetails(this.bill()));
  readonly totalQuantity = computed(() => getBillTotalQuantity(this.bill()));
}
