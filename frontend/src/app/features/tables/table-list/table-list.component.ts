import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogService } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { TableService } from '../table.service';
import { SocketService } from '../../../core/services/socket.service';
import { TableFormComponent } from '../table-form/table-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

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
  private readonly socketService = inject(SocketService);
  private readonly dialog = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);

  readonly tables = signal<any[]>([]);
  readonly loading = signal(true);
  readonly deletingId = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
    this.socketService.connected.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(connected => {
      if (connected) this.load(true);
    });
    this.socketService.onTableStatusChanged().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ tableId, status }) => {
      this.tables.update(list => list.map(x => x._id === tableId ? { ...x, status } : x));
    });
    this.socketService.onBillingCompleted().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ tableId }) => {
      if (tableId) {
        this.tables.update(list => list.map(x => x._id === tableId ? { ...x, status: 'available' } : x));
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
        this.tables.set((res.data as any) || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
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
