import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { OrderChangeRequestService } from '../../../core/services/order-change-request.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-change-request-dialog',
  standalone: true,
  imports: [FormsModule, ButtonModule, InputTextModule, TextareaModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display:flex;flex-direction:column;gap:12px">
      <div style="padding:8px 10px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px">
        <strong>{{ item?.menuItemSnapshot?.name }}</strong>
        <span style="color:#64748b"> · Current Qty: <strong>{{ item?.quantity }}</strong></span>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <button
          type="button"
          (click)="requestType = 'update_quantity'"
          [style]="{
            padding: '9px 10px',
            borderRadius: '8px',
            fontWeight: '600',
            fontSize: '13px',
            cursor: 'pointer',
            border: requestType === 'update_quantity' ? '1.5px solid #1565c0' : '1.5px solid #d1d5db',
            background: requestType === 'update_quantity' ? '#e3f2fd' : '#fff',
            color: requestType === 'update_quantity' ? '#0d47a1' : '#374151'
          }">
          <i class="pi pi-pencil"></i> Change Qty
        </button>
        <button
          type="button"
          (click)="requestType = 'remove_item'"
          [style]="{
            padding: '9px 10px',
            borderRadius: '8px',
            fontWeight: '600',
            fontSize: '13px',
            cursor: 'pointer',
            border: requestType === 'remove_item' ? '1.5px solid #dc2626' : '1.5px solid #d1d5db',
            background: requestType === 'remove_item' ? '#fef2f2' : '#fff',
            color: requestType === 'remove_item' ? '#991b1b' : '#374151'
          }">
          <i class="pi pi-trash"></i> Remove Item
        </button>
      </div>

      @if (requestType === 'update_quantity') {
        <div class="p-field">
          <label class="p-field-label" for="req-qty">New Quantity</label>
          <input id="req-qty" pInputText pSize="small" type="number" min="1" [(ngModel)]="requestedQuantity" class="p-input-full" />
        </div>
      }

      <div class="p-field">
        <label class="p-field-label" for="req-reason">Reason (required)</label>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px">
          @for (preset of reasonPresets; track preset) {
            <button
              type="button"
              (click)="selectPresetReason(preset)"
              [style]="{
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer',
                border: reason === preset ? '1.5px solid #1565c0' : '1px solid #cbd5e1',
                background: reason === preset ? '#e3f2fd' : '#f8fafc',
                color: reason === preset ? '#0d47a1' : '#334155'
              }">
              {{ preset }}
            </button>
          }
        </div>
        <textarea id="req-reason" pTextarea rows="2" maxlength="300" [(ngModel)]="reason"
          placeholder="Tap a reason above or type custom reason" [fluid]="true"></textarea>
      </div>

      <div class="p-dialog-actions">
        <p-button label="Cancel" [text]="true" size="small" (onClick)="dialogRef.close()"></p-button>
        <p-button
          [label]="submitting() ? 'Sending…' : 'Send to Admin'"
          icon="pi pi-send"
          size="small"
          [loading]="submitting()"
          [disabled]="submitting() || !reason.trim()"
          (onClick)="submit()"></p-button>
      </div>
    </div>
  `,
})
export class ChangeRequestDialogComponent {
  readonly dialogRef = inject(DynamicDialogRef);
  readonly config = inject(DynamicDialogConfig);
  private readonly service = inject(OrderChangeRequestService);
  private readonly toast = inject(ToastService);

  readonly orderId: string = this.config.data?.orderId;
  readonly item: any = this.config.data?.item;

  readonly reasonPresets = [
    'Wrong entry',
    'Guest changed mind',
    'Out of stock',
    'Duplicate KOT',
  ];

  requestType: 'update_quantity' | 'remove_item' = 'update_quantity';
  requestedQuantity: number = Math.max(1, (Number(this.item?.quantity) || 2) - 1);
  reason = '';
  readonly submitting = signal(false);

  selectPresetReason(preset: string): void {
    this.reason = preset;
  }

  submit(): void {
    const cleanReason = this.reason.trim();
    if (!cleanReason) return;
    if (this.requestType === 'update_quantity' && Number(this.requestedQuantity) === Number(this.item?.quantity)) {
      this.toast.error('New quantity must be different from current quantity');
      return;
    }

    this.submitting.set(true);
    this.service.create(this.orderId, {
      requestType: this.requestType,
      itemId: this.item?._id,
      requestedQuantity: this.requestType === 'update_quantity' ? Number(this.requestedQuantity) : undefined,
      reason: cleanReason,
    }).subscribe({
      next: res => {
        this.submitting.set(false);
        this.toast.success('Request sent to Admin for approval');
        this.dialogRef.close(res.data);
      },
      error: err => {
        this.submitting.set(false);
        this.toast.error(err?.userMessage || err?.error?.message || 'Could not send request');
      },
    });
  }
}
