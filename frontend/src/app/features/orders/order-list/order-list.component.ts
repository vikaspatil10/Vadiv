import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogService } from 'primeng/dynamicdialog';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { SelectModule } from 'primeng/select';
import { TooltipModule } from 'primeng/tooltip';
import { OrderService } from '../order.service';
import { SocketService } from '../../../core/services/socket.service';
import { OrderChangeRequest, OrderChangeRequestService } from '../../../core/services/order-change-request.service';
import { ChangeRequestsQueueDialogComponent } from '../../../shared/components/change-requests-queue-dialog/change-requests-queue-dialog.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { KotPrintDialogComponent } from '../../../shared/components/kot-print-dialog/kot-print-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { getOrderTimerDisplay } from '../../../core/utils/table-timer.helper';

const ACTIVE_STATUSES = ['pending', 'accepted', 'preparing', 'ready', 'served'];
type DatePreset = 'all' | 'today' | 'yesterday' | 'week' | 'custom';

function toLocalDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseLocalDateStart(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function parseLocalDateEnd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
}

@Component({
  selector: 'app-order-list',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    ButtonModule,
    CardModule,
    PaginatorModule,
    SelectModule,
    TooltipModule,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './orderlist.html',
  styleUrls: ['./order-list.component.scss'],
})
export class OrderListComponent implements OnInit {
  private readonly orderService = inject(OrderService);
  private readonly socketService = inject(SocketService);
  private readonly changeReqService = inject(OrderChangeRequestService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private notifyAudioCtx: AudioContext | null = null;

  readonly orders = signal<any[]>([]);
  readonly loading = signal(true);
  readonly page = signal(1);
  readonly pageSize = signal(60);
  readonly totalRecords = signal(0);
  readonly cancellingId = signal<string | null>(null);
  readonly statusFilter = signal<'' | 'active' | 'completed' | 'cancelled'>('');
  readonly orderTypeFilter = signal<'' | 'dine_in' | 'parcel'>('');
  readonly datePreset = signal<DatePreset>('all');
  readonly customFromDate = signal<string>(toLocalDateInput(new Date()));
  readonly customToDate = signal<string>(toLocalDateInput(new Date()));
  readonly role = computed(() => this.authService.currentUser()?.role || '');
  readonly isWaiter = computed(() => this.role() === 'waiter');
  readonly isAdmin = computed(() => ['admin', 'super_admin'].includes(this.role()));
  readonly pendingRequests = signal<OrderChangeRequest[]>([]);
  readonly pendingCountByOrder = computed(() => {
    const map: Record<string, number> = {};
    for (const req of this.pendingRequests()) {
      const id = String(req.orderId || '');
      if (!id) continue;
      map[id] = (map[id] || 0) + 1;
    }
    return map;
  });
  readonly nowMs = signal(Date.now());

  private statusPriority(status: string): number {
    if (ACTIVE_STATUSES.includes(status)) return 0;
    if (status === 'completed') return 1;
    return 2;
  }

  readonly activeCount = computed(() => this.orders().filter(o => ACTIVE_STATUSES.includes(o.status)).length);
  readonly completedCount = computed(() => this.orders().filter(o => o.status === 'completed').length);
  readonly cancelledCount = computed(() => this.orders().filter(o => o.status === 'cancelled').length);
  readonly activeFilterCount = computed(
    () =>
      (this.statusFilter() ? 1 : 0) +
      (this.orderTypeFilter() ? 1 : 0) +
      (this.datePreset() !== 'all' ? 1 : 0),
  );

  readonly datePresetOptions = [
    { label: 'All Dates', value: 'all' as DatePreset },
    { label: 'Today', value: 'today' as DatePreset },
    { label: 'Yesterday', value: 'yesterday' as DatePreset },
    { label: 'Last 7 Days', value: 'week' as DatePreset },
    { label: 'Custom Date', value: 'custom' as DatePreset },
  ];

  readonly statusFilterOptions = computed(() => [
    { label: 'All Statuses', value: '', dot: '' },
    { label: 'Pending', value: 'active', dot: '#ef6c00' },
    { label: 'Completed', value: 'completed', dot: '#00897b' },
    { label: 'Cancelled', value: 'cancelled', dot: '#9ca3af' },
  ]);

  readonly orderTypeOptions = [
    { label: 'All Types', value: '' },
    { label: 'Dine-In', value: 'dine_in' },
    { label: 'Parcel', value: 'parcel' },
  ];

  readonly filteredOrders = computed(() => {
    const s = this.statusFilter();
    const t = this.orderTypeFilter();
    const waiterOnly = this.isWaiter();
    return this.orders()
      .filter(o => {
        const statusOk = waiterOnly
          ? ACTIVE_STATUSES.includes(o.status)
          : (!s || (s === 'active' ? ACTIVE_STATUSES.includes(o.status) : o.status === s));
        const typeOk = !t || (o.orderType || 'dine_in') === t;
        return statusOk && typeOk;
      })
      .sort((a, b) => {
        const pDiff = this.statusPriority(a.status) - this.statusPriority(b.status);
        if (pDiff !== 0) return pDiff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  });

  readonly canPrintKot = computed(() => ['waiter', 'admin', 'super_admin', 'counter_staff'].includes(this.role()));
  readonly canBill = computed(() => ['counter_staff', 'admin', 'super_admin'].includes(this.role()));

  ngOnInit(): void {
    const timerId = setInterval(() => this.nowMs.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => clearInterval(timerId));
    this.load();

    this.socketService.connected.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(connected => {
      if (connected) this.load();
    });
    this.socketService.onOrderNew().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ order }) => {
      if (this.isOrderInSelectedDateRange(order)) {
        this.upsertOrder(order);
      }
    });
    this.socketService.onOrderUpdated().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId, changes }) => {
      this.mergeOrder(orderId, changes);
    });
    this.socketService.onOrderStatusChanged().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId, status, updatedAt }) => {
      this.mergeOrder(orderId, { status, updatedAt });
    });
    this.socketService.onOrderCancelled().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId }) => {
      this.mergeOrder(orderId, { status: 'cancelled' });
    });
    this.socketService.onBillingCompleted().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId }) => {
      if (orderId) this.mergeOrder(orderId, { status: 'completed' });
      else this.load();
    });
    this.socketService.onOrderSplit().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.load();
    });
    this.socketService.on('order:change_requested').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.isAdmin()) {
        this.loadPendingChangeRequests();
        this.playChangeRequestSound();
      }
    });
    this.socketService.on('order:change_resolved').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.isAdmin()) {
        this.loadPendingChangeRequests();
        this.load(true);
      }
    });
    this.socketService.fallbackPoll(10000, 45000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load(true));
    fromEvent(window, 'focus').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load(true));
  }

  private getDateRangeBounds(): { from?: Date; to?: Date } {
    const preset = this.datePreset();
    if (preset === 'all') return {};

    const now = new Date();
    if (preset === 'today') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      return { from: start, to: end };
    }
    if (preset === 'yesterday') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999);
      return { from: start, to: end };
    }
    if (preset === 'week') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      return { from: start, to: end };
    }
    // custom
    const fromStr = this.customFromDate();
    const toStr = this.customToDate() || fromStr;
    if (!fromStr) return {};
    return {
      from: parseLocalDateStart(fromStr),
      to: parseLocalDateEnd(toStr >= fromStr ? toStr : fromStr),
    };
  }

  private isOrderInSelectedDateRange(order: any): boolean {
    const { from, to } = this.getDateRangeBounds();
    if (!from && !to) return true;
    const ms = order?.createdAt ? new Date(order.createdAt).getTime() : NaN;
    if (Number.isNaN(ms)) return false;
    if (from && ms < from.getTime()) return false;
    if (to && ms > to.getTime()) return false;
    return true;
  }

  load(silent = false): void {
    if (!silent && this.orders().length === 0) {
      this.loading.set(true);
    }
    const params: Record<string, string> = {
      page: String(this.page()),
      pageSize: String(this.pageSize()),
    };
    if (this.isWaiter()) {
      params['status'] = ACTIVE_STATUSES.join(',');
    } else if (this.statusFilter() === 'active') {
      params['status'] = ACTIVE_STATUSES.join(',');
    } else if (this.statusFilter()) {
      params['status'] = this.statusFilter();
    }
    if (this.orderTypeFilter()) {
      params['orderType'] = this.orderTypeFilter();
    }
    const { from, to } = this.getDateRangeBounds();
    if (from) params['from'] = from.toISOString();
    if (to) params['to'] = to.toISOString();

    this.orderService.getOrders(params, silent).subscribe({
      next: res => {
        const list = (res.data as any) || [];
        this.orders.set(list);
        const total = Number((res as any)?.meta?.total);
        this.totalRecords.set(Number.isFinite(total) ? total : list.length);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });

    if (this.isAdmin()) {
      this.loadPendingChangeRequests();
    }
  }

  private playChangeRequestSound(): void {
    if (localStorage.getItem('notify_sound') === 'off') return;
    try {
      if (!this.notifyAudioCtx || this.notifyAudioCtx.state === 'closed') {
        this.notifyAudioCtx = new AudioContext();
      }
      const ctx = this.notifyAudioCtx;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => { /* ignore autoplay restriction */ });
      }
      const now = ctx.currentTime;
      [660, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.18, now + i * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.18);
      });
    } catch { /* ignore */ }
  }

  private loadPendingChangeRequests(): void {
    this.changeReqService.list({ status: 'pending' }, true).subscribe({
      next: res => this.pendingRequests.set(res.data || []),
      error: () => { /* ignore */ },
    });
  }

  pendingChangeCount(orderId: string): number {
    if (!this.isAdmin() || !orderId) return 0;
    return this.pendingCountByOrder()[String(orderId)] || 0;
  }

  openOrderChangeRequests(order: any, event?: Event): void {
    event?.stopPropagation();
    const target = order.orderType === 'parcel' || !order.tableId
      ? 'Parcel'
      : this.formatTableLabel(order.tableId);
    const ref = this.dialog.open(ChangeRequestsQueueDialogComponent, {
      header: `Edit Requests · ${order.orderNumber} (${target})`,
      width: '500px',
      modal: true,
      dismissableMask: true,
      data: { orderId: order._id },
    });
    ref?.onClose.subscribe(() => {
      this.loadPendingChangeRequests();
      this.load(true);
    });
  }

  onPageChange(event: PaginatorState): void {
    const nextRows = event.rows ?? this.pageSize();
    const nextPage = Math.floor((event.first ?? 0) / nextRows) + 1;
    this.pageSize.set(nextRows);
    this.page.set(nextPage);
    this.load();
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  setStatusFilter(status: '' | 'active' | 'completed' | 'cancelled'): void {
    this.statusFilter.set(status || '');
    this.page.set(1);
    this.load();
  }

  setOrderTypeFilter(type: '' | 'dine_in' | 'parcel'): void {
    this.orderTypeFilter.set(type || '');
    this.page.set(1);
    this.load();
  }

  setDatePreset(preset: DatePreset): void {
    const next = preset || 'all';
    this.datePreset.set(next);
    if (next === 'custom' && !this.customFromDate()) {
      const today = toLocalDateInput(new Date());
      this.customFromDate.set(today);
      this.customToDate.set(today);
    }
    this.page.set(1);
    this.load();
  }

  onCustomFromChange(value: string): void {
    this.customFromDate.set(value);
    if (!this.customToDate() || (value && this.customToDate() < value)) {
      this.customToDate.set(value);
    }
    this.page.set(1);
    this.load();
  }

  onCustomToChange(value: string): void {
    this.customToDate.set(value);
    this.page.set(1);
    this.load();
  }

  clearFilters(): void {
    this.statusFilter.set('');
    this.orderTypeFilter.set('');
    this.datePreset.set('all');
    this.page.set(1);
    this.load();
  }

  formatTableLabel(table: any): string {
    const raw = String(table?.tableNumber ?? table ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }

  isActiveOrder(order: any): boolean {
    return ACTIVE_STATUSES.includes(order.status);
  }

  formatOrderTimer(order: any): string {
    return getOrderTimerDisplay(order, this.nowMs());
  }

  canEditOrder(order: any): boolean {
    if (this.isActiveOrder(order)) return true;
    return order.status === 'completed' && ['admin', 'super_admin'].includes(this.role());
  }

  openOrder(order: any): void {
    if (!this.canEditOrder(order)) return;
    this.router.navigate(['/orders/new'], { queryParams: { orderId: order._id } });
  }

  printKot(order: any, event?: Event): void {
    event?.stopPropagation();
    this.dialog.open(KotPrintDialogComponent, {
      header: 'Kitchen Order Ticket (KOT)',
      width: '400px',
      modal: true,
      dismissableMask: true,
      data: { order },
    });
  }

  canCancel(order: any): boolean {
    if (!['admin', 'super_admin', 'counter_staff'].includes(this.role())) return false;
    return ACTIVE_STATUSES.includes(order.status);
  }

  cancelOrder(order: any, event?: Event): void {
    event?.stopPropagation();
    const ref = this.dialog.open(ConfirmDialogComponent, {
      header: 'Cancel Order',
      width: '380px',
      modal: true,
      data: { message: `Cancel order ${order.orderNumber}?`, confirmLabel: 'Cancel Order' },
    });
    ref?.onClose.subscribe(ok => {
      if (!ok) return;
      this.cancellingId.set(order._id);
      this.orderService.cancelOrder(order._id, 'Cancelled by staff').subscribe({
        next: res => {
          this.cancellingId.set(null);
          const updated = (res as any).data;
          if (updated) this.upsertOrder(updated);
          else this.mergeOrder(order._id, { status: 'cancelled' });
          this.toast.success('Order cancelled');
        },
        error: err => {
          this.cancellingId.set(null);
          this.toast.error(err.error?.message || 'Failed');
        },
      });
    });
  }

  generateBill(order: any, event?: Event): void {
    event?.stopPropagation();
    this.router.navigate(['/billing', 'generate'], { queryParams: { orderId: order._id } });
  }

  statusColor(status: string): string {
    const colors: Record<string, string> = {
      pending: '#ef6c00', accepted: '#ef6c00', preparing: '#ef6c00',
      ready: '#ef6c00', served: '#ef6c00', completed: '#00897b', cancelled: '#757575',
    };
    return colors[status] || '#bdbdbd';
  }

  statusCardBg(status: string): string {
    if (status === 'completed') return '#e6f7f5';
    if (status === 'cancelled') return '#f1f3f5';
    if (ACTIVE_STATUSES.includes(status)) return '#fff4e5';
    return '#ffffff';
  }

  private upsertOrder(order: any): void {
    this.orders.update(list => {
      const index = list.findIndex(existing => existing._id === order._id);
      return index < 0
        ? [order, ...list]
        : list.map((existing, i) => i === index ? { ...existing, ...order } : existing);
    });
  }

  private mergeOrder(orderId: string, changes: any): void {
    const current = this.orders().find(order => order._id === orderId);
    if (current) this.upsertOrder({ ...current, ...changes, _id: orderId });
    else if (changes && typeof changes === 'object' && changes._id) this.upsertOrder(changes);
  }
}
