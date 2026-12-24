import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { OrderChangeRequest, OrderChangeRequestService } from '../../../core/services/order-change-request.service';
import { SocketService } from '../../../core/services/socket.service';
import { ToastService } from '../../../core/services/toast.service';
import { LoadingSpinnerComponent } from '../loading-spinner/loading-spinner.component';

@Component({
  selector: 'app-change-requests-queue-dialog',
  standalone: true,
  imports: [DatePipe, ButtonModule, LoadingSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display:flex;flex-direction:column;gap:10px;min-height:120px;max-height:65vh;overflow:auto">
      @if (loading()) {
        <app-loading-spinner></app-loading-spinner>
      } @else if (requests().length === 0) {
        <div style="text-align:center;padding:28px 16px;color:#64748b">
          <i class="pi pi-check-circle" style="font-size:28px;color:#16a34a;margin-bottom:6px;display:block"></i>
          No pending change requests
        </div>
      } @else {
        @for (r of requests(); track r._id) {
          <div style="border:1px solid #e2e8f0;border-left:4px solid #f59e0b;border-radius:8px;padding:10px 12px;background:#fffbeb">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <strong style="font-size:13.5px;color:#0f172a">
                {{ r.orderNumber }}
                <span style="color:#64748b;font-weight:600">
                  · {{ r.orderType === 'parcel' ? 'Parcel' : ('Table ' + (r.tableNumber || '-')) }}
                </span>
              </strong>
              <span style="font-size:11.5px;color:#64748b">{{ r.createdAt | date:'dd MMM, h:mm a' }}</span>
            </div>

            <div style="margin-top:5px;font-size:13px;color:#1e293b">
              @if (r.requestType === 'remove_item') {
                <span style="color:#b91c1c;font-weight:700">Remove Item:</span>
                {{ r.itemName }} (×{{ r.currentQuantity }})
              } @else if (r.requestType === 'update_quantity') {
                <span style="color:#1d4ed8;font-weight:700">Change Qty:</span>
                {{ r.itemName }} (<strong>{{ r.currentQuantity }} → {{ r.requestedQuantity }}</strong>)
              } @else {
                <span style="color:#b91c1c;font-weight:700">Cancel Order</span>
              }
            </div>

            <div style="margin-top:4px;font-size:12px;color:#475569">
              <strong>By:</strong> {{ r.requestedByName || 'Waiter' }} ·
              <!-- <strong>Reason:</strong> {{ r.reason }} -->
            </div>

            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
              <p-button
                label="Reject"
                icon="pi pi-times"
                size="small"
                severity="danger"
                [outlined]="true"
                [disabled]="busyId() === r._id"
                (onClick)="reject(r)"></p-button>
              <p-button
                label="Approve"
                icon="pi pi-check"
                size="small"
                severity="success"
                [loading]="busyId() === r._id"
                [disabled]="busyId() === r._id"
                (onClick)="approve(r)"></p-button>
            </div>
          </div>
        }
      }
    </div>

    <div class="p-dialog-actions" style="margin-top:12px">
      <p-button label="Close" size="small" [text]="true" (onClick)="dialogRef.close()"></p-button>
    </div>
  `,
})
export class ChangeRequestsQueueDialogComponent implements OnInit {
  readonly dialogRef = inject(DynamicDialogRef);
  private readonly config = inject(DynamicDialogConfig);
  private readonly service = inject(OrderChangeRequestService);
  private readonly socketService = inject(SocketService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly orderId: string | undefined = this.config.data?.orderId || undefined;

  readonly loading = signal(true);
  readonly busyId = signal<string | null>(null);
  readonly requests = signal<OrderChangeRequest[]>([]);

  ngOnInit(): void {
    this.load();
    this.socketService.on('order:change_requested').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
    this.socketService.on('order:change_resolved').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
  }

  load(): void {
    const params: { status: string; orderId?: string } = { status: 'pending' };
    if (this.orderId) params.orderId = this.orderId;
    this.service.list(params, true).subscribe({
      next: res => {
        this.requests.set(res.data || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  approve(req: OrderChangeRequest): void {
    this.busyId.set(req._id);
    this.service.approve(req._id).subscribe({
      next: () => {
        this.busyId.set(null);
        const remaining = this.requests().filter(item => item._id !== req._id);
        this.requests.set(remaining);
        this.service.refreshPendingCount();
        this.toast.success(`Approved request for ${req.orderNumber}`);
        if (this.orderId && remaining.length === 0) {
          this.dialogRef.close({ resolved: true });
        }
      },
      error: err => {
        this.busyId.set(null);
        this.toast.error(err?.userMessage || err?.error?.message || 'Could not approve request');
      },
    });
  }

  reject(req: OrderChangeRequest): void {
    this.busyId.set(req._id);
    this.service.reject(req._id).subscribe({
      next: () => {
        this.busyId.set(null);
        const remaining = this.requests().filter(item => item._id !== req._id);
        this.requests.set(remaining);
        this.service.refreshPendingCount();
        this.toast.info(`Rejected request for ${req.orderNumber} — order kept as is`);
        if (this.orderId && remaining.length === 0) {
          this.dialogRef.close({ resolved: true });
        }
      },
      error: err => {
        this.busyId.set(null);
        this.toast.error(err?.userMessage || err?.error?.message || 'Could not reject request');
      },
    });
  }
}
