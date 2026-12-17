import { Component, OnInit, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { CardModule } from 'primeng/card';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { TableModule } from 'primeng/table';
import { environment } from '../../../environments/environment';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-audit',
  standalone: true,
  imports: [DatePipe, CardModule, PaginatorModule, TableModule, LoadingSpinnerComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audit.component.html',
  styleUrls: ['./audit.component.scss'],
})
export class AuditComponent implements OnInit {
  private readonly http = inject(HttpClient);

  readonly logs = signal<any[]>([]);
  readonly loading = signal(true);
  readonly first = signal(0);
  readonly rowsPerPage = signal(20);
  readonly pagedLogs = computed(() =>
    this.logs().slice(this.first(), this.first() + this.rowsPerPage()),
  );

  ngOnInit(): void {
    this.http.get<any>(`${environment.apiUrl}/audit-logs`).subscribe({
      next: res => {
        this.first.set(0);
        this.logs.set(res.data || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  onPage(event: PaginatorState): void {
    this.first.set(event.first ?? 0);
    this.rowsPerPage.set(event.rows ?? 20);
  }
}
