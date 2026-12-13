import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AppSettingsService } from '../../../core/services/app-settings.service';
import { AuthService } from '../../../core/services/auth.service';
import { ThermalPrinterService } from '../../../core/services/thermal-printer.service';
import { PrinterSettingsDialogComponent } from '../printer-settings-dialog/printer-settings-dialog.component';

export interface KotDialogData {
  order: any;
  items?: Array<{ name: string; quantity: number; specialInstructions?: string }>;
  isSupplementary?: boolean;
}

@Component({
  selector: 'app-kot-print-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule, MatSnackBarModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kot-print-dialog.component.html',
  styleUrls: ['./kot-print-dialog.component.scss'],
})
export class KotPrintDialogComponent {
  restaurantName = 'Restaurant POS';
  branchLabel = '';
  printedAt = new Date();
  printing = false;
  kotItems: Array<{ name: string; quantity: number; specialInstructions?: string }> = [];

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
    const cfg = this.printer.snapshot;
    if (cfg.mode === 'bluetooth') return `Bluetooth (${cfg.deviceName || 'BLE'}, ${cfg.paperWidth})`;
    if (cfg.mode === 'rawbt') return `Android RawBT (${cfg.paperWidth})`;
    if (cfg.mode === 'local_agent') return `Local Agent (${cfg.paperWidth})`;
    return `Browser (${cfg.paperWidth})`;
  }

  constructor(
    private appSettings: AppSettingsService,
    private authService: AuthService,
    private printer: ThermalPrinterService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
    public dialogRef: MatDialogRef<KotPrintDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: KotDialogData,
  ) {
    this.restaurantName = this.appSettings.snapshot.restaurantName || 'Restaurant POS';
    this.branchLabel = this.authService.getActiveBranchName();

    if (Array.isArray(data.items) && data.items.length > 0) {
      this.kotItems = data.items;
    } else {
      const orderItems = Array.isArray(data.order?.items) ? data.order.items : [];
      this.kotItems = orderItems
        .filter((i: any) => i && i.status !== 'cancelled')
        .map((i: any) => ({
          name: i.menuItemSnapshot?.name || i.name || 'Item',
          quantity: i.quantity,
          specialInstructions: i.specialInstructions,
        }));
    }
  }

  openPrinterSetup(): void {
    const ref = this.dialog.open(PrinterSettingsDialogComponent, {
      width: '460px',
      maxWidth: 'calc(100vw - 32px)',
    });
    ref.afterClosed().subscribe(() => this.cdr.markForCheck());
  }

  async printKot(): Promise<void> {
    this.printing = true;
    try {
      await this.printer.printKot(this.data);
      if (this.printer.snapshot.mode !== 'browser') {
        this.snack.open('KOT sent to printer', 'OK', { duration: 2000 });
      }
    } catch (err: any) {
      this.snack.open(err?.message || 'Print failed — check Printer Setup', 'OK', { duration: 4000 });
    } finally {
      this.printing = false;
      this.cdr.markForCheck();
    }
  }
}
