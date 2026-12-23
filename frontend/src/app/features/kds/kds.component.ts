import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, interval, fromEvent } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogService } from 'primeng/dynamicdialog';
import { SocketService } from '../../core/services/socket.service';
import { AuthService } from '../../core/services/auth.service';
import { KotPrintDialogComponent } from '../../shared/components/kot-print-dialog/kot-print-dialog.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-kds',
  standalone: true,
  imports: [ButtonModule, CardModule, LoadingSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kds.component.html',
  styleUrls: ['./kds.component.scss'],
})
export class KdsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly socketService = inject(SocketService);
  private readonly authService = inject(AuthService);
  private audioCtx: AudioContext | null = null;
  private readonly dialog = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);

  readonly orders = signal<any[]>([]);
  readonly loading = signal(true);
  readonly refreshing = signal(false);
  readonly connected = this.socketService.connectedSignal;
  readonly now = signal(Date.now());
  canPrintKot = false;

  ngOnInit(): void {
    const role = this.authService.getCurrentUser()?.role || '';
    this.canPrintKot = role !== 'chef';
    this.loadOrders();

    interval(1000).pipe(
      filter(() => !document.hidden),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.now.set(Date.now()));

    this.socketService.onOrderNew().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ order }) => {
      if (order && !this.orders().some(x => x._id === (order as any)._id)) {
        this.orders.update(list => [...list, order]);
        this.playSound();
      }
    });

    this.socketService.onOrderUpdated().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId, changes }) => {
      this.mergeOrder(orderId, changes);
    });

    this.socketService.onOrderStatusChanged().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId, status }) => {
      if (['completed', 'cancelled'].includes(status)) {
        this.orders.update(list => list.filter(x => x._id !== orderId));
      }
    });

    this.socketService.onOrderCancelled().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId }) => {
      this.orders.update(list => list.filter(x => x._id !== orderId));
    });

    this.socketService.onBillingCompleted().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.loadOrders();
    });

    this.socketService.connected.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(c => {
      if (c) this.loadOrders(true);
    });

    this.socketService.fallbackPoll(10000, 45000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadOrders(true));
    fromEvent(window, 'focus').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadOrders(true));
  }

  loadOrders(silent = false): void {
    if (!silent) {
      if (this.orders().length === 0) this.loading.set(true);
      else this.refreshing.set(true);
    }
    this.http.get<any>(
      `${environment.apiUrl}/kds/orders`,
      silent ? { headers: { 'X-Silent-Loader': '1' } } : undefined,
    ).subscribe({
      next: res => {
        this.orders.set(res.data || []);
        this.loading.set(false);
        this.refreshing.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.refreshing.set(false);
      },
    });
  }

  printKot(order: any): void {
    this.dialog.open(KotPrintDialogComponent, {
      header: 'Kitchen Order Ticket (KOT)',
      width: '400px',
      modal: true,
      dismissableMask: true,
      data: { order },
    });
  }

  private mergeOrder(orderId: string, changes: any): void {
    this.orders.update(list => {
      const index = list.findIndex(order => order._id === orderId);
      if (index >= 0) {
        const updated = { ...list[index], ...changes };
        return ['completed', 'cancelled'].includes(updated.status)
          ? list.filter(order => order._id !== orderId)
          : list.map((order, currentIndex) => currentIndex === index ? updated : order);
      }
      if (changes?._id && !['completed', 'cancelled'].includes(changes.status)) {
        return [...list, changes];
      }
      return list;
    });
  }

  elapsed(order: any): string {
    const ms = Math.max(0, this.now() - new Date(order.createdAt).getTime());
    const mins = Math.floor(ms / 60000);
    const secs = Math.floor((ms % 60000) / 1000);
    return `${mins}m ${secs}s`;
  }

  isDelayed(order: any, minutes: number): boolean {
    return (this.now() - new Date(order.createdAt).getTime()) > minutes * 60000;
  }

  formatTableLabel(table: any): string {
    const raw = String(table?.tableNumber ?? table ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }

  private playSound(): void {
    if (localStorage.getItem('kds_sound') === 'off') return;
    try {
      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioContext();
      }
      const ctx = this.audioCtx;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => { /* ignore autoplay restriction */ });
      }
      const osc = ctx.createOscillator();
      osc.connect(ctx.destination);
      osc.frequency.value = 880;
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } catch { /* ignore */ }
  }
}
