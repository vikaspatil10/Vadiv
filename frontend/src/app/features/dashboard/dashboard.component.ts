import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timer, switchMap, fromEvent, filter, distinctUntilChanged, forkJoin, catchError, of } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TableModule } from 'primeng/table';
import { DashboardService } from './dashboard.service';
import { ReportService } from '../reports/report.service';
import { OrderService } from '../orders/order.service';
import { SocketService } from '../../core/services/socket.service';
import { AuthService } from '../../core/services/auth.service';
import { AppSettingsService } from '../../core/services/app-settings.service';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { formatDurationReadable, getOrderTimerDisplay } from '../../core/utils/table-timer.helper';

const LIVE_STATUSES = ['pending', 'accepted', 'preparing', 'ready', 'served'];

type RangePreset = 'today' | 'yesterday' | '7d' | '14d' | '30d' | 'custom';

export interface DaySaleRow {
  date: string;
  label: string;
  shortLabel: string;
  revenue: number;
  orders: number;
  gst: number;
  discount: number;
  dineInOrders: number;
  dineInRevenue: number;
  parcelOrders: number;
  parcelRevenue: number;
  heightPct: number;
}

export interface DonutSegment {
  method: string;
  label: string;
  total: number;
  count: number;
  pct: number;
  color: string;
  dashArray: string;
  dashOffset: number;
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseIsoLocal(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    ButtonModule,
    CardModule,
    TableModule,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
})
export class DashboardComponent implements OnInit {
  private readonly dashService = inject(DashboardService);
  private readonly reportService = inject(ReportService);
  private readonly orderService = inject(OrderService);
  private readonly socketService = inject(SocketService);
  private readonly authService = inject(AuthService);
  private readonly appSettings = inject(AppSettingsService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly summary = signal<any>(null);
  readonly revenueTrend = signal<any[]>([]);
  readonly itemSales = signal<any[]>([]);
  readonly paymentMethods = signal<any[]>([]);
  readonly taxRows = signal<any[]>([]);
  readonly cancelledOrders = signal<any[]>([]);
  readonly exceptions = signal<any[]>([]);
  readonly waiterPerf = signal<any[]>([]);
  readonly liveOrders = signal<any[]>([]);

  readonly loading = signal(true);
  readonly loadingRange = signal(false);
  readonly refreshing = signal(false);
  readonly hoveredDay = signal<DaySaleRow | null>(null);
  readonly nowMs = signal(Date.now());

  readonly preset = signal<RangePreset>('7d');
  readonly fromDate = signal<string>('');
  readonly toDate = signal<string>('');
  readonly itemSearch = signal('');

  readonly isCounterStaff = computed(() => this.authService.currentUser()?.role === 'counter_staff');
  readonly branchName = computed(() => this.authService.getActiveBranchName() || this.appSettings.restaurantName());
  readonly currencySymbol = computed(() => this.appSettings.currencySymbol() || '₹');

  readonly presetOptions: Array<{ label: string; value: RangePreset }> = [
    { label: 'Today', value: 'today' },
    { label: 'Yesterday', value: 'yesterday' },
    { label: '7 Days', value: '7d' },
    { label: '14 Days', value: '14d' },
    { label: '30 Days', value: '30d' },
  ];

  readonly isSingleDay = computed(() => !!this.fromDate() && this.fromDate() === this.toDate());

  readonly rangeLabel = computed(() => {
    const f = this.fromDate();
    const t = this.toDate();
    if (!f || !t) return 'Selected Range';
    const fLabel = parseIsoLocal(f).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    if (f === t) return fLabel;
    const tLabel = parseIsoLocal(t).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    return `${fLabel} – ${tLabel}`;
  });

  // Continuous filled day-wise series for chart + table across selected From..To (capped at 90 days for chart performance)
  readonly daywiseSeries = computed<DaySaleRow[]>(() => {
    const fStr = this.fromDate();
    const tStr = this.toDate();
    if (!fStr || !tStr) return [];

    const start = parseIsoLocal(fStr);
    const end = parseIsoLocal(tStr);
    if (start > end) return [];

    const raw = this.revenueTrend();
    const map = new Map<string, any>();
    for (const row of raw) {
      if (row?.date) map.set(row.date, row);
    }

    const rows: Omit<DaySaleRow, 'heightPct'>[] = [];
    const cursor = new Date(start);
    let guard = 0;
    while (cursor <= end && guard < 92) {
      const iso = toIsoDate(cursor);
      const match = map.get(iso);
      const shortLabel = cursor.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      const label = cursor.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
      rows.push({
        date: iso,
        label,
        shortLabel,
        revenue: Number(match?.revenue) || 0,
        orders: Number(match?.orders) || 0,
        gst: Number(match?.gst) || 0,
        discount: Number(match?.discount) || 0,
        dineInOrders: Number(match?.dineInOrders) || 0,
        dineInRevenue: Number(match?.dineInRevenue) || 0,
        parcelOrders: Number(match?.parcelOrders) || 0,
        parcelRevenue: Number(match?.parcelRevenue) || 0,
      });
      cursor.setDate(cursor.getDate() + 1);
      guard++;
    }

    const maxRev = Math.max(1, ...rows.map(r => r.revenue));
    return rows.map(r => ({
      ...r,
      heightPct: r.revenue > 0 ? Math.max(6, Math.round((r.revenue / maxRev) * 100)) : 0,
    }));
  });

  readonly daywiseTableRows = computed(() => [...this.daywiseSeries()].reverse());

  readonly periodTotals = computed(() => {
    const rows = this.daywiseSeries();
    const revenue = rows.reduce((s, r) => s + r.revenue, 0);
    const orders = rows.reduce((s, r) => s + r.orders, 0);
    const gst = rows.reduce((s, r) => s + r.gst, 0);
    const discount = rows.reduce((s, r) => s + r.discount, 0);
    const dineInOrders = rows.reduce((s, r) => s + r.dineInOrders, 0);
    const dineInRevenue = rows.reduce((s, r) => s + r.dineInRevenue, 0);
    const parcelOrders = rows.reduce((s, r) => s + r.parcelOrders, 0);
    const parcelRevenue = rows.reduce((s, r) => s + r.parcelRevenue, 0);
    const avgBill = orders > 0 ? revenue / orders : 0;
    const avgDailyRevenue = rows.length > 0 ? revenue / rows.length : 0;
    const grossSales = revenue + discount;
    return {
      daysCount: rows.length,
      revenue,
      grossSales,
      orders,
      avgBill,
      gst,
      discount,
      dineInOrders,
      dineInRevenue,
      parcelOrders,
      parcelRevenue,
      avgDailyRevenue,
    };
  });

  readonly maxChartRevenue = computed(() => Math.max(0, ...this.daywiseSeries().map(r => r.revenue)));

  readonly orderTypeSplit = computed(() => {
    const pt = this.periodTotals();
    const totalSales = pt.dineInRevenue + pt.parcelRevenue;
    const totalOrders = pt.dineInOrders + pt.parcelOrders;
    return {
      dineInSales: pt.dineInRevenue,
      parcelSales: pt.parcelRevenue,
      dineInOrders: pt.dineInOrders,
      parcelOrders: pt.parcelOrders,
      dineInPct: totalSales > 0 ? Math.round((pt.dineInRevenue / totalSales) * 100) : (totalOrders > 0 ? Math.round((pt.dineInOrders / totalOrders) * 100) : 0),
      parcelPct: totalSales > 0 ? Math.round((pt.parcelRevenue / totalSales) * 100) : (totalOrders > 0 ? Math.round((pt.parcelOrders / totalOrders) * 100) : 0),
    };
  });

  // Payment mode donut chart (selected range)
  readonly paymentSegments = computed<DonutSegment[]>(() => {
    const raw: any[] = this.paymentMethods();
    const totalSum = raw.reduce((s, p) => s + (Number(p?.totalAmount) || 0), 0);
    if (totalSum <= 0) return [];

    const palette: Record<string, { label: string; color: string }> = {
      cash: { label: 'Cash', color: '#16a34a' },
      upi: { label: 'UPI', color: '#2563eb' },
      card: { label: 'Card', color: '#7c3aed' },
    };

    const circumference = 2 * Math.PI * 50;
    let cumulative = 0;

    return raw
      .filter(p => (Number(p?.totalAmount) || 0) > 0)
      .sort((a, b) => (Number(b.totalAmount) || 0) - (Number(a.totalAmount) || 0))
      .map(p => {
        const key = String(p.method || '').toLowerCase();
        const meta = palette[key] || { label: key.toUpperCase() || 'Other', color: '#f59e0b' };
        const value = Number(p.totalAmount) || 0;
        const frac = value / totalSum;
        const len = frac * circumference;
        const seg: DonutSegment = {
          method: key,
          label: meta.label,
          total: value,
          count: Number(p.count) || 0,
          pct: Math.round(frac * 100),
          color: meta.color,
          dashArray: `${len} ${circumference - len}`,
          dashOffset: -cumulative,
        };
        cumulative += len;
        return seg;
      });
  });

  readonly paymentTotal = computed(() => this.paymentSegments().reduce((s, p) => s + p.total, 0));

  readonly filteredItemSales = computed(() => {
    const q = this.itemSearch().trim().toLowerCase();
    const rows = this.itemSales();
    if (!q) return rows;
    return rows.filter(i => String(i.name || '').toLowerCase().includes(q));
  });

  readonly maxItemRevenue = computed(() => {
    const rows = this.itemSales();
    return Math.max(1, ...rows.map(i => Number(i.totalRevenue) || 0));
  });

  readonly taxTotals = computed(() => {
    const rows = this.taxRows();
    const taxable = rows.reduce((s, r) => s + (Number(r.taxableAmount) || 0), 0);
    const gst = rows.reduce((s, r) => s + (Number(r.gstAmount) || 0), 0);
    return { taxable, gst, halfGst: gst / 2 };
  });

  ngOnInit(): void {
    this.applyPresetDates('7d');

    const tick = setInterval(() => this.nowMs.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => clearInterval(tick));

    this.authService.activeBranchId$.pipe(
      filter((id): id is string => !!id),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.loading.set(true);
      this.refreshAll(false);
    });

    timer(60000, 60000).pipe(
      filter(() => !document.hidden && !!this.authService.getActiveBranchId()),
      switchMap(() => this.dashService.getSummary(true)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: res => {
        this.summary.set(res.data);
        this.loading.set(false);
      },
      error: () => { /* ignore */ },
    });

    this.socketService.connected.pipe(
      filter(connected => connected && !!this.authService.getActiveBranchId()),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.loadLiveOrders(true);
      this.refreshSummary(true);
    });

