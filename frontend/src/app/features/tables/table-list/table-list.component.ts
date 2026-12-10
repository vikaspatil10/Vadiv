import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Subscription } from 'rxjs';
import { TableService } from '../table.service';
import { SocketService } from '../../../core/services/socket.service';
import { TableFormComponent } from '../table-form/table-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';

@Component({
  selector: 'app-table-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="padding:24px">
      <div style="display:flex;align-items:center;margin-bottom:16px">
        <h2 style="margin:0">Tables</h2>
        <span class="spacer"></span>
        <button mat-raised-button color="primary" (click)="openForm()">
          <mat-icon>add</mat-icon> Add Table
        </button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:16px">
        <mat-card *ngFor="let table of tables" style="cursor:pointer">
          <mat-card-title>Table {{ table.tableNumber }}</mat-card-title>
          <mat-card-subtitle>{{ table.section }} · {{ table.capacity }} seats</mat-card-subtitle>
          <app-status-badge [status]="table.status"></app-status-badge>
          <mat-card-actions>
            <button mat-icon-button (click)="openForm(table)"><mat-icon>edit</mat-icon></button>
            <button mat-icon-button color="warn" (click)="deleteTable(table)"><mat-icon>delete</mat-icon></button>
          </mat-card-actions>
        </mat-card>
      </div>
    </div>
  `,
})
export class TableListComponent implements OnInit, OnDestroy {
  tables: any[] = [];
  private sub!: Subscription;

  constructor(
    private tableService: TableService,
    private socketService: SocketService,
    private dialog: MatDialog,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.load();
    this.sub = this.socketService.onTableStatusChanged().subscribe(({ tableId, status }) => {
      const t = this.tables.find(x => x._id === tableId);
      if (t) { t.status = status; this.cdr.markForCheck(); }
    });
  }

  load(): void {
    this.tableService.getTables().subscribe(res => {
      this.tables = (res.data as any) || [];
      this.cdr.markForCheck();
    });
  }

  openForm(table?: any): void {
    const ref = this.dialog.open(TableFormComponent, { width: '400px', data: table });
    ref.afterClosed().subscribe(result => { if (result) this.load(); });
  }

  deleteTable(table: any): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Delete Table', message: `Delete table ${table.tableNumber}?` },
    });
    ref.afterClosed().subscribe(ok => { if (ok) this.tableService.deleteTable(table._id).subscribe(() => this.load()); });
  }

  ngOnDestroy(): void { this.sub?.unsubscribe(); }
}
