export function rm(sen: number, withSpaces = true): string {
  const v = sen / 100;
  const s = v.toFixed(2);
  return withSpaces ? `RM ${s}` : `RM${s}`;
}

export function formatDate(iso: string | null | undefined, withTime = true): string {
  if (!iso) return '-';
  const d = new Date(iso);
  const date = d.toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
  if (!withTime) return date;
  const time = d.toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kuala_Lumpur' });
  return `${date}, ${time}`;
}

/** days + hours remaining until iso timestamp */
export function timeLeft(iso: string | null | undefined): string {
  if (!iso) return '-';
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Tamat tempoh';
  const mins = Math.floor(ms / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const hh = h % 24;
    return hh > 0 ? `${d} hari ${hh} jam` : `${d} hari`;
  }
  if (h > 0) return `${h} jam ${m} minit`;
  return `${m} minit`;
}

export function validateMalaysianPhone(input: string): boolean {
  const clean = input.replace(/[\s\-()]/g, '');
  return /^(?:\+?6?01)\d{8,9}$/.test(clean);
}

export function sanitizeCsvCell(v: unknown): string {
  const s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}
