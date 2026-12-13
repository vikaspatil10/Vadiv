import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { AppSettingsService } from './app-settings.service';
import { AuthService } from './auth.service';

export type PrinterMode = 'browser' | 'bluetooth' | 'rawbt' | 'local_agent';
export type PaperWidth = '58mm' | '80mm';

export interface PrinterConfig {
  mode: PrinterMode;
  paperWidth: PaperWidth;
  deviceName?: string;
  agentUrl?: string;
}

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
  private configSubject = new BehaviorSubject<PrinterConfig>(this.loadConfig());
  config$ = this.configSubject.asObservable();

  private bleDevice: any = null;
  private bleCharacteristic: any = null;

  constructor(
    private appSettings: AppSettingsService,
    private authService: AuthService,
  ) {}

  get snapshot(): PrinterConfig {
    return this.configSubject.value;
  }

  get isBluetoothSupported(): boolean {
    return typeof navigator !== 'undefined' && !!(navigator as any).bluetooth;
  }

  get isBluetoothConnected(): boolean {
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
          agentUrl: parsed.agentUrl || 'http://127.0.0.1:9100/print',
        };
      }
    } catch { /* ignore */ }
    return { mode: 'browser', paperWidth: '80mm', agentUrl: 'http://127.0.0.1:9100/print' };
  }

  saveConfig(partial: Partial<PrinterConfig>): void {
    const next: PrinterConfig = { ...this.configSubject.value, ...partial };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    this.configSubject.next(next);
  }

  // ── Bluetooth Pairing ──────────────────────────────────────────────────────
  async connectBluetooth(): Promise<string> {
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
      this.printHtmlInIframe(this.buildKotHtml(payload, cfg.paperWidth));
      return;
    }

    const bytes = this.buildKotEscPos(payload, cfg.paperWidth);
    await this.dispatchEscPos(bytes, 'kot');
  }

  async printBill(bill: any): Promise<void> {
    const cfg = this.snapshot;
    if (cfg.mode === 'browser') {
      this.printHtmlInIframe(this.buildBillHtml(bill, cfg.paperWidth));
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
      this.printHtmlInIframe(this.buildKotHtml({ order: sampleOrder }, cfg.paperWidth));
      return;
    }
    const bytes = this.buildKotEscPos({ order: sampleOrder }, cfg.paperWidth);
    await this.dispatchEscPos(bytes, 'test');
  }

  private async dispatchEscPos(bytes: Uint8Array, kind: string): Promise<void> {
    const cfg = this.snapshot;
    if (cfg.mode === 'bluetooth') {
      await this.writeBle(bytes);
      return;
    }
    if (cfg.mode === 'rawbt') {
      const b64 = this.bytesToBase64(bytes);
      window.location.href = `rawbt:base64,${b64}`;
      return;
    }
    if (cfg.mode === 'local_agent') {
      const url = (cfg.agentUrl || 'http://127.0.0.1:9100/print').trim();
      const res = await fetch(url, {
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

    return this.encodeEscPos(cmds);
  }

  private buildBillEscPos(bill: any, paper: PaperWidth): Uint8Array {
    const w = this.cols(paper);
    const dash = '-'.repeat(w) + '\n';
    const settings = this.appSettings.snapshot;
    const cur = (settings.currencySymbol || 'Rs.').replace(/₹/g, 'Rs.');
    const isParcel = bill.orderType === 'parcel' || !bill.tableId;
    const tableNum = bill.tableId?.tableNumber || '-';
    const items = Array.isArray(bill.items) ? bill.items : [];

    const cmds: Array<number | string> = [
      0x1b, 0x40,
      0x1b, 0x61, 0x01,
      0x1d, 0x21, 0x11,
      `${settings.restaurantName || 'Restaurant POS'}\n`,
      0x1d, 0x21, 0x00,
      'TAX INVOICE\n',
    ];

    if (isParcel) {
      cmds.push(0x1b, 0x45, 0x01, '[ PARCEL / TAKEAWAY ]\n', 0x1b, 0x45, 0x00);
    }

    cmds.push(
      0x1b, 0x61, 0x00,
      dash,
      `Inv # : ${bill.invoiceNumber || ''}\n`,
      `Order : ${bill.orderId?.orderNumber || ''}\n`,
      isParcel ? 'Type  : Parcel (Takeaway)\n' : `Table : ${tableNum}\n`,
      `Date  : ${new Date(bill.createdAt || Date.now()).toLocaleString()}\n`,
      dash,
      0x1b, 0x45, 0x01,
      this.padLine('ITEM xQTY', 'AMT', w) + '\n',
      0x1b, 0x45, 0x00,
      dash,
    );

    for (const r of items) {
      const total = ((Number(r.lineTotal) || 0) + (Number(r.gstAmount) || 0)).toFixed(2);
      cmds.push(this.padLine(`${r.name} x${r.quantity}`, `${cur}${total}`, w) + '\n');
    }

    cmds.push(
      dash,
      this.padLine('Subtotal', `${cur}${(Number(bill.subtotal) || 0).toFixed(2)}`, w) + '\n',
      this.padLine('GST', `${cur}${(Number(bill.totalGst) || 0).toFixed(2)}`, w) + '\n',
    );

    if (Number(bill.discountAmount) > 0) {
      cmds.push(this.padLine('Discount', `-${cur}${Number(bill.discountAmount).toFixed(2)}`, w) + '\n');
    }

    cmds.push(
      dash,
      0x1b, 0x45, 0x01, 0x1d, 0x21, 0x01,
      this.padLine('GRAND TOTAL', `${cur}${(Number(bill.grandTotal) || 0).toFixed(2)}`, w) + '\n',
      0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00,
      dash,
      0x1b, 0x61, 0x01,
      `${settings.invoiceFooter || 'Thank you for dining with us!'}\n`,
      0x1b, 0x64, 0x04,
      0x1d, 0x56, 0x42, 0x00,
    );

    return this.encodeEscPos(cmds);
  }

  // ── Thermal HTML Builders (Browser Print) ──────────────────────────────────
  private escapeHtml(s: unknown): string {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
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
    const cur = settings.currencySymbol || '₹';
    const isParcel = bill.orderType === 'parcel' || !bill.tableId;
    const tableNum = bill.tableId?.tableNumber || '-';
    const widthMm = paper === '58mm' ? '54mm' : '76mm';
    const items = Array.isArray(bill.items) ? bill.items : [];

    const rowsHtml = items
      .map((r: any) => {
        const line = ((Number(r.lineTotal) || 0) + (Number(r.gstAmount) || 0)).toFixed(2);
        return `
          <tr>
            <td>${this.escapeHtml(r.name)}<br><small>${r.quantity} x ${this.escapeHtml(cur)}${Number(r.unitPrice).toFixed(2)}</small></td>
            <td class="amt">${this.escapeHtml(cur)}${line}</td>
          </tr>`;
      })
      .join('');

    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Invoice - ${this.escapeHtml(bill.invoiceNumber || '')}</title>
  <style>
    @page { margin: 3mm; }
    body { font-family: 'Courier New', monospace; width: ${widthMm}; margin: 0 auto; color: #000; font-size: 12px; }
    .center { text-align: center; }
    .hdr { border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px; }
    .title { font-size: 14px; font-weight: 700; }
    .type-box { display: inline-block; border: 2px solid #000; padding: 2px 8px; font-weight: 700; font-size: 12px; margin-top: 4px; }
    .meta { font-size: 11px; line-height: 1.5; border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; border-bottom: 1px solid #000; padding: 3px 0; font-size: 11px; }
    th.amt, td.amt { text-align: right; vertical-align: top; font-weight: 700; }
    td { padding: 4px 4px 4px 0; border-bottom: 1px dotted #aaa; font-size: 12px; }
    .totals { border-top: 1px dashed #000; margin-top: 6px; padding-top: 6px; font-size: 12px; }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
    .grand { font-size: 15px; font-weight: 700; border-top: 1px solid #000; border-bottom: 1px solid #000; padding: 4px 0; margin-top: 4px; }
    .ftr { margin-top: 8px; padding-top: 6px; border-top: 1px dashed #000; text-align: center; font-size: 11px; }
  </style>
</head>
<body>
  <div class="hdr center">
    <div class="title">${this.escapeHtml(settings.restaurantName || 'Restaurant POS')}</div>
    <div>TAX INVOICE</div>
    ${isParcel ? '<div class="type-box">PARCEL / TAKEAWAY</div>' : ''}
  </div>
  <div class="meta">
    <div><strong>Inv #:</strong> ${this.escapeHtml(bill.invoiceNumber || '')}</div>
    <div><strong>Order #:</strong> ${this.escapeHtml(bill.orderId?.orderNumber || '')}</div>
    ${isParcel ? '<div><strong>Type:</strong> Parcel (Takeaway)</div>' : `<div><strong>Table:</strong> ${this.escapeHtml(tableNum)}</div>`}
    <div><strong>Date:</strong> ${this.escapeHtml(new Date(bill.createdAt || Date.now()).toLocaleString())}</div>
  </div>
  <table>
    <thead><tr><th>Item</th><th class="amt">Amount</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <div class="row"><span>Subtotal</span><span>${this.escapeHtml(cur)}${(Number(bill.subtotal) || 0).toFixed(2)}</span></div>
    <div class="row"><span>GST</span><span>${this.escapeHtml(cur)}${(Number(bill.totalGst) || 0).toFixed(2)}</span></div>
    ${Number(bill.discountAmount) > 0 ? `<div class="row"><span>Discount</span><span>-${this.escapeHtml(cur)}${Number(bill.discountAmount).toFixed(2)}</span></div>` : ''}
    <div class="row grand"><span>GRAND TOTAL</span><span>${this.escapeHtml(cur)}${(Number(bill.grandTotal) || 0).toFixed(2)}</span></div>
  </div>
  <div class="ftr">${this.escapeHtml(settings.invoiceFooter || 'Thank you for dining with us!')}</div>
</body>
</html>`;
  }

  private printHtmlInIframe(html: string): void {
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
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }
    setTimeout(() => iframe.remove(), 1500);
  }

  private bytesToBase64(bytes: Uint8Array): string {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }
}
