import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DynamicDialogRef } from 'primeng/dynamicdialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import {
  PairedBluetoothDevice,
  PaperWidth,
  PrinterMode,
  ThermalPrinterService,
} from '../../../core/services/thermal-printer.service';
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
    { label: 'USB Direct (Wired Thermal Printer — PC Chrome / Edge)', value: 'usb' },
    { label: 'Bluetooth Direct (ESC/POS — Android App / Chrome / PC)', value: 'bluetooth' },
    { label: 'Android RawBT App (All Classic Bluetooth & USB OTG Printers)', value: 'rawbt' },
    { label: 'Local LAN / Counter Print Agent (HTTP)', value: 'local_agent' },
    { label: 'Browser / System Print Dialog (58mm / 80mm — Installed Drivers)', value: 'browser' },
  ];

  readonly paperOptions: Array<{ label: string; value: PaperWidth }> = [
    { label: '58mm (2-inch Portable Bluetooth Printer)', value: '58mm' },
    { label: '80mm (3-inch Counter Thermal Printer)', value: '80mm' },
  ];

  mode: PrinterMode = 'browser';
  paperWidth: PaperWidth = '80mm';
  deviceName = signal('');
  deviceAddress = signal('');
  agentUrl = 'http://127.0.0.1:9100/print';
  readonly busy = signal(false);
  readonly loadingDevices = signal(false);
  readonly pairedDevices = signal<PairedBluetoothDevice[]>([]);
  readonly errorMsg = signal('');

  ngOnInit(): void {
    const cfg = this.printer.snapshot;
    this.mode = cfg.mode;
    this.paperWidth = cfg.paperWidth;
    this.deviceName.set(cfg.deviceName || '');
    this.deviceAddress.set(cfg.deviceAddress || '');
    this.agentUrl = cfg.agentUrl || 'http://127.0.0.1:9100/print';

    if (this.printer.isNativeAndroid && this.mode === 'bluetooth') {
      void this.loadPairedDevices();
    }
  }

  onChange(): void {
    this.errorMsg.set('');
    this.printer.saveConfig({
      mode: this.mode,
      paperWidth: this.paperWidth,
      agentUrl: this.agentUrl,
    });
    if (this.printer.isNativeAndroid && this.mode === 'bluetooth' && this.pairedDevices().length === 0) {
      void this.loadPairedDevices();
    }
  }

  async loadPairedDevices(): Promise<void> {
    if (!this.printer.isNativeAndroid) return;
    this.loadingDevices.set(true);
    this.errorMsg.set('');
    try {
      await this.printer.refreshNativeBluetoothStatus();
      const devices = await this.printer.listPairedBluetoothDevices();
      this.pairedDevices.set(devices);
    } catch (err: any) {
      this.errorMsg.set(err?.message || 'Could not load paired Bluetooth devices');
    } finally {
      this.loadingDevices.set(false);
    }
  }

  async connectDevice(device: PairedBluetoothDevice): Promise<void> {
    this.busy.set(true);
    this.errorMsg.set('');
    try {
      const name = await this.printer.connectNativeBluetooth(device);
      this.deviceName.set(name);
      this.deviceAddress.set(device.address);
      this.toast.success(`Connected to ${name}`);
    } catch (err: any) {
      this.errorMsg.set(err?.message || 'Bluetooth connection failed');
    } finally {
      this.busy.set(false);
    }
  }

  async disconnectBluetooth(): Promise<void> {
    this.busy.set(true);
    this.errorMsg.set('');
    try {
      await this.printer.disconnectBluetooth();
      this.toast.success('Bluetooth printer disconnected');
    } catch (err: any) {
      this.errorMsg.set(err?.message || 'Could not disconnect');
    } finally {
      this.busy.set(false);
    }
  }

  async openBluetoothSettings(): Promise<void> {
    try {
      await this.printer.openBluetoothSettings();
    } catch (err: any) {
      this.errorMsg.set(err?.message || 'Could not open Bluetooth settings');
    }
  }

  async pairUsb(): Promise<void> {
    this.busy.set(true);
    this.errorMsg.set('');
    try {
      const name = await this.printer.connectUsb();
      this.deviceName.set(name);
      this.toast.success(`Connected to ${name}`);
    } catch (err: any) {
      this.errorMsg.set(err?.message || 'USB printer connection failed');
    } finally {
      this.busy.set(false);
    }
  }

  async disconnectUsb(): Promise<void> {
    this.busy.set(true);
    this.errorMsg.set('');
    try {
      await this.printer.disconnectUsb();
      this.toast.success('USB printer disconnected');
    } catch (err: any) {
      this.errorMsg.set(err?.message || 'Could not disconnect USB printer');
    } finally {
      this.busy.set(false);
    }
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
