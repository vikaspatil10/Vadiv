import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DynamicDialogRef } from 'primeng/dynamicdialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { PaperWidth, PrinterMode, ThermalPrinterService } from '../../../core/services/thermal-printer.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-printer-settings-dialog',
  standalone: true,
  imports: [FormsModule, ButtonModule, InputTextModule, SelectModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './printer-settings-dialog.component.html',
  styleUrls: ['./printer-settings-dialog.component.scss'],
})
export class PrinterSettingsDialogComponent implements OnInit {
  readonly printer = inject(ThermalPrinterService);
  private readonly toast = inject(ToastService);
  readonly dialogRef = inject(DynamicDialogRef);

  readonly modeOptions: Array<{ label: string; value: PrinterMode }> = [
    { label: 'Bluetooth Direct (BLE ESC/POS — Android Chrome / PC)', value: 'bluetooth' },
    { label: 'Android RawBT App (All Classic Bluetooth & USB Printers)', value: 'rawbt' },
    { label: 'Local LAN / Counter Print Agent (HTTP)', value: 'local_agent' },
    { label: 'Browser / System Print Dialog (58mm / 80mm)', value: 'browser' },
  ];

  readonly paperOptions: Array<{ label: string; value: PaperWidth }> = [
    { label: '58mm (2-inch Portable Bluetooth Printer)', value: '58mm' },
    { label: '80mm (3-inch Counter Thermal Printer)', value: '80mm' },
  ];

  mode: PrinterMode = 'browser';
  paperWidth: PaperWidth = '80mm';
  deviceName = signal('');
  agentUrl = 'http://127.0.0.1:9100/print';
  readonly busy = signal(false);
  readonly errorMsg = signal('');

  ngOnInit(): void {
    const cfg = this.printer.snapshot;
    this.mode = cfg.mode;
    this.paperWidth = cfg.paperWidth;
    this.deviceName.set(cfg.deviceName || '');
    this.agentUrl = cfg.agentUrl || 'http://127.0.0.1:9100/print';
  }

  onChange(): void {
    this.errorMsg.set('');
    this.printer.saveConfig({
      mode: this.mode,
      paperWidth: this.paperWidth,
      agentUrl: this.agentUrl,
    });
  }

  async pairBluetooth(): Promise<void> {
    this.busy.set(true);
    this.errorMsg.set('');
    try {
      const name = await this.printer.connectBluetooth();
      this.deviceName.set(name);
      this.toast.success(`Connected to ${name}`);
    } catch (err: any) {
      this.errorMsg.set(err?.message || 'Bluetooth pairing failed');
    } finally {
      this.busy.set(false);
    }
  }

  async testPrint(): Promise<void> {
    this.busy.set(true);
    this.errorMsg.set('');
    try {
      await this.printer.testPrint();
      this.toast.success('Test print sent');
    } catch (err: any) {
      this.errorMsg.set(err?.message || 'Test print failed');
    } finally {
      this.busy.set(false);
    }
  }
}
