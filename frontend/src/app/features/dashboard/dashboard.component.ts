import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timer, switchMap, fromEvent, filter, distinctUntilChanged } from 'rxjs';
import { CardModule } from 'primeng/card';
import { TableModule } from 'primeng/table';
import { DashboardService } from './dashboard.service';
import { OrderService } from '../orders/order.service';
import { SocketService } from '../../core/services/socket.service';
import { AuthService } from '../../core/services/auth.service';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

const LIVE_STATUSES = ['pending', 'accepted', 'preparing', 'ready', 'served'];

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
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
  private readonly orderService = inject(OrderService);
  private readonly socketService = inject(SocketService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly summary = signal<any>(null);
  readonly waiterPerf = signal<any[]>([]);
  readonly liveOrders = signal<any[]>([]);
  readonly loading = signal(true);
  readonly isCounterStaff = computed(() => this.authService.currentUser()?.role === 'counter_staff');

  ngOnInit(): void {
    this.authService.activeBranchId$.pipe(
      filter((id): id is string => !!id),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.loading.set(true);
      this.refreshSummary(false);
      this.loadLiveOrders();
      if (!this.isCounterStaff()) {
        this.dashService.getWaiterPerformance().subscribe({
          next: res => this.waiterPerf.set((res.data as any[]) || []),
          error: () => { /* ignore */ },
        });
      }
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
      },
      error: () => this.loading.set(false),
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
