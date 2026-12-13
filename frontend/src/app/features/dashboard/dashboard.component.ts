import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { timer, Subscription, switchMap } from 'rxjs';
import { DashboardService } from './dashboard.service';
import { OrderService } from '../orders/order.service';
import { SocketService } from '../../core/services/socket.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
})
export class DashboardComponent implements OnInit, OnDestroy {
  summary: any = null;
  waiterPerf: any[] = [];
  liveOrders: any[] = [];
  isCounterStaff = false;
  private subs: Subscription[] = [];

  constructor(
    private dashService: DashboardService,
    private orderService: OrderService,
    private socketService: SocketService,
    private authService: AuthService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.isCounterStaff = this.authService.getCurrentUser()?.role === 'counter_staff';

    // Auto-refresh summary every 60s
    this.subs.push(
      timer(0, 60000).pipe(switchMap(() => this.dashService.getSummary())).subscribe(res => {
        this.summary = res.data;
        this.cdr.markForCheck();
      }),
    );

    if (!this.isCounterStaff) {
      this.dashService.getWaiterPerformance().subscribe(res => {
        this.waiterPerf = (res.data as any[]) || [];
        this.cdr.markForCheck();
      });
    }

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
