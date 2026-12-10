import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { interval, Subscription } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { SocketService } from '../../core/services/socket.service';
import { OrderService } from '../orders/order.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-kds',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="padding:16px">
      <div *ngIf="!connected" style="background:#f44336;color:#fff;padding:8px 16px;border-radius:4px;margin-bottom:12px">
        ⚠ Disconnected — reconnecting…
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px">
        <!-- Pending -->
        <div>
          <h3 style="text-align:center;background:#fff3e0;padding:8px;border-radius:4px">Pending ({{ pending.length }})</h3>
          <div *ngFor="let order of pending; trackBy: trackById">
            <mat-card [style.border-left]="isDelayed(order, 5) ? '4px solid #ff9800' : '4px solid #e0e0e0'" style="margin-bottom:12px">
              <mat-card-title style="font-size:14px">{{ order.orderNumber }}</mat-card-title>
              <mat-card-subtitle>Table {{ order.tableId?.tableNumber }} · {{ order.waiterId?.name }}</mat-card-subtitle>
              <div *ngFor="let item of order.items" style="font-size:13px;padding:2px 0">
                {{ item.quantity }}× {{ item.menuItemSnapshot?.name }}
                <span *ngIf="item.specialInstructions" style="color:#666;font-size:11px"> ({{ item.specialInstructions }})</span>
              </div>
              <div style="font-size:11px;color:#999;margin-top:4px">{{ elapsed(order) }}</div>
              <mat-card-actions>
                <button mat-raised-button color="primary" (click)="updateStatus(order, 'accepted')">Accept</button>
              </mat-card-actions>
            </mat-card>
          </div>
        </div>

        <!-- Preparing (accepted + preparing) -->
        <div>
          <h3 style="text-align:center;background:#fce4ec;padding:8px;border-radius:4px">Preparing ({{ preparing.length }})</h3>
          <div *ngFor="let order of preparing; trackBy: trackById">
            <mat-card [style.border-left]="isDelayed(order, 15) ? '4px solid #f44336' : '4px solid #e0e0e0'" style="margin-bottom:12px">
              <mat-card-title style="font-size:14px">{{ order.orderNumber }}</mat-card-title>
              <mat-card-subtitle>Table {{ order.tableId?.tableNumber }}</mat-card-subtitle>
              <div *ngFor="let item of order.items" style="font-size:13px;padding:2px 0">
                {{ item.quantity }}× {{ item.menuItemSnapshot?.name }}
              </div>
              <div style="font-size:11px;color:#999;margin-top:4px">{{ elapsed(order) }}</div>
              <mat-card-actions>
                <!-- accepted → preparing first, then preparing → ready -->
                <button *ngIf="order.status === 'accepted'" mat-raised-button color="accent"
                  (click)="updateStatus(order, 'preparing')">Start Preparing</button>
                <button *ngIf="order.status === 'preparing'" mat-raised-button color="accent"
                  (click)="updateStatus(order, 'ready')">Mark Ready</button>
              </mat-card-actions>
            </mat-card>
          </div>
        </div>

        <!-- Ready -->
        <div>
          <h3 style="text-align:center;background:#e8f5e9;padding:8px;border-radius:4px">Ready ({{ ready.length }})</h3>
          <div *ngFor="let order of ready; trackBy: trackById">
            <mat-card style="margin-bottom:12px;border-left:4px solid #4caf50">
              <mat-card-title style="font-size:14px">{{ order.orderNumber }}</mat-card-title>
              <mat-card-subtitle>Table {{ order.tableId?.tableNumber }}</mat-card-subtitle>
              <div style="font-size:11px;color:#999;margin-top:4px">{{ elapsed(order) }}</div>
            </mat-card>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class KdsComponent implements OnInit, OnDestroy {
  orders: any[] = [];
  connected = true;
  private subs: Subscription[] = [];
  private ticker!: Subscription;

  get pending(): any[] { return this.orders.filter(o => o.status === 'pending'); }
  get preparing(): any[] { return this.orders.filter(o => o.status === 'preparing' || o.status === 'accepted'); }
  get ready(): any[] { return this.orders.filter(o => o.status === 'ready'); }

  constructor(
    private http: HttpClient,
    private socketService: SocketService,
    private orderService: OrderService,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.loadOrders();

    // Tick every second to update elapsed times
    this.ticker = interval(1000).subscribe(() => this.cdr.markForCheck());

    this.subs.push(
      this.socketService.onOrderNew().subscribe(({ order }) => { this.orders.push(order); this.playSound(); this.cdr.markForCheck(); }),
      this.socketService.onOrderUpdated().subscribe(({ orderId, changes }) => { this.mergeOrder(orderId, changes); }),
      this.socketService.onOrderStatusChanged().subscribe(({ orderId, status }) => {
        const o = this.orders.find(x => x._id === orderId);
        if (o) { o.status = status; this.cdr.markForCheck(); }
        if (['completed', 'cancelled', 'served'].includes(status)) {
          this.orders = this.orders.filter(x => x._id !== orderId);
          this.cdr.markForCheck();
        }
      }),
      this.socketService.onOrderCancelled().subscribe(({ orderId }) => {
        this.orders = this.orders.filter(x => x._id !== orderId);
        this.cdr.markForCheck();
      }),
      this.socketService.connected.subscribe(c => {
        this.connected = c;
        if (c) this.loadOrders();
        this.cdr.markForCheck();
      }),
    );
  }

  loadOrders(): void {
    this.http.get<any>(`${environment.apiUrl}/kds/orders`).subscribe(res => {
      this.orders = res.data || [];
      this.cdr.markForCheck();
    });
  }

  updateStatus(order: any, status: string): void {
    this.orderService.updateStatus(order._id, status).subscribe({
      next: (res: any) => {
        const updated = res.data;
        if (updated) this.mergeOrder(order._id, updated);
        else {
          const current = this.orders.find(item => item._id === order._id);
          if (current) current.status = status;
          if (['completed', 'cancelled', 'served'].includes(status)) {
            this.orders = this.orders.filter(item => item._id !== order._id);
          }
          this.cdr.markForCheck();
        }
      },
      error: (error) => {
        this.snack.open(error.error?.message || 'Could not update order status', 'OK', { duration: 3500 });
      },
    });
  }

  private mergeOrder(orderId: string, changes: any): void {
    const index = this.orders.findIndex(order => order._id === orderId);
    if (index >= 0) {
      const updated = { ...this.orders[index], ...changes };
      this.orders = ['completed', 'cancelled', 'served'].includes(updated.status)
        ? this.orders.filter(order => order._id !== orderId)
        : this.orders.map((order, currentIndex) => currentIndex === index ? updated : order);
    } else if (changes?._id && !['completed', 'cancelled', 'served'].includes(changes.status)) {
      this.orders = [...this.orders, changes];
    }
    this.cdr.markForCheck();
  }

  elapsed(order: any): string {
    const ms = Date.now() - new Date(order.createdAt).getTime();
    const mins = Math.floor(ms / 60000);
    const secs = Math.floor((ms % 60000) / 1000);
    return `${mins}m ${secs}s`;
  }

  isDelayed(order: any, minutes: number): boolean {
    return (Date.now() - new Date(order.createdAt).getTime()) > minutes * 60000;
  }

  trackById(_: number, o: any): string { return o._id; }

  private playSound(): void {
    if (localStorage.getItem('kds_sound') === 'off') return;
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      osc.connect(ctx.destination);
      osc.frequency.value = 880;
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } catch { /* ignore */ }
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.ticker?.unsubscribe();
  }
}
