import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { timer, Subscription, switchMap, fromEvent, filter, distinctUntilChanged } from 'rxjs';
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
  loading = true;
  isCounterStaff = false;
  private subs: Subscription[] = [];

  constructor(
    private dashService: DashboardService,
    private orderService: OrderService,
    private socketService: SocketService,
    private authService: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.isCounterStaff = this.authService.getCurrentUser()?.role === 'counter_staff';

    // Wait for an active branchId before loading branch-scoped dashboard data
    this.subs.push(
      this.authService.activeBranchId$.pipe(
        filter((id): id is string => !!id),
        distinctUntilChanged(),
      ).subscribe(() => {
        this.loading = true;
        this.cdr.markForCheck();
        this.refreshSummary(false);
        this.loadLiveOrders();
        if (!this.isCounterStaff) {
          this.dashService.getWaiterPerformance().subscribe({
            next: res => {
              this.waiterPerf = (res.data as any[]) || [];
              this.cdr.markForCheck();
            },
            error: () => { /* ignore */ },
          });
        }
      }),
      timer(60000, 60000).pipe(
        filter(() => !document.hidden && !!this.authService.getActiveBranchId()),
        switchMap(() => this.dashService.getSummary(true)),
      ).subscribe({
        next: res => {
          this.summary = res.data;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: () => { /* ignore */ },
      }),
    );

    // Real-time order updates + resilient background sync
    this.subs.push(
      this.socketService.connected.subscribe(connected => {
        if (connected && this.authService.getActiveBranchId()) {
          this.loadLiveOrders(true);
          this.refreshSummary(true);
        }
      }),
      this.socketService.onOrderNew().subscribe(({ order }) => {
        this.upsertLiveOrder(order);
        this.refreshSummary();
        this.cdr.markForCheck();
      }),
      this.socketService.onOrderUpdated().subscribe(({ orderId, changes }) => {
        const existing = this.liveOrders.find(x => x._id === orderId);
        if (existing) {
          this.upsertLiveOrder({ ...existing, ...(changes as any), _id: orderId });
        } else if (changes && typeof changes === 'object') {
          this.upsertLiveOrder({ ...(changes as any), _id: orderId });
        }
        this.cdr.markForCheck();
      }),
      this.socketService.onOrderStatusChanged().subscribe(({ orderId, status }) => {
        if (status === 'completed' || status === 'cancelled') {
          this.liveOrders = this.liveOrders.filter(x => x._id !== orderId);
        } else {
          this.liveOrders = this.liveOrders.map(x => x._id === orderId ? { ...x, status } : x);
        }
        this.refreshSummary();
        this.cdr.markForCheck();
      }),
      this.socketService.onOrderCancelled().subscribe(({ orderId }) => {
        this.liveOrders = this.liveOrders.filter(x => x._id !== orderId);
        this.refreshSummary();
        this.cdr.markForCheck();
      }),
      this.socketService.onBillingCompleted().subscribe(({ orderId }) => {
        if (orderId) {
          this.liveOrders = this.liveOrders.filter(x => x._id !== orderId);
        } else {
          this.loadLiveOrders();
        }
        this.refreshSummary();
        this.cdr.markForCheck();
      }),
      this.socketService.onOrderSplit().subscribe(() => {
        this.loadLiveOrders();
        this.refreshSummary();
      }),
      this.socketService.fallbackPoll(10000, 45000).pipe(filter(() => !!this.authService.getActiveBranchId())).subscribe(() => this.loadLiveOrders(true)),
      fromEvent(window, 'focus').pipe(filter(() => !!this.authService.getActiveBranchId())).subscribe(() => {
        this.loadLiveOrders(true);
        this.refreshSummary(true);
      }),
    );
  }

  openOrder(order: any): void {
    this.router.navigate(['/orders/new'], { queryParams: { orderId: order._id } });
  }

  formatTableLabel(table: any): string {
    const raw = String(table?.tableNumber ?? table ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }

  private upsertLiveOrder(order: any): void {
    if (!order || !order._id) return;
    if (!['pending', 'accepted', 'preparing', 'ready', 'served'].includes(order.status)) {
      this.liveOrders = this.liveOrders.filter(x => x._id !== order._id);
      return;
    }
    const idx = this.liveOrders.findIndex(x => x._id === order._id);
    if (idx < 0) this.liveOrders = [order, ...this.liveOrders];
    else this.liveOrders = this.liveOrders.map((x, i) => i === idx ? { ...x, ...order } : x);
  }

  private refreshSummary(silent = true): void {
    this.dashService.getSummary(silent).subscribe({
      next: res => {
        this.summary = res.data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  private loadLiveOrders(silent = false): void {
    this.orderService.getOrders({ status: 'pending,accepted,preparing,ready,served' }, silent).subscribe({
      next: res => {
        this.liveOrders = ((res.data as any) || []).filter((order: any) =>
          ['pending', 'accepted', 'preparing', 'ready', 'served'].includes(order.status)
        );
        this.cdr.markForCheck();
      },
      error: () => { /* ignore */ },
    });
  }

  ngOnDestroy(): void { this.subs.forEach(s => s.unsubscribe()); }
}
