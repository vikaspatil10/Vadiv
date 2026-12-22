import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ButtonModule } from 'primeng/button';
import { DialogService, DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { AppSettingsService } from '../../../core/services/app-settings.service';
import { AuthService } from '../../../core/services/auth.service';
import { ThermalPrinterService } from '../../../core/services/thermal-printer.service';
import { ToastService } from '../../../core/services/toast.service';
import { PrinterSettingsDialogComponent } from '../printer-settings-dialog/printer-settings-dialog.component';

export interface KotDialogData {
  order: any;
  items?: Array<{ name: string; quantity: number; specialInstructions?: string }>;
  isSupplementary?: boolean;
}

@Component({
  selector: 'app-kot-print-dialog',
  standalone: true,
  imports: [DatePipe, ButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kot-print-dialog.component.html',
  styleUrls: ['./kot-print-dialog.component.scss'],
})
export class KotPrintDialogComponent {
  private readonly appSettings = inject(AppSettingsService);
  private readonly authService = inject(AuthService);
  private readonly printer = inject(ThermalPrinterService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  readonly dialogRef = inject(DynamicDialogRef);
  readonly config = inject(DynamicDialogConfig);
  readonly data: KotDialogData = this.config.data;

  readonly restaurantName = this.appSettings.snapshot.restaurantName || 'Vadhiv Akkha Masoor';
  readonly branchLabel = this.authService.getActiveBranchName();
  readonly printedAt = new Date();
  readonly printing = signal(false);
  readonly kotItems: Array<{ name: string; quantity: number; specialInstructions?: string }> = (() => {
    if (Array.isArray(this.data.items) && this.data.items.length > 0) {
      return this.data.items;
    }
    const orderItems = Array.isArray(this.data.order?.items) ? this.data.order.items : [];
    return orderItems
      .filter((i: any) => i && i.status !== 'cancelled')
      .map((i: any) => ({
        name: i.menuItemSnapshot?.name || i.name || 'Item',
        quantity: i.quantity,
        specialInstructions: i.specialInstructions,
      }));
  })();

  get isParcel(): boolean {
    return this.data.order?.orderType === 'parcel' || !this.data.order?.tableId;
  }

  get tableNumber(): string {
    return this.data.order?.tableId?.tableNumber || this.data.order?.tableNumber || '-';
  }

  get waiterName(): string {
    return this.data.order?.waiterId?.name || this.authService.getCurrentUser()?.name || 'Staff';
  }

  get totalQty(): number {
    return this.kotItems.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
  }

  get printerLabel(): string {
    const cfg = this.printer.config();
    if (cfg.mode === 'usb') return `USB (${cfg.deviceName || 'Wired'}, ${cfg.paperWidth})`;
    if (cfg.mode === 'bluetooth') return `Bluetooth (${cfg.deviceName || 'BLE'}, ${cfg.paperWidth})`;
    if (cfg.mode === 'rawbt') return `Android RawBT (${cfg.paperWidth})`;
    if (cfg.mode === 'local_agent') return `Local Agent (${cfg.paperWidth})`;
    return `Browser (${cfg.paperWidth})`;
  }

  openPrinterSetup(): void {
    this.dialog.open(PrinterSettingsDialogComponent, {
      header: 'Thermal Printer Setup (This Device)',
      width: '460px',
      modal: true,
      dismissableMask: true,
    });
  }

  async printKot(): Promise<void> {
    this.printing.set(true);
    try {
      await this.printer.printKot(this.data);
      if (this.printer.snapshot.mode !== 'browser') {
        this.toast.success('KOT sent to printer');
      }
    } catch (err: any) {
      this.toast.error(err?.message || 'Print failed — check Printer Setup');
    } finally {
      this.printing.set(false);
    }
  }
}
