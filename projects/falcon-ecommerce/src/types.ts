export interface CatalogProduct {
  id: string;
  slug: string;
  title_bm: string;
  title_en: string;
  description_bm: string;
  description_en: string;
  age_min: number;
  age_max: number;
  theme: string;
  price_sen: number;
  compare_at_price_sen: number | null;
  cover_image_key: string;
  preview_image_keys: string[];
  learning_objectives: { bm: string[]; en: string[] };
  is_demo: boolean;
  editions_included: string[];
}

export interface ShopConfig {
  shop_name: string;
  whatsapp_number: string;
  tng_merchant_name: string;
  currency: string;
  order_expiry_hours: number;
  access_days: number;
  max_downloads_per_asset: number;
  maintenance_mode: boolean;
  turnstile_site_key: string;
  default_locale: 'bm' | 'en';
}

export function formatRm(sen: number): string {
  const safe = Number.isFinite(sen) ? sen : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  return `${sign}RM${Math.floor(abs / 100).toLocaleString('en-MY')}.${String(abs % 100).padStart(2, '0')}`;
}
