import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { timer, Subscription, switchMap } from 'rxjs';
import { DashboardService } from './dashboard.service';
import { OrderService } from '../orders/order.service';
import { SocketService } from '../../core/services/socket.service';

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="padding:24px">

      <!-- KPI Cards -->
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:16px;margin-bottom:24px">
        <mat-card style="text-align:center;padding:20px;border-top:4px solid #1565c0">
          <div style="font-size:32px;font-weight:700;color:#1565c0">₹{{ summary?.totalSales | number:'1.0-0' }}</div>
          <div style="color:#666;margin-top:4px;font-size:13px">Today's Sales</div>
        </mat-card>
        <mat-card style="text-align:center;padding:20px;border-top:4px solid #2e7d32">
          <div style="font-size:32px;font-weight:700;color:#2e7d32">{{ summary?.totalOrders }}</div>
          <div style="color:#666;margin-top:4px;font-size:13px">Total Orders</div>
        </mat-card>
        <mat-card style="text-align:center;padding:20px;border-top:4px solid #e65100">
          <div style="font-size:32px;font-weight:700;color:#e65100">{{ summary?.pendingCount }}</div>
          <div style="color:#666;margin-top:4px;font-size:13px">Pending</div>
        </mat-card>
        <mat-card style="text-align:center;padding:20px;border-top:4px solid #880e4f">
          <div style="font-size:32px;font-weight:700;color:#880e4f">{{ summary?.preparingCount }}</div>
          <div style="color:#666;margin-top:4px;font-size:13px">Preparing</div>
        </mat-card>
        <mat-card style="text-align:center;padding:20px;border-top:4px solid #4a148c">
          <div style="font-size:32px;font-weight:700;color:#4a148c">₹{{ summary?.weeklyRevenue | number:'1.0-0' }}</div>
          <div style="color:#666;margin-top:4px;font-size:13px">Weekly Revenue</div>
        </mat-card>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:24px">

        <!-- Live Orders Feed -->
        <mat-card>
          <mat-card-title style="font-size:16px;margin-bottom:12px">
            <mat-icon style="vertical-align:middle;margin-right:4px">receipt_long</mat-icon>
            Live Orders
            <span style="font-size:12px;color:#666;margin-left:8px">({{ liveOrders.length }} active)</span>
          </mat-card-title>
          <div style="max-height:320px;overflow-y:auto">
            <div *ngFor="let order of liveOrders"
              style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f0f0f0">
              <div>
                <div style="font-weight:600;font-size:13px">{{ order.orderNumber }}</div>
                <div style="font-size:12px;color:#666">Table {{ order.tableId?.tableNumber }} · {{ order.createdAt | date:'HH:mm' }}</div>
              </div>
              <app-status-badge [status]="order.status"></app-status-badge>
            </div>
            <div *ngIf="liveOrders.length === 0" style="text-align:center;padding:24px;color:#999;font-size:13px">
              No active orders
            </div>
          </div>
        </mat-card>

        <!-- Top Items -->
        <mat-card>
          <mat-card-title style="font-size:16px;margin-bottom:12px">
            <mat-icon style="vertical-align:middle;margin-right:4px">star</mat-icon>
            Top Items Today
          </mat-card-title>
          <div *ngFor="let item of summary?.topItems; let i = index"
            style="display:flex;align-items:center;padding:8px 0;border-bottom:1px solid #f0f0f0">
            <span style="width:24px;height:24px;background:#1a237e;color:#fff;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;margin-right:12px">{{ i+1 }}</span>
            <span style="flex:1;font-size:13px">{{ item.name }}</span>
            <span style="font-weight:600;color:#1565c0">{{ item.totalQty }} sold</span>
          </div>
          <div *ngIf="!summary?.topItems?.length" style="text-align:center;padding:24px;color:#999;font-size:13px">
            No data yet
          </div>
        </mat-card>
      </div>

      <!-- Waiter Performance -->
      <mat-card *ngIf="waiterPerf?.length">
        <mat-card-title style="font-size:16px;margin-bottom:12px">
          <mat-icon style="vertical-align:middle;margin-right:4px">people</mat-icon>
          Waiter Performance Today
        </mat-card-title>
        <mat-table [dataSource]="waiterPerf">
          <ng-container matColumnDef="name">
            <mat-header-cell *matHeaderCellDef>Waiter</mat-header-cell>
            <mat-cell *matCellDef="let r">{{ r.waiterName }}</mat-cell>
          </ng-container>
          <ng-container matColumnDef="orders">
            <mat-header-cell *matHeaderCellDef>Orders Served</mat-header-cell>
            <mat-cell *matCellDef="let r">{{ r.ordersServed }}</mat-cell>
          </ng-container>
          <ng-container matColumnDef="avg">
            <mat-header-cell *matHeaderCellDef>Avg Order Value</mat-header-cell>
            <mat-cell *matCellDef="let r">₹{{ r.avgOrderValue | number:'1.0-0' }}</mat-cell>
          </ng-container>
          <mat-header-row *matHeaderRowDef="['name','orders','avg']"></mat-header-row>
          <mat-row *matRowDef="let row; columns: ['name','orders','avg']"></mat-row>
        </mat-table>
      </mat-card>
    </div>
  `,
})
export class DashboardComponent implements OnInit, OnDestroy {
  summary: any = null;
  waiterPerf: any[] = [];
  liveOrders: any[] = [];
  private subs: Subscription[] = [];

  constructor(
    private dashService: DashboardService,
    private orderService: OrderService,
    private socketService: SocketService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    // Auto-refresh summary every 60s
    this.subs.push(
      timer(0, 60000).pipe(switchMap(() => this.dashService.getSummary())).subscribe(res => {
        this.summary = res.data;
        this.cdr.markForCheck();
      }),
    );

    this.dashService.getWaiterPerformance().subscribe(res => {
      this.waiterPerf = (res.data as any[]) || [];
      this.cdr.markForCheck();
    });

    // Load live orders
    this.loadLiveOrders();

    // Real-time order updates
    this.subs.push(
      this.socketService.connected.subscribe(connected => {
        if (connected) this.loadLiveOrders();
      }),
      this.socketService.onOrderNew().subscribe(({ order }) => {
        this.liveOrders.unshift(order);
        this.cdr.markForCheck();
      }),
      this.socketService.onOrderStatusChanged().subscribe(({ orderId, status }) => {
        const o = this.liveOrders.find(x => x._id === orderId);
        if (o) o.status = status;
        if (status === 'completed' || status === 'cancelled') {
          this.liveOrders = this.liveOrders.filter(x => x._id !== orderId);
        }
        this.cdr.markForCheck();
      }),
    );
  }

  private loadLiveOrders(): void {
    this.orderService.getOrders({ status: 'pending,accepted,preparing,ready,served' } as any).subscribe(res => {
      this.liveOrders = ((res.data as any) || []).filter((order: any) =>
        ['pending', 'accepted', 'preparing', 'ready', 'served'].includes(order.status)
      );
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void { this.subs.forEach(s => s.unsubscribe()); }
}
