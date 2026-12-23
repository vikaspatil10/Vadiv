import { Component, OnInit, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { ReportService } from './report.service';
import { AppSettingsService } from '../../core/services/app-settings.service';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';

interface DayWiseRevenue {
  date: string;
  totalRevenue: number;
}

interface SalesSummaryData {
  dailyTotal: number;
  monthlyTotal: number;
  selectedTotal: number;
  dayWise: DayWiseRevenue[];
}

@Component({
  selector: 'app-report',
  standalone: true,
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    ButtonModule,
    CardModule,
    DatePickerModule,
    SelectModule,
    TableModule,
    LoadingSpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports.html',
  styleUrls: ['./report.component.scss'],
})
export class ReportComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly reportService = inject(ReportService);
  private readonly appSettings = inject(AppSettingsService);

  readonly reportTypeOptions = [
    { label: 'Sales Summary', value: 'sales-summary' },
    { label: 'Item Sales', value: 'item-sales' },
    { label: 'Payment Methods', value: 'payment-methods' },
    { label: 'Cancelled Orders', value: 'cancelled-orders' },
    { label: 'Tax / GST', value: 'tax' },
  ];

  readonly form: FormGroup = this.fb.group({ reportType: ['sales-summary'], from: [null], to: [null] });
  readonly rows = signal<any[]>([]);
  readonly columns = signal<string[]>([]);
  readonly summary = signal<SalesSummaryData | null>(null);
  readonly currencySymbol = computed(() => this.appSettings.currencySymbol() || '₹');
  readonly loaded = signal(false);
  readonly loading = signal(false);
  readonly exporting = signal<'pdf' | 'xlsx' | null>(null);

  get isSalesSummary(): boolean {
    return this.form?.get('reportType')?.value === 'sales-summary';
  }

  get selectedRangeLabel(): string {
    const { from, to } = this.form?.value || {};
    if (!from && !to) return 'All Dates';
    const f = from ? this.formatDate(from) : 'Start';
    const t = to ? this.formatDate(to) : 'Today';
    return `${f} to ${t}`;
  }

  ngOnInit(): void {
    this.load();
  }

  private getParams(): Record<string, string> {
    const v = this.form.value;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
    const p: Record<string, string> = { reportType: v.reportType, tz };
    if (v.from) p['from'] = this.formatDate(v.from);
    if (v.to) p['to'] = this.formatDate(v.to);
    return p;
  }

  private formatDate(value: Date | string): string {
    if (!value) return '';
    if (typeof value === 'string') return value;
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  onReportTypeChange(): void {
    this.load();
  }

  clearDates(): void {
    this.form.patchValue({ from: null, to: null });
    this.load();
  }

  load(): void {
    const { reportType, from, to } = this.form.value;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
    const p: Record<string, string> = { tz };
    if (from) p['from'] = this.formatDate(from);
    if (to) p['to'] = this.formatDate(to);

    if (reportType === 'sales-summary') {
      this.loading.set(true);
      this.reportService.getSalesSummary(p).subscribe({
        next: (res: any) => {
          const data = (res.data || {}) as SalesSummaryData;
          const summaryData: SalesSummaryData = {
            dailyTotal: data.dailyTotal ?? 0,
            monthlyTotal: data.monthlyTotal ?? 0,
            selectedTotal: data.selectedTotal ?? 0,
            dayWise: Array.isArray(data.dayWise) ? data.dayWise : [],
          };
          this.summary.set(summaryData);
          this.rows.set(summaryData.dayWise);
          this.columns.set(['date', 'totalRevenue']);
          this.loaded.set(true);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
      return;
    }

    this.summary.set(null);
    const reportFns: Record<string, (params: Record<string, string>) => any> = {
      'item-sales': (params) => this.reportService.getItemSales(params),
      'payment-methods': (params) => this.reportService.getPaymentMethods(params),
      'cancelled-orders': (params) => this.reportService.getCancelledOrders(params),
      'tax': (params) => this.reportService.getTaxReport(params),
    };

    const obs = reportFns[reportType as string];
    if (!obs) return;

    this.loading.set(true);
    obs(p).subscribe({
      next: (res: any) => {
        const data = Array.isArray(res.data) ? res.data : (res.data ? [res.data] : []);
        this.rows.set(data);
        this.columns.set(data.length ? Object.keys(data[0]) : []);
        this.loaded.set(true);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  headerLabel(col: string): string {
    const labels: Record<string, string> = {
      date: 'Date',
      totalRevenue: 'Total Revenue',
      name: 'Item Name',
      quantitySold: 'Quantity Sold',
      method: 'Payment Method',
      totalAmount: 'Total Amount',
      count: 'Transactions',
      orderNumber: 'Order #',
      table: 'Table',
      waiter: 'Waiter',
      cancelledBy: 'Cancelled By',
      reason: 'Reason',
      cancelledAt: 'Cancelled At',
      gstRate: 'GST Rate',
      taxableAmount: 'Taxable Amount',
      gstAmount: 'GST Amount',
    };
    return labels[col] || col;
  }

  formatCell(col: string, val: any): string {
    if (val === null || val === undefined) return '—';
    if (['totalRevenue', 'totalAmount', 'taxableAmount', 'gstAmount'].includes(col)) {
      return `${this.currencySymbol()}${Number(val).toFixed(2)}`;
    }
    if (col === 'gstRate') {
      return `${(Number(val) * 100).toFixed(0)}%`;
    }
    if (col === 'cancelledAt') {
      return new Date(val).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
    }
    return String(val);
  }

  exportFile(format: 'pdf' | 'xlsx'): void {
    if (this.exporting()) return;
    this.exporting.set(format);
    const params = { ...this.getParams(), format };
    this.reportService.exportReport(params).subscribe({
      next: blob => {
        this.exporting.set(null);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${this.form.value.reportType}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.exporting.set(null),
    });
  }
}
