import { Injectable, inject } from '@angular/core';
import { MessageService } from 'primeng/api';

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly messages = inject(MessageService);

  success(detail: string, summary = 'Success', life = 2500): void {
    this.messages.add({ severity: 'success', summary, detail, life });
  }

  error(detail: string, summary = 'Error', life = 4000): void {
    this.messages.add({ severity: 'error', summary, detail, life });
  }

  info(detail: string, summary = 'Info', life = 3000): void {
    this.messages.add({ severity: 'info', summary, detail, life });
  }
}
