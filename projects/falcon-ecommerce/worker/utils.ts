import type { D1Database, SettingsMap } from './types.js';

const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * Normalizes Malaysian mobile/WhatsApp phone numbers into canonical `601XXXXXXXXX` digits
 * suitable for `https://wa.me/<number>` and customer uniqueness matching.
 */
export function normalizeMalaysiaPhone(rawInput: string): string | null {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const cleaned = rawInput.replace(/[\s\-().+]/g, '');
  if (!/^\d+$/.test(cleaned)) return null;

  let normalized = cleaned;
  if (cleaned.startsWith('01')) {
    normalized = `6${cleaned}`;
  } else if (cleaned.startsWith('1') && (cleaned.length === 9 || cleaned.length === 10)) {
    normalized = `60${cleaned}`;
  }

  // Valid Malaysian mobile numbers in international E.164 (without +) start with 601
  // and have 11 digits (e.g. 60123456789) or 12 digits (6011XXXXXXXX / 6015XXXXXXXX).
  if (!/^601\d{8,9}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function formatSenToRm(sen: number): string {
  const safe = Number.isFinite(sen) ? sen : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const ringgit = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, '0');
  return `${sign}RM${ringgit.toLocaleString('en-MY')}.${cents}`;
}

/**
 * Converts a UTC ISO timestamp to `YYYY-MM-DD` in `Asia/Kuala_Lumpur` (`UTC+08:00`).
 * Malaysia does not observe DST; fixed +08:00 offset is exact year-round.
 */
export function utcIsoToMytDate(utcIso: string): string {
  const ms = Date.parse(utcIso);
  if (Number.isNaN(ms)) return '';
  return new Date(ms + MYT_OFFSET_MS).toISOString().slice(0, 10);
}

export function utcIsoToMytDateTimeDisplay(utcIso: string | null): string {
  if (!utcIso) return '';
  const ms = Date.parse(utcIso);
  if (Number.isNaN(ms)) return utcIso;
  const shifted = new Date(ms + MYT_OFFSET_MS).toISOString();
  return `${shifted.slice(0, 10)} ${shifted.slice(11, 19)} MYT`;
}

export function currentMytDateString(now: Date = new Date()): string {
  return new Date(now.getTime() + MYT_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Converts inclusive `YYYY-MM-DD` Malaysia dates (`Asia/Kuala_Lumpur`) into exact UTC ISO bounds:
 *   `2026-11-30` MYT -> `['2026-11-29T16:00:00.000Z', '2026-11-30T15:59:59.999Z']`
 */
export function mytDateRangeToUtcBounds(
  fromMytDate: string,
  toMytDate: string
): { startUtc: string; endUtc: string } {
  const startMs = Date.parse(`${fromMytDate}T00:00:00.000+08:00`);
  const endMs = Date.parse(`${toMytDate}T23:59:59.999+08:00`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || startMs > endMs) {
    throw new Error('Invalid Malaysia date range (expected YYYY-MM-DD with from <= to).');
  }
  return {
    startUtc: new Date(startMs).toISOString(),
    endUtc: new Date(endMs).toISOString(),
  };
}

/**
 * Protects exported CSV files against spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`)
 * while conforming to RFC 4180 quoting.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  const trimmedStart = str.trimStart();
  if (
    /^[=+\-@]/.test(str) ||
    /^[=+\-@]/.test(trimmedStart) ||
    str.startsWith('\t') ||
    str.startsWith('\r')
  ) {
    // Only leave plain negative numbers unprefixed? No — customer text or strings starting with `-`
    // can execute formulas in Excel/Calc; numeric sen/RM columns are formatted as `RM12.00` or positive ints.
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const pair of cookieHeader.split(';')) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const k = pair.slice(0, eqIdx).trim();
    const v = pair.slice(eqIdx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function inspectUploadedBytes(
  bytes: Uint8Array,
  expectedCategory: 'pdf' | 'image'
): { valid: boolean; detectedMime: string; reason?: string } {
  if (bytes.byteLength === 0) {
    return { valid: false, detectedMime: '', reason: 'Uploaded file is empty (0 bytes).' };
  }

  if (expectedCategory === 'pdf') {
    // Valid PDFs begin with `%PDF-` (0x25 0x50 0x44 0x46 0x2D)
    if (
      bytes.byteLength < 16 ||
      bytes[0] !== 0x25 ||
      bytes[1] !== 0x50 ||
      bytes[2] !== 0x44 ||
      bytes[3] !== 0x46 ||
      bytes[4] !== 0x2d
    ) {
      return { valid: false, detectedMime: '', reason: 'File lacks valid %PDF- magic header.' };
    }
    return { valid: true, detectedMime: 'application/pdf' };
  }

  // Image validation: PNG, JPEG, WEBP, or sanitized static SVG
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { valid: true, detectedMime: 'image/png' };
  }
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, detectedMime: 'image/jpeg' };
  }
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, detectedMime: 'image/webp' };
  }

  // Check for clean static SVG (rejects <script, foreignObject, javascript:, or inline event handlers)
  const headText = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 4096));
  if (headText.includes('<svg')) {
    const fullText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (/<\s*(script|foreignObject|iframe)\b|javascript:|on[a-z]+\s*=/i.test(fullText)) {
      return {
        valid: false,
        detectedMime: '',
        reason: 'SVG contains executable script or event attributes and was rejected.',
      };
    }
    return { valid: true, detectedMime: 'image/svg+xml' };
  }

  return {
    valid: false,
    detectedMime: '',
    reason: 'Unsupported image format (accepted: PNG, JPEG, WEBP, or script-free SVG).',
  };
}

export async function loadSettings(db: D1Database): Promise<SettingsMap> {
  const res = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const map: SettingsMap = {
    shop_name: 'FalconX Kids Malaysia',
    whatsapp_number: '60174846608',
    telegram_chat_id: '',
    tng_payment_link: '',
    tng_merchant_name: 'FALCONX EDU ENTERPRISE',
    tng_qr_image_key: 'public-qr/demo-tng-qr.svg',
    order_expiry_hours: '24',
    access_days: '30',
    max_downloads_per_asset: '10',
    unique_amount_suffix: 'disabled',
    currency: 'MYR',
    catalog_order_mode: 'sort_order_asc',
    maintenance_mode: 'false',
  };
  for (const row of res.results) {
    map[row.key] = row.value;
  }
  return map;
}

export function buildSecurityHeaders(extra: Record<string, string> = {}, isPrivate = false): Headers {
  const h = new Headers({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': isPrivate ? 'no-referrer' : 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' https://challenges.cloudflare.com; base-uri 'self'; form-action 'self'",
    ...extra,
  });
  if (isPrivate) {
    h.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    h.set('Pragma', 'no-cache');
    h.set('Referrer-Policy', 'no-referrer');
    h.set('X-Robots-Tag', 'noindex, nofollow');
  }
  return h;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  options: { isPrivate?: boolean; headers?: Record<string, string> } = {}
): Response {
  const headers = buildSecurityHeaders(
    { 'Content-Type': 'application/json; charset=utf-8', ...(options.headers || {}) },
    Boolean(options.isPrivate)
  );
  return new Response(JSON.stringify(body), { status, headers });
}

export function buildWhatsAppProofUrl(params: {
  merchantWhatsapp: string;
  orderId: string;
  customerName: string;
  payableSen: number;
  locale?: 'bm' | 'en';
}): string {
  const phone = normalizeMalaysiaPhone(params.merchantWhatsapp) || '60174846608';
  const amount = formatSenToRm(params.payableSen);
  const text =
    params.locale === 'en'
      ? `Hello FalconX! Here is my TNG payment proof:\nOrder ID: ${params.orderId}\nName: ${params.customerName}\nPayable Amount: ${amount}\n(Please attach your TNG receipt screenshot before tapping send.)`
      : `Salam / Hai FalconX! Berikut maklumat bukti bayaran TNG saya:\nID Pesanan: ${params.orderId}\nNama: ${params.customerName}\nJumlah Bayaran: ${amount}\n(Sila lampirkan tangkap layar resit TNG anda sebelum menekan hantar.)`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function buildWhatsAppMerchantToCustomerUrl(params: {
  customerPhone: string;
  customerName: string;
  orderId: string;
  statusUrl?: string;
  mode: 'paid_unlocked' | 'link_recovery';
}): string {
  const phone = normalizeMalaysiaPhone(params.customerPhone) || params.customerPhone.replace(/\D/g, '');
  const text =
    params.mode === 'link_recovery'
      ? `Salam ${params.customerName}, ini pautan akses baharu untuk pesanan FalconX anda (${params.orderId}):\n${params.statusUrl || ''}\nPautan lama telah dibatalkan demi keselamatan.`
      : `Terima kasih ${params.customerName}! Pembayaran untuk pesanan FalconX (${params.orderId}) telah disahkan. Anda kini boleh memuat turun kedua-dua Edisi Warna Penuh & Edisi Jimat Dakwat melalui pautan status pesanan peribadi anda${params.statusUrl ? `:\n${params.statusUrl}` : '.'}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

/**
 * Generates a valid, standards-compliant `%PDF-1.4` binary for demo/placeholder seeding & tests.
 * Explicitly stamped DEMO PLACEHOLDER — NOT EDUCATIONAL BOOK CONTENT.
 */
export function buildDemoPdfBytes(title: string, edition: string, version = 1): Uint8Array {
  const safeText = `${title} - ${edition.toUpperCase()} - v${version} (DEMO SYSTEM PLACEHOLDER PDF - NOT FINAL BOOK)`
    .replace(/[()\\]/g, '')
    .slice(0, 110);
  const streamContent = `BT /F1 13 Tf 42 740 Td (${safeText}) Tj 0 -24 Td (FalconX Commerce Private R2 Fulfilment Verification File.) Tj 0 -20 Td (Both Full Color and Low Ink editions are delivered privately via Worker auth.) Tj ET`;
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
