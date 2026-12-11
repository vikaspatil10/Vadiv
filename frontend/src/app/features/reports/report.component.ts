import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { ReportService } from './report.service';

@Component({
  selector: 'app-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl:'./reports.html'
})
export class ReportComponent implements OnInit {
  form!: FormGroup;
  rows: any[] = [];
  columns: string[] = [];

  constructor(
    private fb: FormBuilder,
    private reportService: ReportService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.form = this.fb.group({ reportType: ['sales-summary'], from: [''], to: [''] });
  }

  private getParams(): Record<string, string> {
    const v = this.form.value;
    const p: Record<string, string> = { reportType: v.reportType };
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

  load(): void {
    const { reportType, from, to } = this.form.value;
    const p: Record<string, string> = {};
    if (from) p['from'] = this.formatDate(from);
    if (to) p['to'] = this.formatDate(to);

    const reportFns: Record<string, (p: Record<string, string>) => any> = {
      'sales-summary': (params) => this.reportService.getSalesSummary(params),
      'item-sales': (params) => this.reportService.getItemSales(params),
      'payment-methods': (params) => this.reportService.getPaymentMethods(params),
      'cancelled-orders': (params) => this.reportService.getCancelledOrders(params),
      'tax': (params) => this.reportService.getTaxReport(params),
    };

    const obs = reportFns[reportType as string];
    if (!obs) return;

    obs(p).subscribe((res: any) => {
      const data = Array.isArray(res.data) ? res.data : [res.data];
      this.rows = data;
      this.columns = data.length ? Object.keys(data[0]) : [];
      this.cdr.markForCheck();
    });
  }

  exportFile(format: 'pdf' | 'xlsx'): void {
    const params = { ...this.getParams(), format };
    this.reportService.exportReport(params).subscribe(blob => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `report.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }
}
