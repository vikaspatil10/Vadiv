import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Subscription, fromEvent } from 'rxjs';
import { TableService } from '../table.service';
import { SocketService } from '../../../core/services/socket.service';
import { TableFormComponent } from '../table-form/table-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';

@Component({
  selector: 'app-table-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl:'./tablelist.html',
})
export class TableListComponent implements OnInit, OnDestroy {
  tables: any[] = [];
  loading = true;
  deletingId: string | null = null;
  private subs: Subscription[] = [];

  constructor(
    private tableService: TableService,
    private socketService: SocketService,
    private dialog: MatDialog,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.load();
    this.subs.push(
      this.socketService.connected.subscribe(connected => {
        if (connected) this.load(true);
      }),
      this.socketService.onTableStatusChanged().subscribe(({ tableId, status }) => {
        this.tables = this.tables.map(x => x._id === tableId ? { ...x, status } : x);
        this.cdr.markForCheck();
      }),
      this.socketService.onBillingCompleted().subscribe(({ tableId }) => {
        if (tableId) {
          this.tables = this.tables.map(x => x._id === tableId ? { ...x, status: 'available' } : x);
          this.cdr.markForCheck();
        }
      }),
      this.socketService.fallbackPoll(15000, 45000).subscribe(() => this.load(true)),
      fromEvent(window, 'focus').subscribe(() => this.load(true)),
    );
  }

  load(silent = false): void {
    if (!silent && this.tables.length === 0) {
      this.loading = true;
      this.cdr.markForCheck();
    }
    this.tableService.getTables(undefined, silent).subscribe({
      next: res => {
        this.tables = (res.data as any) || [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  openForm(table?: any): void {
    const ref = this.dialog.open(TableFormComponent, {
      width: '400px',
      maxWidth: 'calc(100vw - 32px)',
      data: table,
    });
    ref.afterClosed().subscribe(result => { if (result) this.load(); });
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
      data: { title: 'Delete Table', message: `Delete table ${table.tableNumber}?` },
    });
    ref.afterClosed().subscribe(ok => {
      if (ok) {
        this.deletingId = table._id;
        this.cdr.markForCheck();
        this.tableService.deleteTable(table._id).subscribe({
          next: () => {
            this.deletingId = null;
            this.load();
          },
          error: () => {
            this.deletingId = null;
            this.cdr.markForCheck();
          },
        });
      }
    });
  }

  ngOnDestroy(): void { this.subs.forEach(s => s.unsubscribe()); }
}
