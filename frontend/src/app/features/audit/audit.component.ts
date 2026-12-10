import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-audit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="padding:24px">
      <h2>Audit Logs</h2>
      <mat-table [dataSource]="logs">
        <ng-container matColumnDef="actorId">
          <mat-header-cell *matHeaderCellDef>Actor</mat-header-cell>
          <mat-cell *matCellDef="let r">{{ r.actorId?.name || r.actorId }}</mat-cell>
        </ng-container>
        <ng-container matColumnDef="actionType">
          <mat-header-cell *matHeaderCellDef>Action</mat-header-cell>
          <mat-cell *matCellDef="let r"><app-status-badge [status]="r.actionType"></app-status-badge></mat-cell>
        </ng-container>
        <ng-container matColumnDef="resourceType">
          <mat-header-cell *matHeaderCellDef>Resource</mat-header-cell>
          <mat-cell *matCellDef="let r">{{ r.resourceType }}</mat-cell>
        </ng-container>
        <ng-container matColumnDef="createdAt">
          <mat-header-cell *matHeaderCellDef>Time</mat-header-cell>
          <mat-cell *matCellDef="let r">{{ r.createdAt | date:'short' }}</mat-cell>
        </ng-container>
        <mat-header-row *matHeaderRowDef="cols"></mat-header-row>
        <mat-row *matRowDef="let row; columns: cols"></mat-row>
      </mat-table>
      <mat-paginator [pageSize]="20" [pageSizeOptions]="[10,20,50]"></mat-paginator>
    </div>
  `,
})
export class AuditComponent implements OnInit {
  logs: any[] = [];
  cols = ['actorId', 'actionType', 'resourceType', 'createdAt'];

  constructor(private http: HttpClient, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.http.get<any>(`${environment.apiUrl}/audit-logs`).subscribe(res => {
      this.logs = res.data || [];
      this.cdr.markForCheck();
    });
  }
}