    this.socketService.onOrderNew().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ order }) => {
      this.upsertLiveOrder(order);
      this.refreshSummary(true);
    });

    this.socketService.onOrderUpdated().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId, changes }) => {
      const idx = this.liveOrders().findIndex(x => x._id === orderId);
      if (idx >= 0) {
        this.upsertLiveOrder({ ...this.liveOrders()[idx], ...(changes as any), _id: orderId });
      } else {
        this.loadLiveOrders(true);
      }
    });

    this.socketService.onOrderStatusChanged().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId, status }) => {
      if (['completed', 'cancelled'].includes(status)) {
        this.liveOrders.update(list => list.filter(x => x._id !== orderId));
      } else {
        const idx = this.liveOrders().findIndex(x => x._id === orderId);
        if (idx >= 0) this.upsertLiveOrder({ ...this.liveOrders()[idx], status });
      }
      this.refreshSummary(true);
    });

    this.socketService.onOrderCancelled().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId }) => {
      this.liveOrders.update(list => list.filter(x => x._id !== orderId));
      this.refreshSummary(true);
    });

    this.socketService.onBillingCompleted().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId }) => {
      if (orderId) {
        this.liveOrders.update(list => list.filter(x => x._id !== orderId));
      } else {
        this.loadLiveOrders(true);
      }
      this.refreshSummary(true);
      if (!this.isCounterStaff()) this.loadRangeReports();
    });

    this.socketService.onOrderSplit().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.loadLiveOrders(true);
      this.refreshSummary(true);
    });

    this.socketService.fallbackPoll(10000, 45000).pipe(
      filter(() => !!this.authService.getActiveBranchId()),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.loadLiveOrders(true));

    fromEvent(window, 'focus').pipe(
      filter(() => !!this.authService.getActiveBranchId()),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.loadLiveOrders(true);
      this.refreshSummary(true);
    });
  }

  private applyPresetDates(preset: RangePreset): void {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(today);
    const start = new Date(today);

    if (preset === 'yesterday') {
      start.setDate(today.getDate() - 1);
      end.setDate(today.getDate() - 1);
    } else if (preset === '7d') {
      start.setDate(today.getDate() - 6);
    } else if (preset === '14d') {
      start.setDate(today.getDate() - 13);
    } else if (preset === '30d') {
      start.setDate(today.getDate() - 29);
    }

    this.preset.set(preset);
    this.fromDate.set(toIsoDate(start));
    this.toDate.set(toIsoDate(end));
  }

  selectPreset(preset: RangePreset): void {
    this.applyPresetDates(preset);
    this.hoveredDay.set(null);
    if (!this.isCounterStaff()) this.loadRangeReports();
  }

  onCustomDateChange(): void {
    const f = this.fromDate();
    const t = this.toDate();
    if (!f) return;
    if (!t || f > t) {
      this.toDate.set(f);
    }
    this.preset.set('custom');
    this.hoveredDay.set(null);
    if (!this.isCounterStaff()) this.loadRangeReports();
  }

  refreshAll(silent = true): void {
    if (silent) this.refreshing.set(true);
    this.refreshSummary(silent);
    this.loadLiveOrders(silent);
    if (!this.isCounterStaff()) {
      this.loadRangeReports();
      this.dashService.getWaiterPerformance().subscribe({
        next: res => this.waiterPerf.set((res.data as any[]) || []),
        error: () => { /* ignore */ },
      });
    }
  }

  private loadRangeReports(): void {
    const from = this.fromDate();
    const to = this.toDate();
    if (!from || !to) return;

    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
    const params = { from, to, tz };
    this.loadingRange.set(true);

    forkJoin({
      trend: this.dashService.getRevenueTrend({ from, to, tz }).pipe(catchError(() => of({ data: [] }))),
      items: this.reportService.getItemSales(params).pipe(catchError(() => of({ data: [] }))),
      payments: this.reportService.getPaymentMethods(params).pipe(catchError(() => of({ data: [] }))),
      tax: this.reportService.getTaxReport(params).pipe(catchError(() => of({ data: [] }))),
      cancelled: this.reportService.getCancelledOrders(params).pipe(catchError(() => of({ data: [] }))),
      exceptions: this.reportService.getExceptions(params).pipe(catchError(() => of({ data: [] }))),
      // waiters: this.dashService.getWaiterPerformance({ from, to }).pipe(catchError(() => of({ data: [] }))),
    }).subscribe({
      next: ({ trend, items, payments, tax, cancelled, exceptions }) => {
        this.revenueTrend.set((trend as any)?.data || []);
        this.itemSales.set((items as any)?.data || []);
        this.paymentMethods.set((payments as any)?.data || []);
        this.taxRows.set((tax as any)?.data || []);
        this.cancelledOrders.set((cancelled as any)?.data || []);
        this.exceptions.set((exceptions as any)?.data || []);
        // this.waiterPerf.set((waiters as any)?.data || []);
        this.loadingRange.set(false);
        this.refreshing.set(false);
      },
      error: () => {
        this.loadingRange.set(false);
        this.refreshing.set(false);
      },
    });
  }

  exportDaywiseCsv(): void {
    const rows = this.daywiseTableRows();
    const header = ['Date', 'Orders', 'Dine-In Orders', 'Dine-In Sales', 'Parcel Orders', 'Parcel Sales', 'GST', 'Discount', 'Net Sales'];
    const lines = [
      header.join(','),
      ...rows.map(r => [
        r.date,
        r.orders,
        r.dineInOrders,
        r.dineInRevenue.toFixed(2),
        r.parcelOrders,
        r.parcelRevenue.toFixed(2),
        r.gst.toFixed(2),
        r.discount.toFixed(2),
        r.revenue.toFixed(2),
      ].join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-report-${this.fromDate()}-to-${this.toDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  openOrder(order: any): void {
    this.router.navigate(['/orders/new'], { queryParams: { orderId: order._id } });
  }

  formatTableLabel(table: any): string {
    const raw = String(table?.tableNumber ?? table ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }

  formatWaiterTime(ms: number | null | undefined): string {
    return formatDurationReadable(ms);
  }

  avgTableTimeDisplay(): string {
    return formatDurationReadable(this.summary()?.avgTableOccupancyMs);
  }

  formatOrderTimer(order: any): string {
    return getOrderTimerDisplay(order, this.nowMs());
  }

  itemSharePct(revenue: number): number {
    return Math.max(4, Math.round(((Number(revenue) || 0) / this.maxItemRevenue()) * 100));
  }

  private upsertLiveOrder(order: any): void {
    if (!order || !order._id) return;
    if (!LIVE_STATUSES.includes(order.status)) {
      this.liveOrders.update(list => list.filter(x => x._id !== order._id));
      return;
    }
    this.liveOrders.update(list => {
      const idx = list.findIndex(x => x._id === order._id);
      return idx < 0
        ? [order, ...list]
        : list.map((x, i) => i === idx ? { ...x, ...order } : x);
    });
  }

  private refreshSummary(silent = true): void {
    this.dashService.getSummary(silent).subscribe({
      next: res => {
        this.summary.set(res.data);
        this.loading.set(false);
        this.refreshing.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.refreshing.set(false);
      },
    });
  }

  private loadLiveOrders(silent = false): void {
    this.orderService.getOrders({ status: 'pending,accepted,preparing,ready,served' }, silent).subscribe({
      next: res => {
        this.liveOrders.set(
          ((res.data as any) || []).filter((order: any) => LIVE_STATUSES.includes(order.status)),
        );
      },
      error: () => { /* ignore */ },
    });
  }
}
