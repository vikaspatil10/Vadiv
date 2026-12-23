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

export type PrinterMode = 'browser' | 'bluetooth' | 'usb' | 'rawbt' | 'local_agent';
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
  private usbDevice: any = null;
  private usbEndpointOut: number | null = null;
  private usbInterfaceNum: number | null = null;
  readonly usbConnected = signal(false);
  readonly isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  readonly nativeConnected = signal(false);
  private readonly logoUrl = 'assets/logo.jpg';
  private logoImage: HTMLImageElement | null = null;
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

  get isUsbSupported(): boolean {
    return typeof navigator !== 'undefined' && !!(navigator as any).usb;
  }

  get isUsbConnected(): boolean {
    return !!(this.usbConnected() && this.usbDevice?.opened && this.usbEndpointOut !== null);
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
    return { mode: 'browser', paperWidth: '58mm', agentUrl: 'http://127.0.0.1:9100/print' };
  }

  saveConfig(partial: Partial<PrinterConfig>): void {
    const next: PrinterConfig = { ...this.config(), ...partial };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    this.config.set(next);
    this.configSubject.next(next);
  }

  // ── USB Direct (WebUSB ESC/POS for wired printers like RP326) ─────────────
  async connectUsb(): Promise<string> {
    const usb = typeof navigator !== 'undefined' ? (navigator as any).usb : null;
    if (!usb) {
      throw new Error('WebUSB is not supported in this browser. Use Google Chrome or Microsoft Edge on PC, or select Browser Print Dialog.');
    }

    const device = await usb.requestDevice({ filters: [] });
    await this.attachUsbDevice(device);
    const name = device.productName || 'USB Thermal Printer';
    this.saveConfig({ mode: 'usb', deviceName: name });
    return name;
  }

  private async attachUsbDevice(device: any): Promise<void> {
    if (!device.opened) {
      await device.open();
    }
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }

    const interfaces: any[] = device.configuration?.interfaces || [];
    let selectedInterface: any = null;
    let outEndpoint: number | null = null;

    // Prefer USB Printer Class (7), otherwise any interface with a bulk OUT endpoint
    for (const iface of interfaces) {
      const alt = iface.alternates?.[0];
      if (!alt) continue;
      const ep = (alt.endpoints || []).find((e: any) => e.direction === 'out' && e.type === 'bulk')
        || (alt.endpoints || []).find((e: any) => e.direction === 'out');
      if (ep) {
        if (alt.interfaceClass === 7) {
          selectedInterface = iface;
          outEndpoint = ep.endpointNumber;
          break;
        }
        if (!selectedInterface) {
          selectedInterface = iface;
          outEndpoint = ep.endpointNumber;
        }
      }
    }

    if (!selectedInterface || outEndpoint === null) {
      throw new Error('Selected USB device does not expose a printable OUT endpoint.');
    }

    try {
      await device.claimInterface(selectedInterface.interfaceNumber);
    } catch {
      throw new Error(
        'USB port is busy or locked by Windows printer driver. Either use "Browser / System Print Dialog" with your installed RP326 driver, or switch the USB driver to WinUSB using Zadig for direct WebUSB printing.'
      );
    }

    this.usbDevice = device;
    this.usbInterfaceNum = selectedInterface.interfaceNumber;
    this.usbEndpointOut = outEndpoint;
    this.usbConnected.set(true);
  }

  async disconnectUsb(): Promise<void> {
    if (this.usbDevice) {
      try {
        if (this.usbInterfaceNum !== null && this.usbDevice.opened) {
          await this.usbDevice.releaseInterface(this.usbInterfaceNum);
        }
        if (this.usbDevice.opened) {
          await this.usbDevice.close();
        }
      } catch { /* ignore */ }
    }
    this.usbDevice = null;
    this.usbInterfaceNum = null;
    this.usbEndpointOut = null;
    this.usbConnected.set(false);
  }

  private async ensureUsbEndpoint(): Promise<void> {
    if (this.isUsbConnected) return;
    if (this.usbDevice) {
      await this.attachUsbDevice(this.usbDevice);
      return;
    }
    await this.connectUsb();
  }

  private async writeUsb(bytes: Uint8Array): Promise<void> {
    await this.ensureUsbEndpoint();
    const chunkSize = 4096;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const chunk = bytes.slice(offset, offset + chunkSize);
      await this.usbDevice.transferOut(this.usbEndpointOut, chunk);
    }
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
    await this.ensureBillLogoReady();
    const cfg = this.snapshot;
    if (cfg.mode === 'browser') {
      await this.printHtmlInIframe(this.buildKotHtml(payload, cfg.paperWidth));
      return;
    }

    const bytes = this.buildKotRasterEscPos(payload, cfg.paperWidth) || this.buildKotEscPos(payload, cfg.paperWidth);
    await this.dispatchEscPos(bytes, 'kot');
  }

  async printBill(bill: any): Promise<void> {
    await this.ensureBillLogoReady();
    const cfg = this.snapshot;
    if (cfg.mode === 'browser') {
      await this.printHtmlInIframe(this.buildBillHtml(bill, cfg.paperWidth));
      return;
    }

    const bytes = this.buildBillRasterEscPos(bill, cfg.paperWidth) || this.buildBillEscPos(bill, cfg.paperWidth);
    await this.dispatchEscPos(bytes, 'bill');
  }

  async testPrint(): Promise<void> {
    await this.ensureBillLogoReady();
    const cfg = this.snapshot;
    const sampleOrder = {
      orderNumber: 'TEST-KOT-001',
      orderType: 'dine_in',
      tableNumber: 'T1',
      waiterId: { name: this.authService.getCurrentUser()?.name || 'Staff' },
      items: [
        { menuItemSnapshot: { name: 'Printer Test Item' }, quantity: 1, specialInstructions: 'Connection OK' },
        { menuItemSnapshot: { name: 'बटर रोटी (Marathi Test)' }, quantity: 2 },
      ],
    };
    if (cfg.mode === 'browser') {
      await this.printHtmlInIframe(this.buildKotHtml({ order: sampleOrder }, cfg.paperWidth));
      return;
    }
    const bytes = this.buildKotRasterEscPos({ order: sampleOrder }, cfg.paperWidth) || this.buildKotEscPos({ order: sampleOrder }, cfg.paperWidth);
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

      const timer = setTimeout(() => {
        this.logoLoadPromise = null;
        resolve();
      }, 2000);
      const img = new Image();
      img.onload = () => {
        clearTimeout(timer);
        try {
          this.logoImage = img;
          this.logoPrintDataUrl = this.renderMonochromeDataUrl(img, 180);
          this.logoEscPosBytes = this.renderEscPosBitmap(img, 144);
        } catch {
          // Non-fatal: thermal text header still prints cleanly
        }
        resolve();
      };
      img.onerror = () => {
        clearTimeout(timer);
        this.logoLoadPromise = null;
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
    if (cfg.mode === 'usb') {
      await this.writeUsb(bytes);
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

  // ── ESC/POS Raster Canvas Builders (Marathi / Unicode + Exact Layout) ─────
  private readonly rasterFont = "'Noto Sans Devanagari', 'Roboto', 'Droid Sans Fallback', Arial, Helvetica, sans-serif";

  private rasterWidth(paper: PaperWidth): number {
    return paper === '58mm' ? 384 : 576;
  }

  private wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const rawLines = String(text ?? '').split('\n');
    const result: string[] = [];

    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        result.push('');
        continue;
      }

      const words = trimmed.split(/\s+/);
      let current = '';

      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
          current = candidate;
          continue;
        }
        if (current) {
          result.push(current);
          current = '';
        }
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          // Only break inside a single word if it is wider than the column itself
          let chunk = '';
          for (const ch of Array.from(word)) {
            const next = chunk + ch;
            if (chunk && ctx.measureText(next).width > maxWidth) {
              result.push(chunk);
              chunk = ch;
            } else {
              chunk = next;
            }
          }
          current = chunk;
        }
      }
      if (current) {
        result.push(current);
      }
    }

    return result.length > 0 ? result : [''];
  }

  private canvasToEscPosBands(canvas: HTMLCanvasElement, bandHeight = 200): Uint8Array {
    const width = canvas.width;
    const height = canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return new Uint8Array(0);

    const bytesPerRow = Math.ceil(width / 8);
    const imgData = ctx.getImageData(0, 0, width, height).data;
    const chunks: Uint8Array[] = [new Uint8Array([0x1b, 0x40, 0x1b, 0x61, 0x00])];

    for (let yStart = 0; yStart < height; yStart += bandHeight) {
      const h = Math.min(bandHeight, height - yStart);
      const band = new Uint8Array(8 + bytesPerRow * h);
      // GS v 0 m xL xH yL yH (raster bit image, normal 203 dpi)
      band[0] = 0x1d;
      band[1] = 0x76;
      band[2] = 0x30;
      band[3] = 0x00;
      band[4] = bytesPerRow & 0xff;
      band[5] = (bytesPerRow >> 8) & 0xff;
      band[6] = h & 0xff;
      band[7] = (h >> 8) & 0xff;

      for (let y = 0; y < h; y++) {
        const srcY = yStart + y;
        for (let xByte = 0; xByte < bytesPerRow; xByte++) {
          let byte = 0;
          for (let bit = 0; bit < 8; bit++) {
            const x = xByte * 8 + bit;
            if (x < width) {
              const idx = (srcY * width + x) * 4;
              const lum = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
              // Keep threshold crisp (130) so anti-aliased strokes don't spread/bleed on thermal paper
              if (lum < 130 && imgData[idx + 3] > 128) {
                byte |= 0x80 >> bit;
              }
            }
          }
          band[8 + y * bytesPerRow + xByte] = byte;
        }
      }
      chunks.push(band);
    }

    // Feed paper & partial cut
    chunks.push(new Uint8Array([0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x00]));
    return this.concatBytes(...chunks);
  }

  private renderReceiptCanvas(
    paper: PaperWidth,
    drawFn: (ctx: CanvasRenderingContext2D, width: number, padX: number, innerW: number, measureOnly: boolean) => number
  ): Uint8Array | null {
    if (typeof document === 'undefined') return null;

    const width = this.rasterWidth(paper);
    const padX = paper === '58mm' ? 8 : 12;
    const innerW = width - padX * 2;

    const probe = document.createElement('canvas');
    probe.width = width;
    probe.height = 100;
    const probeCtx = probe.getContext('2d');
    if (!probeCtx) return null;

    const totalHeight = Math.max(100, Math.ceil(drawFn(probeCtx, width, padX, innerW, true)));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = totalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, totalHeight);
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    ctx.textBaseline = 'top';

    drawFn(ctx, width, padX, innerW, false);
    return this.canvasToEscPosBands(canvas);
  }

  private buildBillRasterEscPos(bill: any, paper: PaperWidth): Uint8Array | null {
    const is58 = paper === '58mm';
    const settings = this.appSettings.snapshot;
    const branch = this.resolveBillBranch(bill);
    const restaurantName = settings.restaurantName || 'Restaurant POS';
    const isParcel = bill.orderType === 'parcel' || !bill.tableId;
    const { isPaid, modeText, receivedTotal } = getBillPaymentDetails(bill);
    const tableNum = bill.tableId?.tableNumber || '-';
    const items = this.mergeBillItems(Array.isArray(bill.items) ? bill.items : []);
    const totalQty = getBillTotalQuantity(bill);
    const billNo = this.getBillNumber(bill);
    const createdOn = formatReceiptTimestamp(bill.createdAt);
    const cur = (settings.currencySymbol || '').trim();
    const curPrefix = cur ? `${cur} ` : '';

    const totalGst = Number(bill.totalGst) || 0;
    const cgst = totalGst > 0 ? totalGst / 2 : 0;
    const sgst = totalGst > 0 ? totalGst - cgst : 0;
    const discount = Number(bill.discountAmount) || 0;
    const displayGst = (settings.gstNumber || branch?.gstNumber || '').trim();
    const displayFoodLicense = (settings.foodLicenseNumber || '').trim();
    const displayPhone = (settings.phoneNumber || branch?.phone || '').trim();

    // Scaled font sizes tuned for 203 DPI thermal clarity (lighter weight prevents ink spread)
    const titleSize = is58 ? 25 : 32;
    const metaSize = is58 ? 18 : 22;
    const itemSize = is58 ? 18 : 22;
    const totalSize = is58 ? 27 : 34;
    const footerSize = is58 ? 18 : 21;
    const logoSize = is58 ? 220 : 280;

    return this.renderReceiptCanvas(paper, (ctx, width, padX, innerW, measureOnly) => {
      let y = is58 ? 6 : 10;
      const centerX = width / 2;
      const rightX = padX + innerW;

      const drawRule = (gapTop = 6, gapBottom = 8, lineWidth = 1) => {
        y += gapTop;
        if (!measureOnly) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(padX, y, innerW, lineWidth);
        }
        y += lineWidth + gapBottom;
      };

      const drawCenteredWrapped = (text: string, font: string, size: number, extraGap = 3) => {
        ctx.font = font;
        ctx.textAlign = 'center';
        const lineH = Math.round(size * 1.32);
        const lines = this.wrapCanvasText(ctx, text, innerW - 8);
        for (const line of lines) {
          if (!measureOnly) {
            ctx.fillStyle = '#000000';
            ctx.fillText(line, centerX, y);
          }
          y += lineH;
        }
        y += extraGap;
      };

      const drawLeftLine = (text: string, font: string, size: number, extraGap = 3) => {
        ctx.font = font;
        ctx.textAlign = 'left';
        const lineH = Math.round(size * 1.32);
        const lines = this.wrapCanvasText(ctx, text, innerW);
        for (const line of lines) {
          if (!measureOnly) {
            ctx.fillStyle = '#000000';
            ctx.fillText(line, padX, y);
          }
          y += lineH;
        }
        y += extraGap;
      };

      // Maximised circular logo
      if (this.logoImage) {
        if (!measureOnly) {
          const lx = centerX - logoSize / 2;
          ctx.save();
          ctx.beginPath();
          ctx.arc(centerX, y + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(this.logoImage, lx, y, logoSize, logoSize);
          ctx.restore();
        }
        y += logoSize + 10;
      }

      // Header (centered like reference bill)
      drawCenteredWrapped(restaurantName, `600 ${titleSize}px ${this.rasterFont}`, titleSize, 4);
      if (branch?.address) {
        drawCenteredWrapped(branch.address, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 2);
      }
      if (displayGst) {
        drawCenteredWrapped(`GST Number:`, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 0);
        drawCenteredWrapped(displayGst, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 2);
      }
      if (displayFoodLicense) {
        drawCenteredWrapped(`FSSAI No: ${displayFoodLicense}`, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 2);
      }
      if (displayPhone) {
        drawCenteredWrapped(`Phone Number: ${displayPhone}`, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 2);
      }

      drawRule(5, 8, 1);

      // Bill metadata
      drawLeftLine(`Bill No: ${billNo}`, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 2);
      drawLeftLine(`Created On: ${createdOn}`, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 2);
      drawLeftLine(`Bill To: ${isParcel ? 'Parcel Sale' : `Table ${tableNum}`}`, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 2);

      drawRule(6, 7, 1);

      // 4-column table layout matching reference receipt
      const nameW = Math.floor(innerW * 0.48);
      const qtyR = padX + Math.floor(innerW * 0.60);
      const rateR = padX + Math.floor(innerW * 0.79);
      const totalR = rightX;

      ctx.font = `600 ${itemSize}px ${this.rasterFont}`;
      const headerH = Math.round(itemSize * 1.32);
      if (!measureOnly) {
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'left';
        ctx.fillText('Item Name', padX, y);
        ctx.textAlign = 'right';
        ctx.fillText('Qty', qtyR, y);
        ctx.fillText('Rate', rateR, y);
        ctx.fillText('Total', totalR, y);
      }
      y += headerH;

      drawRule(4, 7, 1);

      // Item rows (normal 400 weight for crisp Devanagari & English readability)
      ctx.font = `400 ${itemSize}px ${this.rasterFont}`;
      const itemLineH = Math.round(itemSize * 1.36);
      for (const r of items) {
        const nameLines = this.wrapCanvasText(ctx, String(r.name || ''), nameW);
        const qtyStr = String(r.quantity ?? '');
        const rateStr = formatCleanMoney(r.unitPrice);
        const totalStr = formatCleanMoney(r.lineTotal);

        if (!measureOnly) {
          ctx.fillStyle = '#000000';
          ctx.textAlign = 'right';
          ctx.fillText(qtyStr, qtyR, y);
          ctx.fillText(rateStr, rateR, y);
          ctx.fillText(totalStr, totalR, y);

          ctx.textAlign = 'left';
          for (let i = 0; i < nameLines.length; i++) {
            ctx.fillText(nameLines[i], padX, y + i * itemLineH);
          }
        }
        y += nameLines.length * itemLineH + 4;
      }

      drawRule(4, 7, 1);

      // Item counts
      drawLeftLine(`Total Items: ${items.length}`, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 2);
      drawLeftLine(`Total Quantity: ${totalQty}`, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 2);

      drawRule(5, 7, 1);

      // Right-aligned summary rows (Sub Total / CGST / SGST / Discount)
      const labelR = totalR - Math.floor(innerW * 0.34);
      const drawSummaryRow = (label: string, value: string, bold = false) => {
        ctx.font = `${bold ? '600' : '400'} ${metaSize}px ${this.rasterFont}`;
        const h = Math.round(metaSize * 1.34);
        if (!measureOnly) {
          ctx.fillStyle = '#000000';
          ctx.textAlign = 'right';
          ctx.fillText(label, labelR, y);
          ctx.fillText(value, totalR, y);
        }
        y += h + 2;
      };

      drawSummaryRow('Sub Total', formatCleanMoney(bill.subtotal));
      if (totalGst > 0) {
        drawSummaryRow('CGST', formatCleanMoney(cgst));
        drawSummaryRow('SGST', formatCleanMoney(sgst));
      }
      if (discount > 0) {
        drawSummaryRow('Discount', `-${formatCleanMoney(discount)}`);
      }
      if (Number(bill.parcelCharges) > 0) {
        drawSummaryRow('Container Charges', formatCleanMoney(Number(bill.parcelCharges)));
      }

      drawRule(5, 8, 1);

      // Centered Total banner
      ctx.font = `600 ${totalSize}px ${this.rasterFont}`;
      const totalH = Math.round(totalSize * 1.28);
      if (!measureOnly) {
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.fillText(`Total ${curPrefix}${formatCleanMoney(bill.grandTotal)}`, centerX, y);
      }
      y += totalH;

      drawRule(8, 8, 1);

      // Payment info (if paid)
      if (isPaid) {
        const drawPayRow = (left: string, right: string) => {
          ctx.font = `400 ${metaSize}px ${this.rasterFont}`;
          const h = Math.round(metaSize * 1.34);
          if (!measureOnly) {
            ctx.fillStyle = '#000000';
            ctx.textAlign = 'left';
            ctx.fillText(left, padX, y);
            ctx.textAlign = 'right';
            ctx.fillText(right, rightX, y);
          }
          y += h + 2;
        };

        drawPayRow('Mode of Payment', modeText);
        drawPayRow('Received', `${curPrefix}${formatCleanMoney(receivedTotal)}`);
        drawRule(5, 8, 1);
      }

      // Footer
      drawCenteredWrapped(
        settings.invoiceFooter || 'Thank You! Visit Again!',
        `400 ${footerSize}px ${this.rasterFont}`,
        footerSize,
        8
      );

      return y + 10;
    });
  }

  private buildKotRasterEscPos(payload: KotPrintPayload, paper: PaperWidth): Uint8Array | null {
    const is58 = paper === '58mm';
    const order = payload.order || {};
    const isParcel = order.orderType === 'parcel' || !order.tableId;
    const tableNum = order.tableId?.tableNumber || order.tableNumber || '-';
    const waiter = order.waiterId?.name || this.authService.getCurrentUser()?.name || 'Staff';
    const restaurant = this.appSettings.snapshot.restaurantName || 'Restaurant POS';
    const branch = this.authService.getActiveBranchName();
    const items = this.resolveKotItems(payload);
    const totalQty = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);

    const titleSize = is58 ? 26 : 32;
    const metaSize = is58 ? 19 : 23;
    const itemSize = is58 ? 21 : 25;
    const noteSize = is58 ? 17 : 20;

    return this.renderReceiptCanvas(paper, (ctx, width, padX, innerW, measureOnly) => {
      let y = is58 ? 8 : 12;
      const centerX = width / 2;
      const rightX = padX + innerW;

      const drawRule = (gapTop = 6, gapBottom = 8, lineWidth = 1) => {
        y += gapTop;
        if (!measureOnly) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(padX, y, innerW, lineWidth);
        }
        y += lineWidth + gapBottom;
      };

      const drawCenteredWrapped = (text: string, font: string, size: number, extraGap = 3) => {
        ctx.font = font;
        ctx.textAlign = 'center';
        const lineH = Math.round(size * 1.32);
        const lines = this.wrapCanvasText(ctx, text, innerW - 8);
        for (const line of lines) {
          if (!measureOnly) {
            ctx.fillStyle = '#000000';
            ctx.fillText(line, centerX, y);
          }
          y += lineH;
        }
        y += extraGap;
      };

      const drawLeftLine = (text: string, font: string, size: number, extraGap = 2) => {
        ctx.font = font;
        ctx.textAlign = 'left';
        const lineH = Math.round(size * 1.32);
        const lines = this.wrapCanvasText(ctx, text, innerW);
        for (const line of lines) {
          if (!measureOnly) {
            ctx.fillStyle = '#000000';
            ctx.fillText(line, padX, y);
          }
          y += lineH;
        }
        y += extraGap;
      };

      drawCenteredWrapped(restaurant, `600 ${titleSize}px ${this.rasterFont}`, titleSize, 2);
      if (branch) {
        drawCenteredWrapped(branch, `400 ${metaSize}px ${this.rasterFont}`, metaSize, 2);
      }
      drawCenteredWrapped(
        payload.isSupplementary ? 'SUPPLEMENTARY KOT' : 'KITCHEN ORDER TICKET',
        `600 ${metaSize}px ${this.rasterFont}`,
        metaSize,
        4
      );
      drawCenteredWrapped(
        isParcel ? 'PARCEL / TAKEAWAY' : `TABLE: ${tableNum}`,
        `600 ${titleSize - 2}px ${this.rasterFont}`,
        titleSize - 2,
        2
      );

      drawRule(4, 7, 1);

      drawLeftLine(`Order: ${order.orderNumber || ''}`, `400 ${metaSize}px ${this.rasterFont}`, metaSize);
      drawLeftLine(`Waiter: ${waiter}`, `400 ${metaSize}px ${this.rasterFont}`, metaSize);
      drawLeftLine(`Time: ${formatReceiptTimestamp(new Date())}`, `400 ${metaSize}px ${this.rasterFont}`, metaSize);

      drawRule(5, 7, 1);

      const nameW = innerW - Math.floor(innerW * 0.18);
      ctx.font = `600 ${metaSize}px ${this.rasterFont}`;
      if (!measureOnly) {
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'left';
        ctx.fillText('Item', padX, y);
        ctx.textAlign = 'right';
        ctx.fillText('Qty', rightX, y);
      }
      y += Math.round(metaSize * 1.32);

      drawRule(4, 7, 1);

      const itemLineH = Math.round(itemSize * 1.36);
      const noteLineH = Math.round(noteSize * 1.32);
      for (const item of items) {
        ctx.font = `400 ${itemSize}px ${this.rasterFont}`;
        const nameLines = this.wrapCanvasText(ctx, item.name, nameW);
        if (!measureOnly) {
          ctx.fillStyle = '#000000';
          ctx.textAlign = 'right';
          ctx.fillText(`x${item.quantity}`, rightX, y);
          ctx.textAlign = 'left';
          for (let i = 0; i < nameLines.length; i++) {
            ctx.fillText(nameLines[i], padX, y + i * itemLineH);
          }
        }
        y += nameLines.length * itemLineH;

        if (item.specialInstructions) {
          ctx.font = `400 ${noteSize}px ${this.rasterFont}`;
          const noteLines = this.wrapCanvasText(ctx, `* ${item.specialInstructions}`, innerW - 10);
          for (const nl of noteLines) {
            if (!measureOnly) {
              ctx.fillStyle = '#000000';
              ctx.textAlign = 'left';
              ctx.fillText(nl, padX + 8, y);
            }
            y += noteLineH;
          }
        }
        y += 6;
      }

      drawRule(3, 7, 1);
      drawCenteredWrapped(`Total Items: ${totalQty}`, `600 ${metaSize}px ${this.rasterFont}`, metaSize, 8);
      return y + 10;
    });
  }

  // ── ESC/POS Text Builders (Fallback) ───────────────────────────────────────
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
      `Time  : ${new Date().toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })}\n`,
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

  private mergeBillItems(rawItems: any[]): any[] {
    const mergedMap = new Map<string, any>();
    for (const r of rawItems) {
      if (!r) continue;
      const unitPrice = Number(r.unitPrice) || 0;
      const gstRate = Number(r.gstRate) || 0;
      const quantity = Number(r.quantity) || 0;
      const idKey = r.menuItemId?._id?.toString?.() || r.menuItemId?.toString?.() || '';
      const name = String(r.name || 'Item');
      const key = `${idKey || name.trim().toLowerCase()}|${unitPrice}|${gstRate}`;
      if (mergedMap.has(key)) {
        const existing = mergedMap.get(key);
        existing.quantity += quantity;
        existing.lineTotal = unitPrice * existing.quantity;
        existing.gstAmount = existing.lineTotal * gstRate;
      } else {
        const lineTotal = Number(r.lineTotal);
        const safeLineTotal = Number.isFinite(lineTotal) ? lineTotal : unitPrice * quantity;
        mergedMap.set(key, {
          ...r,
          name,
          quantity,
          unitPrice,
          gstRate,
          lineTotal: safeLineTotal,
          gstAmount: Number.isFinite(Number(r.gstAmount)) ? Number(r.gstAmount) : safeLineTotal * gstRate,
        });
      }
    }
    return Array.from(mergedMap.values());
  }

  private getBillNumber(bill: any): string {
    return String(bill?.orderId?.orderNumber || bill?.orderNumber || bill?.invoiceNumber || '');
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
    const items = this.mergeBillItems(Array.isArray(bill.items) ? bill.items : []);
    const totalQty = getBillTotalQuantity(bill);
    const billNo = this.getBillNumber(bill);
    const createdOn = formatReceiptTimestamp(bill.createdAt);

    const cmds: Array<number | string> = [
      0x1b, 0x40,
      0x1b, 0x61, 0x01,
      0x1d, 0x21, 0x11,
      `${settings.restaurantName || 'Restaurant POS'}\n`,
      0x1d, 0x21, 0x00,
    ];

    if (branch?.address) cmds.push(`${branch.address}\n`);
    const fallbackGst = (settings.gstNumber || branch?.gstNumber || '').trim();
    const fallbackFoodLicense = (settings.foodLicenseNumber || '').trim();
    const fallbackPhone = (settings.phoneNumber || branch?.phone || '').trim();
    if (fallbackGst) cmds.push(`GST Number: ${fallbackGst}\n`);
    if (fallbackFoodLicense) cmds.push(`FSSAI No: ${fallbackFoodLicense}\n`);
    if (fallbackPhone) cmds.push(`Phone Number: ${fallbackPhone}\n`);

    cmds.push(
      0x1b, 0x61, 0x00,
      dash,
      `Bill No: ${billNo}\n`,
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

    if (Number(bill.parcelCharges) > 0) {
      cmds.push(this.padLine('Container Charges', `${curPrefix}${formatCleanMoney(bill.parcelCharges)}`, w) + '\n');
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
    <div><strong>Time:</strong> ${this.escapeHtml(new Date().toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }))}</div>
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
    const items = this.mergeBillItems(Array.isArray(bill.items) ? bill.items : []);
    const totalQty = getBillTotalQuantity(bill);
    const billNo = this.getBillNumber(bill);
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
  <title>Bill - ${this.escapeHtml(billNo)}</title>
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
      width: 96px;
      height: 96px;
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
    ${(settings.gstNumber || branch?.gstNumber) ? `<div class="branch-line">GST Number:<br>${this.escapeHtml(settings.gstNumber || branch?.gstNumber)}</div>` : ''}
    ${settings.foodLicenseNumber ? `<div class="branch-line">FSSAI No: ${this.escapeHtml(settings.foodLicenseNumber)}</div>` : ''}
    ${(settings.phoneNumber || branch?.phone) ? `<div class="branch-line">Phone Number: ${this.escapeHtml(settings.phoneNumber || branch?.phone)}</div>` : ''}
  </div>

  <div class="rule"></div>

  <div class="meta">
    <div>Bill No: ${this.escapeHtml(billNo)}</div>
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
  ${Number(bill.totalGst) > 0 ? (() => {
    const cgst = Number(bill.totalGst) / 2;
    const sgst = Number(bill.totalGst) - cgst;
    return `<div class="sum-row sub-row"><span>CGST</span><span>${this.escapeHtml(curPrefix + formatCleanMoney(cgst))}</span></div>
  <div class="sum-row sub-row"><span>SGST</span><span>${this.escapeHtml(curPrefix + formatCleanMoney(sgst))}</span></div>`;
  })() : ''}
  ${Number(bill.discountAmount) > 0 ? `<div class="sum-row sub-row"><span>Discount</span><span>-${this.escapeHtml(curPrefix + formatCleanMoney(bill.discountAmount))}</span></div>` : ''}
  ${Number(bill.parcelCharges) > 0 ? `<div class="sum-row sub-row"><span>Container Charges</span><span>${this.escapeHtml(curPrefix + formatCleanMoney(bill.parcelCharges))}</span></div>` : ''}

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
