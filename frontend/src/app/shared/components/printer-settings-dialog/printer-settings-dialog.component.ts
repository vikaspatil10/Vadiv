import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { PaperWidth, PrinterMode, ThermalPrinterService } from '../../../core/services/thermal-printer.service';

@Component({
  selector: 'app-printer-settings-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './printer-settings-dialog.component.html',
  styleUrls: ['./printer-settings-dialog.component.scss'],
})
export class PrinterSettingsDialogComponent implements OnInit {
  mode: PrinterMode = 'browser';
  paperWidth: PaperWidth = '80mm';
  deviceName = '';
  agentUrl = 'http://127.0.0.1:9100/print';
  busy = false;
  errorMsg = '';

  constructor(
    public printer: ThermalPrinterService,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
    public dialogRef: MatDialogRef<PrinterSettingsDialogComponent>,
  ) {}

  ngOnInit(): void {
    const cfg = this.printer.snapshot;
    this.mode = cfg.mode;
    this.paperWidth = cfg.paperWidth;
    this.deviceName = cfg.deviceName || '';
    this.agentUrl = cfg.agentUrl || 'http://127.0.0.1:9100/print';
  }

  onChange(): void {
    this.errorMsg = '';
    this.printer.saveConfig({
      mode: this.mode,
      paperWidth: this.paperWidth,
      agentUrl: this.agentUrl,
    });
  }

  async pairBluetooth(): Promise<void> {
    this.busy = true;
    this.errorMsg = '';
    try {
      const name = await this.printer.connectBluetooth();
      this.deviceName = name;
      this.snack.open(`Connected to ${name}`, 'OK', { duration: 2500 });
    } catch (err: any) {
      this.errorMsg = err?.message || 'Bluetooth pairing failed';
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  async testPrint(): Promise<void> {
    this.busy = true;
    this.errorMsg = '';
    try {
      await this.printer.testPrint();
      this.snack.open('Test print sent', 'OK', { duration: 2000 });
    } catch (err: any) {
      this.errorMsg = err?.message || 'Test print failed';
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }
}
