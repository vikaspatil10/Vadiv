import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { ReportService } from './report.service';

@Component({
  selector: 'app-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="padding:24px">
      <h2>Reports</h2>
      <mat-card style="margin-bottom:24px">
        <form [formGroup]="form" style="display:flex;gap:12px;flex-wrap:wrap;align-items:center">
          <mat-form-field appearance="outline">
            <mat-label>Report Type</mat-label>
            <mat-select formControlName="reportType">
              <mat-option value="sales-summary">Sales Summary</mat-option>
              <mat-option value="item-sales">Item Sales</mat-option>
              <mat-option value="payment-methods">Payment Methods</mat-option>
              <mat-option value="cancelled-orders">Cancelled Orders</mat-option>
              <mat-option value="tax">Tax / GST</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>From</mat-label>
            <input matInput type="date" formControlName="from">
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>To</mat-label>
            <input matInput type="date" formControlName="to">
          </mat-form-field>
          <button mat-raised-button color="primary" (click)="load()">Run</button>
          <button mat-stroked-button (click)="exportFile('pdf')">Export PDF</button>
          <button mat-stroked-button (click)="exportFile('xlsx')">Export XLSX</button>
        </form>
      </mat-card>

      <mat-card *ngIf="rows.length">
        <mat-table [dataSource]="rows">
          <ng-container *ngFor="let col of columns" [matColumnDef]="col">
            <mat-header-cell *matHeaderCellDef>{{ col }}</mat-header-cell>
            <mat-cell *matCellDef="let row">{{ row[col] }}</mat-cell>
          </ng-container>
          <mat-header-row *matHeaderRowDef="columns"></mat-header-row>
          <mat-row *matRowDef="let row; columns: columns"></mat-row>
        </mat-table>
        <mat-paginator [pageSize]="20" [pageSizeOptions]="[10,20,50]"></mat-paginator>
      </mat-card>
    </div>
  `,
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
    if (v.from) p['from'] = v.from;
    if (v.to) p['to'] = v.to;
    return p;
  }

  load(): void {
    const { reportType, from, to } = this.form.value;
    const p: Record<string, string> = {};
    if (from) p['from'] = from;
    if (to) p['to'] = to;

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
