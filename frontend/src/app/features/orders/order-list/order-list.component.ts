import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormControl } from '@angular/forms';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { Subscription } from 'rxjs';
import { OrderService } from '../order.service';
import { SocketService } from '../../../core/services/socket.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-order-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .order-page { padding: 24px; }
    .order-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr)); gap:16px; }
    @media (max-width: 760px) {
      .order-page { padding: 12px; }
      .order-grid { grid-template-columns:minmax(0,1fr); gap:10px; }
      .order-actions button { flex:1 1 calc(50% - 8px); min-height:44px; }
      .filter-row { gap:8px !important; }
      .status-filter { width:min(42vw,160px) !important; }
    }
  `],
  templateUrl: './orderlist.html',
})
export class OrderListComponent implements OnInit, OnDestroy {
  orders: any[] = [];
  statusFilter = new FormControl('');
  role = '';
  private subs: Subscription[] = [];

  get filteredOrders(): any[] {
    const s = this.statusFilter.value;
    return s ? this.orders.filter(o => o.status === s) : this.orders;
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
      this.statusFilter.valueChanges.subscribe(() => this.cdr.markForCheck()),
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
    );
  }

  load(): void {
    this.orderService.getOrders({ pageSize: '100' } as any).subscribe(res => {
      this.orders = (res.data as any) || [];
      this.cdr.markForCheck();
    });
  }

  updateStatus(order: any, status: string): void {
    this.orderService.updateStatus(order._id, status).subscribe({
      next: res => {
        const updated = (res as any).data;
        if (updated) this.upsertOrder(updated);
        else this.mergeOrder(order._id, { status });
        this.snack.open(`Order ${status}`, 'OK', { duration: 2000 });
        this.cdr.markForCheck();
      },
      error: err => this.snack.open(err.error?.message || 'Failed', 'OK', { duration: 4000 }),
    });
  }

  canCancel(order: any): boolean {
    if (this.role === 'admin') return !['completed', 'cancelled'].includes(order.status);
    return ['pending', 'accepted'].includes(order.status);
  }

  cancelOrder(order: any): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Cancel Order', message: `Cancel order ${order.orderNumber}?`, confirmLabel: 'Cancel Order' },
    });
    ref.afterClosed().subscribe(ok => {
      if (ok) {
        this.orderService.cancelOrder(order._id, 'Cancelled by staff').subscribe({
          next: res => {
            const updated = (res as any).data;
            if (updated) this.upsertOrder(updated);
            else this.mergeOrder(order._id, { status: 'cancelled' });
            this.snack.open('Order cancelled', 'OK', { duration: 2000 });
            this.cdr.markForCheck();
          },
          error: err => this.snack.open(err.error?.message || 'Failed', 'OK', { duration: 4000 }),
        });
      }
    });
  }

  generateBill(order: any): void {
    // Use Angular Router to avoid losing the in-memory access token
    import('@angular/router').then(() => {});
    this.router.navigate(['/billing', 'generate'], { queryParams: { orderId: order._id } });
  }

  statusColor(status: string): string {
    const colors: Record<string, string> = {
      pending: '#ff9800', accepted: '#2196f3', preparing: '#e91e63',
      ready: '#4caf50', served: '#9c27b0', completed: '#009688', cancelled: '#9e9e9e',
    };
    return colors[status] || '#e0e0e0';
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
