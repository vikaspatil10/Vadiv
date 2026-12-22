import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogService } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { TableService } from '../table.service';
import { OrderService } from '../../orders/order.service';
import { SocketService } from '../../../core/services/socket.service';
import { TableFormComponent } from '../table-form/table-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatElapsedTimer, getEarliestActiveOrderTime } from '../../../core/utils/table-timer.helper';

const ACTIVE_ORDER_STATUSES = ['pending', 'accepted', 'preparing', 'ready', 'served'];

@Component({
  selector: 'app-table-list',
  standalone: true,
  imports: [
    ButtonModule,
    CardModule,
    TooltipModule,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tablelist.html',
})
export class TableListComponent implements OnInit {
  private readonly tableService = inject(TableService);
  private readonly orderService = inject(OrderService);
  private readonly socketService = inject(SocketService);
  private readonly dialog = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);

  readonly tables = signal<any[]>([]);
  readonly loading = signal(true);
  readonly deletingId = signal<string | null>(null);
  readonly nowMs = signal(Date.now());

  ngOnInit(): void {
    this.load();
    const timerId = setInterval(() => this.nowMs.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => clearInterval(timerId));
    this.socketService.connected.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(connected => {
      if (connected) this.load(true);
    });
    this.socketService.onTableStatusChanged().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ tableId, status }) => {
      this.tables.update(list => list.map(x => x._id === tableId
        ? { ...x, status, occupiedSince: status === 'available' ? null : x.occupiedSince }
        : x));
    });
    this.socketService.onOrderNew().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ order }) => {
      const o: any = order;
      const tId = o?.tableId?._id || o?.tableId;
      if (!tId || o?.orderType === 'parcel') return;
      const startedAt = o?.createdAt || new Date().toISOString();
      this.tables.update(list => list.map(x => x._id === tId
        ? { ...x, status: x.status === 'available' ? 'occupied' : x.status, occupiedSince: x.occupiedSince || startedAt }
        : x));
    });
    this.socketService.onBillingCompleted().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ tableId }) => {
      if (tableId) {
        this.tables.update(list => list.map(x => x._id === tableId ? { ...x, status: 'available', occupiedSince: null } : x));
      }
    });
    this.socketService.fallbackPoll(15000, 45000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load(true));
    fromEvent(window, 'focus').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load(true));
  }

  load(silent = false): void {
    if (!silent && this.tables().length === 0) {
      this.loading.set(true);
    }
    this.tableService.getTables(undefined, silent).subscribe({
      next: res => {
        const tableList = (res.data as any) || [];
        this.tables.set(tableList);
        this.loading.set(false);
        this.orderService.getOrders(
          { status: ACTIVE_ORDER_STATUSES.join(','), pageSize: '100' },
          true,
        ).subscribe({
          next: or => {
            const orders: any[] = (or.data as any) || [];
            this.tables.update(list => list.map(t => ({
              ...t,
              occupiedSince: getEarliestActiveOrderTime(orders, t._id),
            })));
          },
          error: () => { /* ignore */ },
        });
      },
      error: () => this.loading.set(false),
    });
  }

  formatOccupiedTimer(table: any): string {
    return formatElapsedTimer(table?.occupiedSince, this.nowMs());
  }

  openForm(table?: any): void {
    const ref = this.dialog.open(TableFormComponent, {
      header: table ? 'Edit Table' : 'Add Table',
      width: '400px',
      modal: true,
      dismissableMask: true,
      data: table,
    });
    ref?.onClose.subscribe(result => { if (result) this.load(); });
  }

  formatTableLabel(tableNumber: any): string {
    const raw = String(tableNumber ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }

  isBusyTable(table: any): boolean {
    return table.status === 'occupied' || table.status === 'billing';
  }

  deleteTable(table: any): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      header: 'Delete Table',
      width: '380px',
      modal: true,
      data: { title: 'Delete Table', message: `Delete table ${table.tableNumber}?` },
    });
    ref?.onClose.subscribe(ok => {
      if (!ok) return;
      this.deletingId.set(table._id);
      this.tableService.deleteTable(table._id).subscribe({
        next: () => {
          this.deletingId.set(null);
          this.load();
        },
        error: () => this.deletingId.set(null),
      });
    });
  }
}
