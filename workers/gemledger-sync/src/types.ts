/**
 * Shared Worker environment bindings, minimal Cloudflare ambient interfaces
 * (so this package typechecks standalone without @cloudflare/workers-types),
 * and API request/response DTOs.
 */

export interface D1Meta {
  changes?: number;
  last_row_id?: number;
  duration?: number;
  rows_read?: number;
  rows_written?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
  error?: string;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec(query: string): Promise<{ count: number; duration: number }>;
}

export interface ForwardableEmailMessage {
  readonly from: string;
  readonly to: string;
  readonly headers: Headers;
  readonly raw: ReadableStream<Uint8Array>;
  readonly rawSize: number;
  setReject(reason: string): void;
  forward(rcptTo: string, headers?: Headers): Promise<void>;
}

export interface Env {
  DB: D1Database;
  JWT_SECRET: string;
  GOOGLE_CLIENT_ID?: string;
  RESEND_API_KEY?: string;
  ALLOWED_ORIGIN?: string;
  INVOICE_DOMAIN?: string;
  MAGIC_LINK_FROM?: string;
  MAGIC_LINK_URL_BASE?: string;
}

// ---------------------------------------------------------------------------
// Database Row Types (snake_case)
// ---------------------------------------------------------------------------

export type AuthProvider = 'magic_link' | 'google';

export interface UserRow {
  id: string;
  email: string;
  provider: string;
  invoice_alias: string;
  created_at: string;
}

export interface MagicLinkRow {
  token_hash: string;
  email: string;
  expires_at: string;
  used_at: string | null;
}

export interface EncryptedRecordRow {
  user_id: string;
  record_id: string;
  version: number;
  ciphertext: string;
  iv: string;
  salt: string;
  updated_at: string;
  deleted: number;
}

export interface InvoiceInboxRow {
  id: string;
  user_id: string;
  invoice_no: string;
  invoice_date: string;
  seller_name: string;
  amount: number;
  items_json: string | null;
  raw_csv_line: string | null;
  imported_at: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Auth DTOs
// ---------------------------------------------------------------------------

export interface UserDTO {
  id: string;
  email: string;
  provider: AuthProvider;
  invoiceAlias: string;
  invoiceDomain?: string;
  invoiceEmail?: string;
  createdAt: string;
}

export interface JwtPayload {
  sub: string;
  email: string;
  provider: AuthProvider;
  invoiceAlias: string;
  iat: number;
  exp: number;
}

export interface AuthSuccessResponse {
  token: string;
  user: UserDTO;
}

export interface MagicLinkRequestResponse {
  ok: true;
  sent: boolean;
  devMode?: boolean;
  expiresAt: string;
  message: string;
}

// ---------------------------------------------------------------------------
// Sync DTOs
// ---------------------------------------------------------------------------

export interface EncryptedRecordDTO {
  recordId: string;
  version: number;
  ciphertext: string;
  iv: string;
  salt: string;
  updatedAt: string;
  deleted: boolean;
}

export interface SyncPushItem {
  recordId: string;
  baseVersion: number;
  ciphertext: string;
  iv: string;
  salt: string;
  updatedAt?: string;
  deleted?: boolean;
}

export interface SyncConflict {
  recordId: string;
  clientItem: SyncPushItem;
  serverItem: EncryptedRecordDTO;
}

export interface SyncPullResponse {
  records: EncryptedRecordDTO[];
  serverTime: string;
}

export interface SyncPushResponse {
  accepted: EncryptedRecordDTO[];
  conflicts: SyncConflict[];
  serverTime: string;
}

// ---------------------------------------------------------------------------
// e-Invoice DTOs
// ---------------------------------------------------------------------------

export interface InvoiceLineItem {
  name: string;
  quantity: number;
  unitPrice?: number;
  amount: number;
}

export interface ParsedInvoice {
  invoiceNo: string;
  invoiceDate: string;
  sellerName: string;
  amount: number;
  items: InvoiceLineItem[];
  rawCsvLine: string;
  isVoid?: boolean;
}

export interface InvoiceInboxItem {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  sellerName: string;
  amount: number;
  items: string[];
  lineItems: InvoiceLineItem[];
  rawCsvLine: string | null;
  importedAt: string | null;
  createdAt: string;
}

export interface InvoiceInboxResponse {
  invoices: InvoiceInboxItem[];
  serverTime: string;
}

export interface InvoiceAckResponse {
  acked: number;
  invoiceNos: string[];
  serverTime: string;
}
