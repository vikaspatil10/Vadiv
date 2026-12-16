import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { Subscription, fromEvent } from 'rxjs';
import { OrderService } from '../order.service';
import { SocketService } from '../../../core/services/socket.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { KotPrintDialogComponent } from '../../../shared/components/kot-print-dialog/kot-print-dialog.component';
import { AuthService } from '../../../core/services/auth.service';

const ACTIVE_STATUSES = ['pending', 'accepted', 'preparing', 'ready', 'served'];

@Component({
  selector: 'app-order-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './orderlist.html',
  styleUrls: ['./order-list.component.scss'],
})
export class OrderListComponent implements OnInit, OnDestroy {
  orders: any[] = [];
  loading = true;
  cancellingId: string | null = null;
  statusFilter: '' | 'active' | 'completed' | 'cancelled' = '';
  orderTypeFilter: '' | 'dine_in' | 'parcel' = '';
  mobileFiltersOpen = false;
  role = '';
  private subs: Subscription[] = [];

  private statusPriority(status: string): number {
    if (ACTIVE_STATUSES.includes(status)) return 0;
    if (status === 'completed') return 1;
    return 2;
  }

  get activeCount(): number {
    return this.orders.filter(o => ACTIVE_STATUSES.includes(o.status)).length;
  }

  get completedCount(): number {
    return this.orders.filter(o => o.status === 'completed').length;
  }

  get cancelledCount(): number {
    return this.orders.filter(o => o.status === 'cancelled').length;
  }

  get filteredOrders(): any[] {
    const s = this.statusFilter;
    const t = this.orderTypeFilter;
    return this.orders
      .filter(o => {
        const statusOk = !s || (s === 'active' ? ACTIVE_STATUSES.includes(o.status) : o.status === s);
        const typeOk = !t || (o.orderType || 'dine_in') === t;
        return statusOk && typeOk;
      })
      .sort((a, b) => {
        const pDiff = this.statusPriority(a.status) - this.statusPriority(b.status);
        if (pDiff !== 0) return pDiff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }

  get canPrintKot(): boolean {
    return ['waiter', 'admin', 'super_admin', 'counter_staff'].includes(this.role);
  }

  get canBill(): boolean {
    return ['counter_staff', 'admin', 'super_admin'].includes(this.role);
  }

  constructor(
    private orderService: OrderService,
    private socketService: SocketService,
    private authService: AuthService,
    private router: Router,
    private snack: MatSnackBar,
    private dialog: MatDialog,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.role = this.authService.getCurrentUser()?.role || '';
    this.load();

    this.subs.push(
      this.socketService.connected.subscribe(connected => {
        if (connected) this.load();
      }),
      this.socketService.onOrderNew().subscribe(({ order }) => {
        this.upsertOrder(order);
        this.cdr.markForCheck();
      }),
      this.socketService.onOrderUpdated().subscribe(({ orderId, changes }) => {
        this.mergeOrder(orderId, changes);
      }),
      this.socketService.onOrderStatusChanged().subscribe(({ orderId, status, updatedAt }) => {
        this.mergeOrder(orderId, { status, updatedAt });
      }),
      this.socketService.onOrderCancelled().subscribe(({ orderId }) => {
        this.mergeOrder(orderId, { status: 'cancelled' });
      }),
      this.socketService.onBillingCompleted().subscribe(({ orderId }) => {
        if (orderId) this.mergeOrder(orderId, { status: 'completed' });
        else this.load();
      }),
      this.socketService.onOrderSplit().subscribe(() => {
        this.load();
      }),
      this.socketService.fallbackPoll(10000, 45000).subscribe(() => this.load(true)),
      fromEvent(window, 'focus').subscribe(() => this.load(true)),
    );
  }

  load(silent = false): void {
    if (!silent && this.orders.length === 0) {
      this.loading = true;
      this.cdr.markForCheck();
    }
    this.orderService.getOrders({ pageSize: '100' }, silent).subscribe({
      next: res => {
        this.orders = (res.data as any) || [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  get activeFilterCount(): number {
    return (this.statusFilter ? 1 : 0) + (this.orderTypeFilter ? 1 : 0);
  }

  setStatusFilter(status: '' | 'active' | 'completed' | 'cancelled'): void {
    this.statusFilter = status;
    this.cdr.markForCheck();
  }

  setOrderTypeFilter(type: '' | 'dine_in' | 'parcel'): void {
    this.orderTypeFilter = type;
    this.cdr.markForCheck();
  }

  toggleMobileFilters(): void {
    this.mobileFiltersOpen = !this.mobileFiltersOpen;
    this.cdr.markForCheck();
  }

  clearFilters(): void {
    this.statusFilter = '';
    this.orderTypeFilter = '';
    this.cdr.markForCheck();
  }

  formatTableLabel(table: any): string {
    const raw = String(table?.tableNumber ?? table ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }

  isActiveOrder(order: any): boolean {
    return ACTIVE_STATUSES.includes(order.status);
  }

  openOrder(order: any): void {
    if (!this.isActiveOrder(order)) return;
    this.router.navigate(['/orders/new'], { queryParams: { orderId: order._id } });
  }

  printKot(order: any, event?: Event): void {
    event?.stopPropagation();
    this.dialog.open(KotPrintDialogComponent, {
      width: '400px',
      maxWidth: 'calc(100vw - 32px)',
      data: { order },
    });
  }

  canCancel(order: any): boolean {
    if (!['waiter', 'admin', 'super_admin', 'counter_staff'].includes(this.role)) return false;
    return ACTIVE_STATUSES.includes(order.status);
  }

  cancelOrder(order: any, event?: Event): void {
    event?.stopPropagation();
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Cancel Order', message: `Cancel order ${order.orderNumber}?`, confirmLabel: 'Cancel Order' },
    });
    ref.afterClosed().subscribe(ok => {
      if (ok) {
        this.cancellingId = order._id;
        this.cdr.markForCheck();
        this.orderService.cancelOrder(order._id, 'Cancelled by staff').subscribe({
          next: res => {
            this.cancellingId = null;
            const updated = (res as any).data;
            if (updated) this.upsertOrder(updated);
            else this.mergeOrder(order._id, { status: 'cancelled' });
            this.snack.open('Order cancelled', 'OK', { duration: 2000 });
            this.cdr.markForCheck();
          },
          error: err => {
            this.cancellingId = null;
            this.snack.open(err.error?.message || 'Failed', 'OK', { duration: 4000 });
            this.cdr.markForCheck();
          },
        });
      }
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
    const index = this.orders.findIndex(existing => existing._id === order._id);
    if (index < 0) this.orders = [order, ...this.orders];
    else this.orders = this.orders.map((existing, i) => i === index ? { ...existing, ...order } : existing);
  }

  private mergeOrder(orderId: string, changes: any): void {
    const current = this.orders.find(order => order._id === orderId);
    if (current) this.upsertOrder({ ...current, ...changes, _id: orderId });
    else if (changes && typeof changes === 'object' && changes._id) this.upsertOrder(changes);
    this.cdr.markForCheck();
  }

  trackById(_: number, o: any): string { return o._id; }

  ngOnDestroy(): void { this.subs.forEach(s => s.unsubscribe()); }
}
