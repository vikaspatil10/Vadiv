import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { interval, Subscription, fromEvent } from 'rxjs';
import { SocketService } from '../../core/services/socket.service';
import { AuthService } from '../../core/services/auth.service';
import { KotPrintDialogComponent } from '../../shared/components/kot-print-dialog/kot-print-dialog.component';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-kds',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kds.component.html',
  styleUrls: ['./kds.component.scss'],
})
export class KdsComponent implements OnInit, OnDestroy {
  orders: any[] = [];
  loading = true;
  refreshing = false;
  connected = true;
  canPrintKot = false;
  private subs: Subscription[] = [];
  private ticker!: Subscription;

  constructor(
    private http: HttpClient,
    private socketService: SocketService,
    private authService: AuthService,
    private dialog: MatDialog,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    const role = this.authService.getCurrentUser()?.role || '';
    this.canPrintKot = role !== 'chef';
    this.loadOrders();

    this.ticker = interval(1000).subscribe(() => this.cdr.markForCheck());

    this.subs.push(
      this.socketService.onOrderNew().subscribe(({ order }) => {
        if (order && !(this.orders.some(x => x._id === (order as any)._id))) {
          this.orders = [...this.orders, order];
          this.playSound();
          this.cdr.markForCheck();
        }
      }),
      this.socketService.onOrderUpdated().subscribe(({ orderId, changes }) => {
        this.mergeOrder(orderId, changes);
      }),
      this.socketService.onOrderStatusChanged().subscribe(({ orderId, status }) => {
        if (['completed', 'cancelled'].includes(status)) {
          this.orders = this.orders.filter(x => x._id !== orderId);
          this.cdr.markForCheck();
        }
      }),
      this.socketService.onOrderCancelled().subscribe(({ orderId }) => {
        this.orders = this.orders.filter(x => x._id !== orderId);
        this.cdr.markForCheck();
      }),
      this.socketService.onBillingCompleted().subscribe(() => {
        this.loadOrders();
      }),
      this.socketService.connected.subscribe(c => {
        this.connected = c;
        if (c) this.loadOrders(true);
        this.cdr.markForCheck();
      }),
      this.socketService.fallbackPoll(10000, 45000).subscribe(() => this.loadOrders(true)),
      fromEvent(window, 'focus').subscribe(() => this.loadOrders(true)),
    );
  }

  loadOrders(silent = false): void {
    if (!silent) {
      if (this.orders.length === 0) this.loading = true;
      else this.refreshing = true;
      this.cdr.markForCheck();
    }
    this.http.get<any>(
      `${environment.apiUrl}/kds/orders`,
      silent ? { headers: { 'X-Silent-Loader': '1' } } : undefined,
    ).subscribe({
      next: res => {
        this.orders = res.data || [];
        this.loading = false;
        this.refreshing = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.refreshing = false;
        this.cdr.markForCheck();
      },
    });
  }

  printKot(order: any): void {
    this.dialog.open(KotPrintDialogComponent, {
      width: '400px',
      maxWidth: 'calc(100vw - 32px)',
      data: { order },
    });
  }

  private mergeOrder(orderId: string, changes: any): void {
    const index = this.orders.findIndex(order => order._id === orderId);
    if (index >= 0) {
      const updated = { ...this.orders[index], ...changes };
      this.orders = ['completed', 'cancelled'].includes(updated.status)
        ? this.orders.filter(order => order._id !== orderId)
        : this.orders.map((order, currentIndex) => currentIndex === index ? updated : order);
    } else if (changes?._id && !['completed', 'cancelled'].includes(changes.status)) {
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

  formatTableLabel(table: any): string {
    const raw = String(table?.tableNumber ?? table ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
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
