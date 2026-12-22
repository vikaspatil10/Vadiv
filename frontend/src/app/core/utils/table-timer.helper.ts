export function getEarliestActiveOrderTime(orders: any[], tableId: string): string | null {
  let earliestMs = Infinity;
  let earliestIso: string | null = null;

  for (const o of orders) {
    if (!o) continue;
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

export function formatElapsedTimer(startedAt: string | number | Date | null | undefined, nowMs: number): string {
  if (!startedAt) return '';
  const startMs = new Date(startedAt).getTime();
  if (Number.isNaN(startMs)) return '';

  const totalSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}
