const TERMINAL_STATUSES = ['completed', 'cancelled'];

export function getEarliestActiveOrderTime(orders: any[], tableId: string): string | null {
  let earliestMs = Infinity;
  let earliestIso: string | null = null;

  for (const o of orders) {
    if (!o || TERMINAL_STATUSES.includes(o.status)) continue;
    const oTableId = o.tableId?._id || o.tableId;
    if (String(oTableId) !== String(tableId)) continue;
    const ms = o.createdAt ? new Date(o.createdAt).getTime() : NaN;
    if (!Number.isNaN(ms) && ms < earliestMs) {
      earliestMs = ms;
      earliestIso = o.createdAt;
    }
  }

  return earliestIso;
}

export function formatDurationMs(durationMs: number | null | undefined): string {
  if (durationMs === null || durationMs === undefined || Number.isNaN(durationMs)) return '';
  const totalSec = Math.max(0, Math.floor(durationMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatDurationReadable(durationMs: number | null | undefined): string {
  if (durationMs === null || durationMs === undefined || durationMs <= 0 || Number.isNaN(durationMs)) return '—';
  const totalSec = Math.floor(durationMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

export function getSavedOrderDurationMs(order: any): number | null {
  if (!order) return null;
  if (typeof order.occupiedDurationMs === 'number' && Number.isFinite(order.occupiedDurationMs) && order.occupiedDurationMs >= 0) {
    return order.occupiedDurationMs;
  }
  const endRef = order.status === 'cancelled'
    ? (order.cancelledAt || order.updatedAt)
    : (order.completedAt || order.updatedAt);
  if (!order.createdAt || !endRef) return null;
  const startMs = new Date(order.createdAt).getTime();
  const endMs = new Date(endRef).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return null;
  return Math.max(0, endMs - startMs);
}

export function isOrderTimerStopped(order: any): boolean {
  return Boolean(order && TERMINAL_STATUSES.includes(order.status));
}

export function getOrderTimerDisplay(
  order: any,
  nowMs: number,
  fallbackStart?: string | number | Date | null,
): string {
  if (order && TERMINAL_STATUSES.includes(order.status)) {
    return formatDurationMs(getSavedOrderDurationMs(order));
  }
  return formatElapsedTimer(order?.createdAt || fallbackStart, nowMs);
}

export function formatElapsedTimer(startedAt: string | number | Date | null | undefined, nowMs: number): string {
  if (!startedAt) return '';
  const startMs = new Date(startedAt).getTime();
  if (Number.isNaN(startMs)) return '';
  return formatDurationMs(Math.max(0, nowMs - startMs));
}
