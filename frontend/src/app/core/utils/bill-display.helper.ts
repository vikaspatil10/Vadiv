export interface PaymentDetails {
  isPaid: boolean;
  modeText: string;
  receivedTotal: number;
}

export function formatCleanMoney(value: unknown): string {
  const num = Number(value) || 0;
  return Math.abs(num % 1) < 0.005 ? String(Math.round(num)) : num.toFixed(2);
}

export function formatReceiptTimestamp(value: unknown): string {
  const d = value ? new Date(value as string | number | Date) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  const hh24 = d.getHours();
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh = String(hh24 % 12 || 12).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yy} ${hh}:${min} ${ampm}`;
}

export function getBillTotalQuantity(bill: any): number {
  const items = Array.isArray(bill?.items) ? bill.items : [];
  return items.reduce((sum: number, r: any) => sum + (Number(r?.quantity) || 0), 0);
}

export function getBillPaymentDetails(bill: any): PaymentDetails {
  const isPaid = String(bill?.status || '').toLowerCase() === 'paid';
  const txs = Array.isArray(bill?.transactions) ? bill.transactions : [];
  const methods = Array.from(
    new Set(txs.map((t: any) => String(t?.method || '').trim().toLowerCase()).filter(Boolean)),
  );
  const receivedSum = txs.reduce((sum: number, t: any) => sum + (Number(t?.amount) || 0), 0);
  return {
    isPaid,
    modeText: methods.join(', ') || (isPaid ? 'cash' : ''),
    receivedTotal: receivedSum > 0 ? receivedSum : (isPaid ? (Number(bill?.grandTotal) || 0) : 0),
  };
}
