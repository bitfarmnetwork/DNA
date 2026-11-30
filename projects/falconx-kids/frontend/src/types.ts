export interface Product {
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  age: string;
  pages: number;
  price: number; // RM, display value from backend
  original_price?: number;
  rating: number;
  reviews: number;
  badge?: string;
  color: string;
  cover?: string;
  year: string;
  theme: string;
  featured: boolean;
  demo: boolean;
  preview_pages?: string[];
}

export interface StoreInfo {
  whatsapp: string;
  whatsappDisplay: string;
  tngName: string;
  tngLink?: string;
  tngQr?: string;
  orderExpiryHours: number;
  downloadDays: number;
  downloadLimit: number;
  banners: string[];
  maintenance: boolean;
}

export interface CartLine {
  slug: string;
  qty: number;
}

export interface CheckoutProduct {
  slug: string;
  title: string;
  qty: number;
  price: number;
  priceSen: number;
  lineTotal: number;
}

export interface CheckoutResponse {
  ok: boolean;
  orderId: string;
  accessToken: string;
  totalSen: number;
  statusUrl: string;
}

export type OrderStatus =
  | 'pending_payment'
  | 'payment_submitted'
  | 'under_review'
  | 'paid'
  | 'expired'
  | 'cancelled'
  | 'paid_after_expiry'
  | 'refunded';

export interface OrderItemView {
  slug: string;
  title: string;
  qty: number;
  priceSen: number;
  lineTotalSen: number;
  color?: string;
  cover?: string;
  entitlements: {
    edition: string;
    label: string;
    remaining: number;
    limit: number;
    available: boolean;
  }[];
}

export interface OrderView {
  order: {
    id: string;
    status: OrderStatus;
    statusLabel: string;
    statusDescription: string;
    customerName: string;
    totalSen: number;
    createdAt: string;
    payBy: string | null;
    paidAt: string | null;
    downloadAccessUntil: string | null;
  };
  items: OrderItemView[];
  settings: {
    whatsapp: string;
    tngName: string;
    tngLink?: string;
    tngQr?: string;
  };
  waMessage: string;
}

export const STATUS_META: Record<OrderStatus, { label: string; description: string; classes: string; emoji: string }> = {
  pending_payment: {
    label: 'Menunggu Bayaran',
    description: 'Pesanan anda menunggu bayaran Touch \u2019n Go eWallet. Selesaikan bayaran sebelum tamat tempoh.',
    classes: 'bg-mango-400/25 text-mango-600 border-mango-400',
    emoji: '\u23F3',
  },
  payment_submitted: {
    label: 'Bayaran Dihantar',
    description: 'Anda telah mengetahui kami melalui WhatsApp. Bukti bayaran sedang menunggu semakan merchandiser.',
    classes: 'bg-sky-100 text-sky-700 border-sky-300',
    emoji: '\uD83D\uDCE4',
  },
  under_review: {
    label: 'Dalam Semakan',
    description: 'Merchant sedang menyemak bukti bayaran anda. Ini biasanya mengambil masa kurang dari sejam.',
    classes: 'bg-indigo-100 text-indigo-700 border-indigo-300',
    emoji: '\uD83D\uDD0D',
  },
  paid: {
    label: 'Bayaran Berjaya',
    description: 'Terima kasih! Muat turun edisi Warna Penuh dan Jimat Dakwat anda di bawah.',
    classes: 'bg-emerald-100 text-emerald-700 border-emerald-300',
    emoji: '\u2705',
  },
  expired: {
    label: 'Tamat Tempoh',
    description: 'Tempoh bayaran telah tamat. Sila buat pesanan baharu atau hubungi kami di WhatsApp untuk bantuan.',
    classes: 'bg-orange-100 text-orange-700 border-orange-300',
    emoji: '\u26A0\uFE0F',
  },
  cancelled: {
    label: 'Dibatalkan',
    description: 'Pesanan ini telah dibatalkan. Hubungi kami di WhatsApp jika ini adalah kesilapan.',
    classes: 'bg-rose-100 text-rose-700 border-rose-300',
    emoji: '\uD83D\uDED1',
  },
  paid_after_expiry: {
    label: 'Bayaran Lewat Diterima',
    description: 'Bayaran diterima selepas tempoh tamat, tetapi merchant telah meluluskannya. Sila muat turun fail anda.',
    classes: 'bg-teal-100 text-teal-700 border-teal-300',
    emoji: '\uD83D\uDCB0',
  },
  refunded: {
    label: 'Dipulangkan',
    description: 'Bayaran telah dipulangkan dan akses muat turun telah ditarik balik.',
    classes: 'bg-stone-200 text-stone-600 border-stone-300',
    emoji: '\uD83D\uDD01',
  },
};
