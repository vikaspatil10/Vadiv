import { Injectable, inject, signal } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { BehaviorSubject } from 'rxjs';
import { AppSettingsService } from './app-settings.service';
import { AuthService } from './auth.service';
import {
  formatCleanMoney,
  formatReceiptTimestamp,
  getBillPaymentDetails,
  getBillTotalQuantity,
} from '../utils/bill-display.helper';

export type PrinterMode = 'browser' | 'bluetooth' | 'rawbt' | 'local_agent';
export type PaperWidth = '58mm' | '80mm';

export interface PrinterConfig {
  mode: PrinterMode;
  paperWidth: PaperWidth;
  deviceName?: string;
  deviceAddress?: string;
  agentUrl?: string;
}

export interface PairedBluetoothDevice {
  name: string;
  address: string;
}

interface NativeBluetoothPrinterPlugin {
  getPairedDevices(): Promise<{ devices: PairedBluetoothDevice[] }>;
  connect(options: { address: string }): Promise<{ name: string; address: string; connected: boolean }>;
  write(options: { data: string; address?: string }): Promise<void>;
  disconnect(): Promise<{ connected: boolean }>;
  isConnected(): Promise<{ connected: boolean; name?: string; address?: string }>;
  openBluetoothSettings(): Promise<void>;
}

const NativeBluetoothPrinter = registerPlugin<NativeBluetoothPrinterPlugin>('BluetoothPrinter');

export interface KotPrintPayload {
  order: any;
  items?: Array<{ name: string; quantity: number; specialInstructions?: string }>;
  isSupplementary?: boolean;
}

const STORAGE_KEY = 'pos_printer_config';

// Common BLE GATT service & characteristic UUIDs used by 58mm/80mm thermal printers
const BLE_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

@Injectable({ providedIn: 'root' })
export class ThermalPrinterService {
  private readonly appSettings = inject(AppSettingsService);
  private readonly authService = inject(AuthService);

  private configSubject = new BehaviorSubject<PrinterConfig>(this.loadConfig());
  readonly config = signal<PrinterConfig>(this.configSubject.value);
  config$ = this.configSubject.asObservable();

  private bleDevice: any = null;
  private bleCharacteristic: any = null;
  readonly isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  readonly nativeConnected = signal(false);
  private readonly logoUrl = 'assets/logo.jpg';
  private logoPrintDataUrl: string | null = null;
  private logoEscPosBytes: Uint8Array | null = null;
  private logoLoadPromise: Promise<void> | null = null;

  constructor() {
    if (this.isNativeAndroid) {
      void this.refreshNativeBluetoothStatus();
    }
  }

  get snapshot(): PrinterConfig {
    return this.config();
  }

  get isBluetoothSupported(): boolean {
    if (this.isNativeAndroid) return true;
    return typeof navigator !== 'undefined' && !!(navigator as any).bluetooth;
  }

  get isBluetoothConnected(): boolean {
    if (this.isNativeAndroid) return this.nativeConnected();
    return !!(this.bleDevice?.gatt?.connected && this.bleCharacteristic);
  }

