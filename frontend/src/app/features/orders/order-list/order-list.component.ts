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
  template: `
    <div style="padding:24px">
      <!-- Filters -->
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px;align-items:center">
        <mat-form-field appearance="outline" style="width:160px">
          <mat-label>Status</mat-label>
          <mat-select [formControl]="statusFilter">
            <mat-option value="">All</mat-option>
            <mat-option value="pending">Pending</mat-option>
            <mat-option value="accepted">Accepted</mat-option>
            <mat-option value="preparing">Preparing</mat-option>
            <mat-option value="ready">Ready</mat-option>
            <mat-option value="served">Served</mat-option>
            <mat-option value="completed">Completed</mat-option>
            <mat-option value="cancelled">Cancelled</mat-option>
          </mat-select>
        </mat-form-field>
        <span class="spacer"></span>
        <button mat-raised-button color="primary" routerLink="/orders/new">
          <mat-icon>add</mat-icon> New Order
        </button>
      </div>

      <!-- Order cards grid -->
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:16px">
        <mat-card *ngFor="let order of filteredOrders; trackBy: trackById"
          [style.border-top]="'4px solid ' + statusColor(order.status)">
          <!-- Header -->
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <span style="font-weight:700;font-size:15px">{{ order.orderNumber }}</span>
            <app-status-badge [status]="order.status"></app-status-badge>
          </div>
          <div style="font-size:13px;color:#666;margin-bottom:8px">
            <mat-icon style="font-size:14px;vertical-align:middle">table_restaurant</mat-icon>
            Table {{ order.tableId?.tableNumber || order.tableId }}
            &nbsp;·&nbsp;
            <mat-icon style="font-size:14px;vertical-align:middle">person</mat-icon>
            {{ order.waiterId?.name || 'Waiter' }}
            &nbsp;·&nbsp;
            <mat-icon style="font-size:14px;vertical-align:middle">schedule</mat-icon>
            {{ order.createdAt | date:'HH:mm' }}
          </div>

          <!-- Items (just names and quantities, no status) -->
          <div style="background:#f9f9f9;border-radius:4px;padding:8px;margin-bottom:8px;max-height:120px;overflow-y:auto">
            <div *ngFor="let item of order.items" style="font-size:13px;padding:2px 0">
              {{ item.quantity }}× {{ item.menuItemSnapshot?.name }}
              <span *ngIf="item.specialInstructions" style="color:#999;font-size:11px"> — {{ item.specialInstructions }}</span>
            </div>
          </div>

          <!-- Actions -->
          <mat-card-actions style="display:flex;gap:8px;flex-wrap:wrap;padding:0">
            <!-- Status progression -->
            <ng-container [ngSwitch]="order.status">
              <button *ngSwitchCase="'pending'" mat-stroked-button color="primary"
                (click)="updateStatus(order, 'accepted')">
                <mat-icon>check</mat-icon> Accept
              </button>
              <button *ngSwitchCase="'accepted'" mat-stroked-button color="accent"
                (click)="updateStatus(order, 'preparing')">
                <mat-icon>restaurant</mat-icon> Preparing
              </button>
              <button *ngSwitchCase="'preparing'" mat-stroked-button color="accent"
                (click)="updateStatus(order, 'ready')">
                <mat-icon>done_all</mat-icon> Mark Ready
              </button>
              <button *ngSwitchCase="'ready'" mat-raised-button color="primary"
                (click)="updateStatus(order, 'served')">
                <mat-icon>room_service</mat-icon> Mark Served
              </button>
            </ng-container>

            <!-- Cancel (waiter/admin on pending/accepted) -->
            <button *ngIf="canCancel(order)" mat-stroked-button color="warn"
              (click)="cancelOrder(order)">Cancel</button>

            <!-- Generate/View bill (counter/admin) — always visible for active orders -->
            <button *ngIf="(role === 'counter_staff' || role === 'admin') && order.status !== 'cancelled'"
              mat-raised-button color="primary" (click)="generateBill(order)">
              <mat-icon>receipt</mat-icon> Bill
            </button>
          </mat-card-actions>
        </mat-card>
      </div>

      <div *ngIf="filteredOrders.length === 0" style="text-align:center;padding:48px;color:#999">
        <mat-icon style="font-size:48px;width:48px;height:48px">receipt_long</mat-icon>
        <p>No orders found</p>
      </div>
    </div>
  `,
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
      this.socketService.onOrderNew().subscribe(({ order }) => {
        this.orders.unshift(order);
        this.cdr.markForCheck();
      }),
      this.socketService.onOrderStatusChanged().subscribe(({ orderId, status }) => {
        const o = this.orders.find(x => x._id === orderId);
        if (o) { o.status = status; this.cdr.markForCheck(); }
      }),
      this.socketService.onOrderCancelled().subscribe(({ orderId }) => {
        const o = this.orders.find(x => x._id === orderId);
        if (o) { o.status = 'cancelled'; this.cdr.markForCheck(); }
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
      next: () => this.snack.open(`Order ${status}`, 'OK', { duration: 2000 }),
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
          next: () => this.snack.open('Order cancelled', 'OK', { duration: 2000 }),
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

  trackById(_: number, o: any): string { return o._id; }

  ngOnDestroy(): void { this.subs.forEach(s => s.unsubscribe()); }
}
