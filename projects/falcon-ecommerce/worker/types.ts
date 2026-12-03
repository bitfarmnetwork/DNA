export type OrderStatus =
  | 'pending_payment'
  | 'proof_submitted'
  | 'needs_review'
  | 'paid'
  | 'cancelled'
  | 'expired'
  | 'paid_after_expiry'
  | 'refunded';

export type EditionType = 'full_color' | 'low_ink' | 'bonus';

export interface D1Meta {
  changes: number;
  duration?: number;
  last_row_id?: number;
  rows_read?: number;
  rows_written?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec(query: string): Promise<{ count: number; duration: number }>;
}

export interface R2Range {
  offset?: number;
  length?: number;
  suffix?: number;
}

export interface R2GetOptions {
  range?: R2Range;
}

export interface R2PutOptions {
  httpMetadata?: {
    contentType?: string;
    contentDisposition?: string;
    cacheControl?: string;
  };
  customMetadata?: Record<string, string>;
}

export interface R2Object {
  key: string;
  size: number;
  etag: string;
  uploaded: Date;
  httpMetadata?: {
    contentType?: string;
    contentDisposition?: string;
    cacheControl?: string;
  };
  customMetadata?: Record<string, string>;
  range?: { offset: number; length: number };
}

export interface R2ObjectBody extends R2Object {
  body: ReadableStream<Uint8Array>;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
}

export interface R2UploadedPart {
  partNumber: number;
  etag: string;
}

export interface R2MultipartUpload {
  key: string;
  uploadId: string;
  uploadPart(partNumber: number, value: Uint8Array | ArrayBuffer): Promise<R2UploadedPart>;
  abort(): Promise<void>;
  complete(uploadedParts: R2UploadedPart[]): Promise<R2Object>;
}

export interface R2ObjectsList {
  objects: R2Object[];
  truncated: boolean;
  cursor?: string;
}

export interface R2Bucket {
  head(key: string): Promise<R2Object | null>;
  get(key: string, options?: R2GetOptions): Promise<R2ObjectBody | null>;
  put(
    key: string,
    value: Uint8Array | ArrayBuffer | ReadableStream<Uint8Array> | string,
    options?: R2PutOptions
  ): Promise<R2Object>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<R2ObjectsList>;
  createMultipartUpload(key: string, options?: R2PutOptions): Promise<R2MultipartUpload>;
  resumeMultipartUpload(key: string, uploadId: string): R2MultipartUpload;
}

export interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

export interface ScheduledControllerLike {
  cron: string;
  scheduledTime: number;
}

export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS?: AssetsFetcher;

  ENVIRONMENT?: string;
  PUBLIC_TURNSTILE_SITE_KEY?: string;
  PUBLIC_DEFAULT_LOCALE?: string;

  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  ADMIN_ALLOWED_EMAILS?: string;

  ORDER_TOKEN_PEPPER?: string;
  ADMIN_SESSION_SECRET?: string;
  ADMIN_PASSPHRASE_SHA256?: string;
  TURNSTILE_SECRET_KEY?: string;
  TELEGRAM_BOT_TOKEN?: string;

  // Optional test-only hooks (never set in production wrangler.toml)
  CUSTOM_FETCH?: typeof fetch;
}

export interface ProductRow {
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
  preview_image_keys: string;
  learning_objectives: string;
  published: number;
  is_demo: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ProductAssetRow {
  id: string;
  product_id: string;
  edition: EditionType;
  label: string;
  r2_key: string;
  version: number;
  checksum: string;
  size_bytes: number;
  active: number;
  created_at: string;
}

export interface AssetSnapshotItem {
  asset_id: string;
  edition: EditionType;
  label: string;
  r2_key: string;
  version: number;
  checksum: string;
  size_bytes: number;
}

export interface OrderRow {
  id: string;
  request_key: string;
  checkout_payload_hash: string;
  status: OrderStatus;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  total_sen: number;
  payable_sen: number;
  payment_reference: string | null;
  customer_submitted_reference: string | null;
  proof_submitted_at: string | null;
  paid_at: string | null;
  expires_at: string;
  access_expires_at: string | null;
  customer_notified_at: string | null;
  status_token_hash: string;
  token_generation: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string;
  title_snapshot: string;
  price_sen_snapshot: number;
  asset_versions_snapshot: string;
}

export type SettingsMap = Record<string, string>;