  private loadConfig(): PrinterConfig {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          mode: parsed.mode || 'browser',
          paperWidth: parsed.paperWidth === '58mm' ? '58mm' : '80mm',
          deviceName: parsed.deviceName || '',
          deviceAddress: parsed.deviceAddress || '',
          agentUrl: parsed.agentUrl || 'http://127.0.0.1:9100/print',
        };
      }
    } catch { /* ignore */ }
    return { mode: 'browser', paperWidth: '80mm', agentUrl: 'http://127.0.0.1:9100/print' };
  }

  saveConfig(partial: Partial<PrinterConfig>): void {
    const next: PrinterConfig = { ...this.config(), ...partial };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    this.config.set(next);
    this.configSubject.next(next);
  }

  // ── Bluetooth Pairing ──────────────────────────────────────────────────────
  async refreshNativeBluetoothStatus(): Promise<void> {
    if (!this.isNativeAndroid) return;
    try {
      const status = await NativeBluetoothPrinter.isConnected();
      this.nativeConnected.set(!!status.connected);
      if (status.connected && (status.name || status.address)) {
        this.saveConfig({
          deviceName: status.name || this.snapshot.deviceName,
          deviceAddress: status.address || this.snapshot.deviceAddress,
        });
      }
    } catch {
      this.nativeConnected.set(false);
    }
  }

  async listPairedBluetoothDevices(): Promise<PairedBluetoothDevice[]> {
    if (!this.isNativeAndroid) return [];
    const res = await NativeBluetoothPrinter.getPairedDevices();
    return Array.isArray(res?.devices) ? res.devices : [];
  }

  async connectNativeBluetooth(device: PairedBluetoothDevice): Promise<string> {
    const res = await NativeBluetoothPrinter.connect({ address: device.address });
    const name = res?.name || device.name || 'Bluetooth Printer';
    const address = res?.address || device.address;
    this.nativeConnected.set(!!res?.connected);
    this.saveConfig({ mode: 'bluetooth', deviceName: name, deviceAddress: address });
    return name;
  }

  async disconnectBluetooth(): Promise<void> {
    if (this.isNativeAndroid) {
      await NativeBluetoothPrinter.disconnect();
      this.nativeConnected.set(false);
      return;
    }
    if (this.bleDevice?.gatt?.connected) {
      this.bleDevice.gatt.disconnect();
    }
    this.bleCharacteristic = null;
  }

  async openBluetoothSettings(): Promise<void> {
    if (!this.isNativeAndroid) return;
    await NativeBluetoothPrinter.openBluetoothSettings();
  }

  async connectBluetooth(): Promise<string> {
    if (this.isNativeAndroid) {
      const address = this.snapshot.deviceAddress;
      if (address) {
        return this.connectNativeBluetooth({
          name: this.snapshot.deviceName || 'Bluetooth Printer',
          address,
        });
      }
      throw new Error('Select a paired Bluetooth printer from the list below.');
    }

    const bt = (navigator as any).bluetooth;
    if (!bt) {
      throw new Error('Web Bluetooth is not supported in this browser. Use Chrome on Android/Desktop or select RawBT.');
    }

    const device = await bt.requestDevice({
      acceptAllDevices: true,
      optionalServices: BLE_SERVICE_UUIDS,
    });

    await this.attachBleDevice(device);
    const name = device.name || 'Bluetooth Printer';
    this.saveConfig({ mode: 'bluetooth', deviceName: name });
    return name;
  }

  private async attachBleDevice(device: any): Promise<void> {
    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();
    let writableChar: any = null;

    for (const service of services) {
      const chars = await service.getCharacteristics();
      for (const c of chars) {
        if (c.properties?.writeWithoutResponse || c.properties?.write) {
          writableChar = c;
          break;
        }
      }
      if (writableChar) break;
    }

    if (!writableChar) {
      throw new Error('Connected to Bluetooth device, but no printable GATT characteristic was found. Try RawBT mode for Classic Bluetooth printers.');
    }

    this.bleDevice = device;
    this.bleCharacteristic = writableChar;
  }

  private async ensureBleCharacteristic(): Promise<any> {
    if (this.isBluetoothConnected) return this.bleCharacteristic;
    if (this.bleDevice) {
      await this.attachBleDevice(this.bleDevice);
      return this.bleCharacteristic;
    }
    await this.connectBluetooth();
    return this.bleCharacteristic;
  }

  private async writeBle(bytes: Uint8Array): Promise<void> {
    const char = await this.ensureBleCharacteristic();
    const chunkSize = 100;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const chunk = bytes.slice(offset, offset + chunkSize);
      if (char.properties?.writeWithoutResponse) {
        await char.writeValueWithoutResponse(chunk);
      } else {
        await char.writeValue(chunk);
      }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  }

  // ── Public Print Entry Points ──────────────────────────────────────────────
  async printKot(payload: KotPrintPayload): Promise<void> {
    const cfg = this.snapshot;
    if (cfg.mode === 'browser') {
      await this.printHtmlInIframe(this.buildKotHtml(payload, cfg.paperWidth));
      return;
    }

    const bytes = this.buildKotEscPos(payload, cfg.paperWidth);
    await this.dispatchEscPos(bytes, 'kot');
  }

  async printBill(bill: any): Promise<void> {
    await this.ensureBillLogoReady();
    const cfg = this.snapshot;
    if (cfg.mode === 'browser') {
      await this.printHtmlInIframe(this.buildBillHtml(bill, cfg.paperWidth));
      return;
    }

    const bytes = this.buildBillEscPos(bill, cfg.paperWidth);
    await this.dispatchEscPos(bytes, 'bill');
  }

  async testPrint(): Promise<void> {
    const cfg = this.snapshot;
    const sampleOrder = {
      orderNumber: 'TEST-KOT-001',
      orderType: 'dine_in',
      tableNumber: 'T1',
      waiterId: { name: this.authService.getCurrentUser()?.name || 'Staff' },
      items: [
        { menuItemSnapshot: { name: 'Printer Test Item' }, quantity: 1, specialInstructions: 'Connection OK' },
      ],
    };
    if (cfg.mode === 'browser') {
      await this.printHtmlInIframe(this.buildKotHtml({ order: sampleOrder }, cfg.paperWidth));
      return;
    }
    const bytes = this.buildKotEscPos({ order: sampleOrder }, cfg.paperWidth);
    await this.dispatchEscPos(bytes, 'test');
  }

  private ensureBillLogoReady(): Promise<void> {
    if (this.logoPrintDataUrl && this.logoEscPosBytes) {
      return Promise.resolve();
    }
    if (this.logoLoadPromise) {
      return this.logoLoadPromise;
    }

    this.logoLoadPromise = new Promise<void>((resolve) => {
      if (typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve();
        return;
      }

      const timer = setTimeout(() => resolve(), 2000);
      const img = new Image();
      img.onload = () => {
        clearTimeout(timer);
        try {
          this.logoPrintDataUrl = this.renderMonochromeDataUrl(img, 180);
          this.logoEscPosBytes = this.renderEscPosBitmap(img, 144);
        } catch {
          // Non-fatal: thermal text header still prints cleanly
        }
        resolve();
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve();
      };
      img.src = new URL(this.logoUrl, document.baseURI).href;
    });

    return this.logoLoadPromise;
  }

  private renderMonochromeDataUrl(img: HTMLImageElement, size: number): string {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    const imgData = ctx.getImageData(0, 0, size, size);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum > 165) {
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
      } else {
        const gray = Math.max(0, Math.round(lum * 0.55));
        d[i] = gray;
        d[i + 1] = gray;
        d[i + 2] = gray;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  }

  private renderEscPosBitmap(img: HTMLImageElement, size: number): Uint8Array {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return new Uint8Array(0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    const d = ctx.getImageData(0, 0, size, size).data;
    const bytesPerRow = Math.ceil(size / 8);
    const out = new Uint8Array(8 + bytesPerRow * size);
    // GS v 0 m xL xH yL yH (raster bit image, normal 203 dpi)
    out[0] = 0x1d;
    out[1] = 0x76;
    out[2] = 0x30;
    out[3] = 0x00;
    out[4] = bytesPerRow & 0xff;
    out[5] = (bytesPerRow >> 8) & 0xff;
    out[6] = size & 0xff;
    out[7] = (size >> 8) & 0xff;

    for (let y = 0; y < size; y++) {
      for (let xByte = 0; xByte < bytesPerRow; xByte++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = xByte * 8 + bit;
          if (x < size) {
            const idx = (y * size + x) * 4;
            const lum = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
            if (lum < 150 && d[idx + 3] > 128) {
              byte |= 0x80 >> bit;
            }
          }
        }
        out[8 + y * bytesPerRow + xByte] = byte;
      }
    }
    return out;
  }

  private concatBytes(...chunks: Uint8Array[]): Uint8Array {
    const total = chunks.reduce((s, c) => s + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }

  private async dispatchEscPos(bytes: Uint8Array, kind: string): Promise<void> {
    const cfg = this.snapshot;
    if (cfg.mode === 'bluetooth') {
      if (this.isNativeAndroid) {
        try {
          await NativeBluetoothPrinter.write({
            data: this.bytesToBase64(bytes),
            address: cfg.deviceAddress || undefined,
          });
          this.nativeConnected.set(true);
        } catch (err) {
          this.nativeConnected.set(false);
          throw err;
        }
        return;
      }
      await this.writeBle(bytes);
      return;
    }
    if (cfg.mode === 'rawbt') {
      const b64 = this.bytesToBase64(bytes);
      window.location.href = `rawbt:base64,${b64}`;
      return;
    }
    if (cfg.mode === 'local_agent') {
      const rawUrl = (cfg.agentUrl || 'http://127.0.0.1:9100/print').trim();
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Local print agent URL must use http or https');
      }
      const res = await fetch(parsed.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: kind, rawBase64: this.bytesToBase64(bytes) }),
      });
      if (!res.ok) {
        throw new Error(`Print agent returned HTTP ${res.status}`);
      }
    }
  }

  // ── ESC/POS Builders ───────────────────────────────────────────────────────
  private cols(width: PaperWidth): number {
    return width === '58mm' ? 32 : 48;
  }

  private safeText(input: unknown): string {
    return String(input ?? '')
      .replace(/₹/g, 'Rs.')
      .replace(/[^\x20-\x7E\n]/g, '?');
  }

  private padLine(left: string, right: string, width: number): string {
    const l = this.safeText(left);
    const r = this.safeText(right);
    const space = Math.max(1, width - l.length - r.length);
    if (l.length + r.length + 1 > width) {
      const trimmedLeft = l.slice(0, Math.max(1, width - r.length - 1));
      return `${trimmedLeft} ${r}`;
    }
    return `${l}${' '.repeat(space)}${r}`;
  }

  private encodeEscPos(commands: Array<number | string>): Uint8Array {
    const out: number[] = [];
    for (const part of commands) {
      if (typeof part === 'number') {
        out.push(part);
      } else {
        const clean = this.safeText(part);
        for (let i = 0; i < clean.length; i++) {
          out.push(clean.charCodeAt(i) & 0xff);
        }
      }
    }
    return new Uint8Array(out);
  }

  private resolveKotItems(payload: KotPrintPayload): Array<{ name: string; quantity: number; specialInstructions?: string }> {
    const order = payload.order || {};
    if (Array.isArray(payload.items) && payload.items.length > 0) {
      return payload.items;
    }
    return (Array.isArray(order.items) ? order.items : [])
      .filter((i: any) => i && i.status !== 'cancelled')
      .map((i: any) => ({
        name: String(i.menuItemSnapshot?.name || i.name || 'Item'),
        quantity: Number(i.quantity) || 0,
        specialInstructions: i.specialInstructions,
      }));
  }

  private buildKotEscPos(payload: KotPrintPayload, paper: PaperWidth): Uint8Array {
    const w = this.cols(paper);
    const dash = '-'.repeat(w) + '\n';
    const order = payload.order || {};
    const isParcel = order.orderType === 'parcel' || !order.tableId;
    const tableNum = order.tableId?.tableNumber || order.tableNumber || '-';
    const waiter = order.waiterId?.name || this.authService.getCurrentUser()?.name || 'Staff';
    const restaurant = this.appSettings.snapshot.restaurantName || 'Restaurant POS';
    const branch = this.authService.getActiveBranchName();

    const items = this.resolveKotItems(payload);
    const totalQty = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
    const cmds: Array<number | string> = [
      0x1b, 0x40, // ESC @ init
      0x1b, 0x61, 0x01, // center
      0x1d, 0x21, 0x11, // double w+h
      `${restaurant}\n`,
      0x1d, 0x21, 0x00, // normal
    ];

    if (branch) cmds.push(`${branch}\n`);
    cmds.push(payload.isSupplementary ? '*** SUPPLEMENTARY KOT ***\n' : '*** KITCHEN ORDER TICKET ***\n');

    if (isParcel) {
      cmds.push(0x1b, 0x45, 0x01, 0x1d, 0x21, 0x01, '[ PARCEL / TAKEAWAY ]\n', 0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00);
    } else {
      cmds.push(0x1b, 0x45, 0x01, `TABLE: ${tableNum}\n`, 0x1b, 0x45, 0x00);
    }

    cmds.push(
      0x1b, 0x61, 0x00, // left
      dash,
      `Order : ${order.orderNumber || ''}\n`,
      isParcel ? 'Type  : Parcel (Takeaway)\n' : `Table : ${tableNum}\n`,
      `Waiter: ${waiter}\n`,
      `Time  : ${new Date().toLocaleString()}\n`,
      dash,
      0x1b, 0x45, 0x01,
      this.padLine('ITEM', 'QTY', w) + '\n',
      0x1b, 0x45, 0x00,
      dash,
    );

    for (const item of items) {
      cmds.push(0x1b, 0x45, 0x01, this.padLine(item.name, `x${item.quantity}`, w) + '\n', 0x1b, 0x45, 0x00);
      if (item.specialInstructions) {
        cmds.push(`  * ${item.specialInstructions}\n`);
      }
    }

    cmds.push(
      dash,
      0x1b, 0x61, 0x01,
      `Total Items: ${totalQty}\n`,
      0x1b, 0x64, 0x04, // feed 4 lines
      0x1d, 0x56, 0x42, 0x00, // partial cut
    );

    const textBytes = this.encodeEscPos(cmds);
    if (this.logoEscPosBytes && this.logoEscPosBytes.length > 8) {
      const logoHeader = new Uint8Array([0x1b, 0x40, 0x1b, 0x61, 0x01]);
      const logoFeed = new Uint8Array([0x0a]);
      return this.concatBytes(logoHeader, this.logoEscPosBytes, logoFeed, textBytes);
    }
    return textBytes;
  }

  private resolveBillBranch(bill: any): any {
    if (bill?.branchId && typeof bill.branchId === 'object' && bill.branchId.name) {
      return bill.branchId;
    }
    const branchId = typeof bill?.branchId === 'string' ? bill.branchId : this.authService.getActiveBranchId();
    return this.authService.branches().find(b => b._id === branchId) || this.authService.currentUser()?.branch || null;
  }

  private padCols(name: string, qty: string, rate: string, total: string, width: number): string {
    const qW = width <= 34 ? 4 : 5;
    const rW = width <= 34 ? 6 : 8;
    const tW = width <= 34 ? 7 : 9;
    const nW = Math.max(8, width - qW - rW - tW - 3);
    const cleanName = String(name || '');
    const colName = (cleanName.length > nW ? cleanName.slice(0, nW - 1) + '.' : cleanName).padEnd(nW);
    const colQty = String(qty).padStart(qW);
    const colRate = String(rate).padStart(rW);
    const colTotal = String(total).padStart(tW);
    return `${colName} ${colQty} ${colRate} ${colTotal}`;
  }

  private buildBillEscPos(bill: any, paper: PaperWidth): Uint8Array {
    const w = this.cols(paper);
    const dash = '-'.repeat(w) + '\n';
    const settings = this.appSettings.snapshot;
    const branch = this.resolveBillBranch(bill);
    const cur = (settings.currencySymbol || '').replace(/₹/g, 'Rs.').trim();
    const curPrefix = cur ? `${cur} ` : '';
    const isParcel = bill.orderType === 'parcel' || !bill.tableId;
    const { isPaid, modeText, receivedTotal } = getBillPaymentDetails(bill);
    const tableNum = bill.tableId?.tableNumber || '-';
    const items = Array.isArray(bill.items) ? bill.items : [];
    const totalQty = getBillTotalQuantity(bill);
    const createdOn = formatReceiptTimestamp(bill.createdAt);

    const cmds: Array<number | string> = [
      0x1b, 0x40,
      0x1b, 0x61, 0x01,
      0x1d, 0x21, 0x11,
      `${settings.restaurantName || 'Restaurant POS'}\n`,
      0x1d, 0x21, 0x00,
    ];

    if (branch?.address) cmds.push(`${branch.address}\n`);
    if (branch?.gstNumber) cmds.push(`GST Number: ${branch.gstNumber}\n`);
    if (branch?.phone) cmds.push(`Phone Number: ${branch.phone}\n`);

    cmds.push(
      0x1b, 0x61, 0x00,
      dash,
      `Bill No: ${bill.invoiceNumber || ''}\n`,
      `Created On: ${createdOn}\n`,
      `Bill To: ${isParcel ? 'Parcel Sale' : `Table ${tableNum}`}\n`,
      dash,
      0x1b, 0x45, 0x01,
      this.padCols('Item Name', 'Qty', 'Rate', 'Total', w) + '\n',
      0x1b, 0x45, 0x00,
      dash,
    );

    for (const r of items) {
      const rate = formatCleanMoney(r.unitPrice);
      const rowTotal = formatCleanMoney(r.lineTotal);
      cmds.push(this.padCols(r.name, String(r.quantity), rate, rowTotal, w) + '\n');
    }

    cmds.push(
      dash,
      `Total Items: ${items.length}\n`,
      `Total Quantity: ${totalQty}\n`,
      dash,
      this.padLine('Sub Total', `${curPrefix}${formatCleanMoney(bill.subtotal)}`, w) + '\n',
    );

    if (Number(bill.totalGst) > 0) {
      cmds.push(this.padLine('GST', `${curPrefix}${formatCleanMoney(bill.totalGst)}`, w) + '\n');
    }

    if (Number(bill.discountAmount) > 0) {
      cmds.push(this.padLine('Discount', `-${curPrefix}${formatCleanMoney(bill.discountAmount)}`, w) + '\n');
    }

    cmds.push(
      dash,
      0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01, 0x1d, 0x21, 0x01,
      `Total ${curPrefix}${formatCleanMoney(bill.grandTotal)}\n`,
      0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00,
      dash,
    );

    if (isPaid) {
      cmds.push(
        this.padLine('Mode of Payment', modeText, w) + '\n',
        this.padLine('Received', `${curPrefix}${formatCleanMoney(receivedTotal)}`, w) + '\n',
        0x1b, 0x45, 0x01,
        this.padLine('Status', 'PAID', w) + '\n',
        0x1b, 0x45, 0x00,
        dash,
      );
    }

    cmds.push(
      0x1b, 0x61, 0x01,
      `${settings.invoiceFooter || 'Thank You! Visit Again!'}\n`,
      0x1b, 0x64, 0x04,
      0x1d, 0x56, 0x42, 0x00,
    );

    const textBytes = this.encodeEscPos(cmds);
    if (this.logoEscPosBytes && this.logoEscPosBytes.length > 8) {
      const logoHeader = new Uint8Array([0x1b, 0x40, 0x1b, 0x61, 0x01]);
      const logoFeed = new Uint8Array([0x0a]);
      return this.concatBytes(logoHeader, this.logoEscPosBytes, logoFeed, textBytes);
    }
    return textBytes;
  }

  // ── Thermal HTML Builders (Browser Print) ──────────────────────────────────
  private escapeHtml(s: unknown): string {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private buildKotHtml(payload: KotPrintPayload, paper: PaperWidth): string {
    const order = payload.order || {};
    const isParcel = order.orderType === 'parcel' || !order.tableId;
    const tableNum = order.tableId?.tableNumber || order.tableNumber || '-';
    const waiter = order.waiterId?.name || this.authService.getCurrentUser()?.name || 'Staff';
    const restaurant = this.appSettings.snapshot.restaurantName || 'Restaurant POS';
    const branch = this.authService.getActiveBranchName();
    const widthMm = paper === '58mm' ? '54mm' : '76mm';

    const items = this.resolveKotItems(payload);
    const totalQty = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);

    const rowsHtml = items
      .map(
        (item) => `
          <tr>
            <td>
              <div class="name">${this.escapeHtml(item.name)}</div>
              ${item.specialInstructions ? `<div class="note">* ${this.escapeHtml(item.specialInstructions)}</div>` : ''}
            </td>
            <td class="qty">${item.quantity}</td>
          </tr>`
      )
      .join('');

    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>KOT - ${this.escapeHtml(order.orderNumber || '')}</title>
  <style>
    @page { margin: 3mm; }
    body { font-family: 'Courier New', monospace; width: ${widthMm}; margin: 0 auto; color: #000; font-size: 12px; }
    .center { text-align: center; }
    .hdr { border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px; }
    .logo { display: block; width: 64px; height: 64px; margin: 0 auto 4px; border-radius: 50%; object-fit: cover; }
    .title { font-size: 14px; font-weight: 700; }
    .type-box { display: inline-block; border: 2px solid #000; padding: 3px 8px; font-weight: 700; font-size: 13px; margin-top: 5px; }
    .meta { font-size: 12px; line-height: 1.5; border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; border-bottom: 1px solid #000; padding: 3px 0; font-size: 12px; }
    th.qty, td.qty { text-align: right; width: 38px; vertical-align: top; font-weight: 700; }
    td { padding: 5px 4px 5px 0; border-bottom: 1px dotted #999; }
    .name { font-weight: 700; font-size: 13px; }
    .note { font-size: 11px; font-weight: 700; margin-top: 2px; }
    .ftr { border-top: 1px dashed #000; margin-top: 8px; padding-top: 6px; text-align: center; font-size: 11px; }
  </style>
</head>
<body>
  <div class="hdr center">
    <div class="title">${this.escapeHtml(restaurant)}</div>
    ${branch ? `<div>${this.escapeHtml(branch)}</div>` : ''}
    <div style="font-weight:700;margin-top:4px">${payload.isSupplementary ? '*** SUPPLEMENTARY KOT ***' : '*** KITCHEN ORDER TICKET ***'}</div>
    ${isParcel ? '<div class="type-box">PARCEL / TAKEAWAY</div>' : ''}
  </div>
  <div class="meta">
    <div><strong>Order #:</strong> ${this.escapeHtml(order.orderNumber || '')}</div>
    ${isParcel ? '<div><strong>Type:</strong> Parcel (Takeaway)</div>' : `<div><strong>Table:</strong> ${this.escapeHtml(tableNum)}</div>`}
    <div><strong>Waiter:</strong> ${this.escapeHtml(waiter)}</div>
    <div><strong>Time:</strong> ${this.escapeHtml(new Date().toLocaleString())}</div>
  </div>
  <table>
    <thead><tr><th>Item</th><th class="qty">Qty</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="ftr">Total Items: ${totalQty}</div>
</body>
</html>`;
  }

  private buildBillHtml(bill: any, paper: PaperWidth): string {
    const settings = this.appSettings.snapshot;
    const branch = this.resolveBillBranch(bill);
    const cur = (settings.currencySymbol || '').trim();
    const curPrefix = cur ? `${cur} ` : '';
    const isParcel = bill.orderType === 'parcel' || !bill.tableId;
    const { isPaid, modeText, receivedTotal } = getBillPaymentDetails(bill);
    const tableNum = bill.tableId?.tableNumber || '-';
    const widthMm = paper === '58mm' ? '54mm' : '74mm';
    const logoSrc = this.logoPrintDataUrl || (typeof document !== 'undefined' ? new URL(this.logoUrl, document.baseURI).href : this.logoUrl);
    const items = Array.isArray(bill.items) ? bill.items : [];
    const totalQty = getBillTotalQuantity(bill);
    const createdOn = formatReceiptTimestamp(bill.createdAt);

    const rowsHtml = items
      .map((r: any) => {
        const rate = formatCleanMoney(r.unitPrice);
        const total = formatCleanMoney(r.lineTotal);
        return `
          <tr>
            <td class="col-name">${this.escapeHtml(r.name)}</td>
            <td class="num">${this.escapeHtml(r.quantity)}</td>
            <td class="num">${this.escapeHtml(rate)}</td>
            <td class="num">${this.escapeHtml(total)}</td>
          </tr>`;
      })
      .join('');

    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Bill - ${this.escapeHtml(bill.invoiceNumber || '')}</title>
  <style>
    @page { margin: 4mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Arial, 'Noto Sans Devanagari', Helvetica, sans-serif;
      width: ${widthMm};
      margin: 0 auto;
      color: #000;
      font-size: 12.5px;
      line-height: 1.4;
    }
    .center { text-align: center; }
    .logo {
      display: block;
      width: 68px;
      height: 68px;
      margin: 0 auto 8px;
      border-radius: 50%;
      object-fit: cover;
    }
    .title { font-size: 18px; font-weight: 700; margin-bottom: 2px; }
    .branch-line { font-size: 12px; color: #111; margin: 2px 0; }
    .rule { border-top: 1.5px solid #000; margin: 8px 0; }
    .meta { font-size: 12.5px; line-height: 1.55; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    thead tr { border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; }
    th {
      text-align: left;
      padding: 4px 2px;
      font-size: 12px;
      font-weight: 700;
    }
    th.num, td.num { text-align: right; white-space: nowrap; }
    td { padding: 4px 2px; font-size: 12.5px; vertical-align: top; }
    td.col-name { word-break: break-word; padding-right: 6px; }
    .counts { margin-top: 6px; font-size: 12.5px; line-height: 1.5; }
    .sum-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 13px;
      padding: 2px 0;
    }
    .sub-row { justify-content: flex-end; gap: 28px; }
    .total-banner {
      text-align: center;
      font-size: 20px;
      font-weight: 800;
      padding: 4px 0;
    }
    .pay-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 13px;
      padding: 2px 0;
    }
    .paid-tag {
      border: 1.5px solid #000;
      padding: 1px 8px;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 1.5px;
    }
    .ftr {
      margin-top: 10px;
      text-align: center;
      font-size: 12.5px;
      font-weight: 500;
    }
  </style>
</head>
<body>
  <div class="center">
    <img class="logo" src="${this.escapeHtml(logoSrc)}" alt="Logo">
    <div class="title">${this.escapeHtml(settings.restaurantName || 'Restaurant POS')}</div>
    ${branch?.address ? `<div class="branch-line">${this.escapeHtml(branch.address)}</div>` : ''}
    ${branch?.gstNumber ? `<div class="branch-line">GST Number:<br>${this.escapeHtml(branch.gstNumber)}</div>` : ''}
    ${branch?.phone ? `<div class="branch-line">Phone Number: ${this.escapeHtml(branch.phone)}</div>` : ''}
  </div>

  <div class="rule"></div>

  <div class="meta">
    <div>Bill No: ${this.escapeHtml(bill.invoiceNumber || '')}</div>
    <div>Created On: ${this.escapeHtml(createdOn)}</div>
    <div>Bill To: ${isParcel ? 'Parcel Sale' : this.escapeHtml(`Table ${tableNum}`)}</div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Item Name</th>
        <th class="num">Qty</th>
        <th class="num">Rate</th>
        <th class="num">Total</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="counts">
    <div>Total Items: ${items.length}</div>
    <div>Total Quantity: ${totalQty}</div>
  </div>

  <div class="rule"></div>

  <div class="sum-row sub-row">
    <span>Sub Total</span>
    <span>${this.escapeHtml(curPrefix + formatCleanMoney(bill.subtotal))}</span>
  </div>
  ${Number(bill.totalGst) > 0 ? `<div class="sum-row sub-row"><span>GST</span><span>${this.escapeHtml(curPrefix + formatCleanMoney(bill.totalGst))}</span></div>` : ''}
  ${Number(bill.discountAmount) > 0 ? `<div class="sum-row sub-row"><span>Discount</span><span>-${this.escapeHtml(curPrefix + formatCleanMoney(bill.discountAmount))}</span></div>` : ''}

  <div class="rule"></div>

  <div class="total-banner">Total ${this.escapeHtml(curPrefix + formatCleanMoney(bill.grandTotal))}</div>

  <div class="rule"></div>

  ${isPaid ? `
    <div class="pay-row"><span>Mode of Payment</span><span>${this.escapeHtml(modeText)}</span></div>
    <div class="pay-row"><span>Received</span><span>${this.escapeHtml(curPrefix + formatCleanMoney(receivedTotal))}</span></div>
    <div class="pay-row" style="margin-top:4px"><span>Status</span><span class="paid-tag">PAID</span></div>
    <div class="rule"></div>
  ` : ''}

  <div class="ftr">${this.escapeHtml(settings.invoiceFooter || 'Thank You! Visit Again!')}</div>
</body>
</html>`;
  }

  private async printHtmlInIframe(html: string): Promise<void> {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      const imgs = Array.from(doc.images || []);
      if (imgs.length > 0) {
        await Promise.race([
          Promise.all(
            imgs.map(img => img.complete
              ? Promise.resolve()
              : new Promise<void>(res => {
                  img.onload = () => res();
                  img.onerror = () => res();
                })
            )
          ),
          new Promise<void>(res => setTimeout(res, 1500)),
        ]);
      }
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }
    setTimeout(() => iframe.remove(), 3000);
  }

  private bytesToBase64(bytes: Uint8Array): string {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }
}
