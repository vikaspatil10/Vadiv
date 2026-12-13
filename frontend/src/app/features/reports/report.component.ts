import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { ReportService } from './report.service';
import { AppSettingsService } from '../../core/services/app-settings.service';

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
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports.html',
})
export class ReportComponent implements OnInit {
  form!: FormGroup;
  rows: any[] = [];
  columns: string[] = [];
  summary: SalesSummaryData | null = null;
  currencySymbol = '₹';
  loaded = false;
  loading = false;
  exporting: 'pdf' | 'xlsx' | null = null;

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

  constructor(
    private fb: FormBuilder,
    private reportService: ReportService,
    private appSettings: AppSettingsService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.form = this.fb.group({ reportType: ['sales-summary'], from: [''], to: [''] });
    this.appSettings.settings$.subscribe(s => {
      this.currencySymbol = s.currencySymbol || '₹';
      this.cdr.markForCheck();
    });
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
    this.form.patchValue({ from: '', to: '' });
    this.load();
  }

  load(): void {
    const { reportType, from, to } = this.form.value;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
    const p: Record<string, string> = { tz };
    if (from) p['from'] = this.formatDate(from);
    if (to) p['to'] = this.formatDate(to);

    if (reportType === 'sales-summary') {
      this.loading = true;
      this.cdr.markForCheck();
      this.reportService.getSalesSummary(p).subscribe({
        next: (res: any) => {
          const data = (res.data || {}) as SalesSummaryData;
          this.summary = {
            dailyTotal: data.dailyTotal ?? 0,
            monthlyTotal: data.monthlyTotal ?? 0,
            selectedTotal: data.selectedTotal ?? 0,
            dayWise: Array.isArray(data.dayWise) ? data.dayWise : [],
          };
          this.rows = this.summary.dayWise;
          this.columns = ['date', 'totalRevenue'];
          this.loaded = true;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.loading = false;
          this.cdr.markForCheck();
        },
      });
      return;
    }

    this.summary = null;
    const reportFns: Record<string, (params: Record<string, string>) => any> = {
      'item-sales': (params) => this.reportService.getItemSales(params),
      'payment-methods': (params) => this.reportService.getPaymentMethods(params),
      'cancelled-orders': (params) => this.reportService.getCancelledOrders(params),
      'tax': (params) => this.reportService.getTaxReport(params),
    };

    const obs = reportFns[reportType as string];
    if (!obs) return;

    this.loading = true;
    this.cdr.markForCheck();
    obs(p).subscribe({
      next: (res: any) => {
        const data = Array.isArray(res.data) ? res.data : (res.data ? [res.data] : []);
        this.rows = data;
        this.columns = data.length ? Object.keys(data[0]) : [];
        this.loaded = true;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.cdr.markForCheck();
      },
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
      return `${this.currencySymbol}${Number(val).toFixed(2)}`;
    }
    if (col === 'gstRate') {
      return `${(Number(val) * 100).toFixed(0)}%`;
    }
    if (col === 'cancelledAt') {
      return new Date(val).toLocaleString();
    }
    return String(val);
  }

  exportFile(format: 'pdf' | 'xlsx'): void {
    if (this.exporting) return;
    this.exporting = format;
    this.cdr.markForCheck();
    const params = { ...this.getParams(), format };
    this.reportService.exportReport(params).subscribe({
      next: blob => {
        this.exporting = null;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${this.form.value.reportType}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
        this.cdr.markForCheck();
      },
      error: () => {
        this.exporting = null;
        this.cdr.markForCheck();
      },
    });
  }
}
