import type { Transaction } from './ledger';

export interface CloudSyncConfig {
  workerUrl: string;
  email: string;
  userId: string;
  token: string;
  invoiceAlias: string;
  invoiceDomain: string;
  lastSyncedAt?: string;
}

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  salt: string;
}

export interface EncryptedSyncRecord {
  recordId: string;
  version: number;
  baseVersion?: number;
  ciphertext: string;
  iv: string;
  salt: string;
  updatedAt: string;
  deleted: boolean;
}

export interface SyncConflictItem {
  recordId: string;
  localTx: Transaction;
  remoteTx: Transaction;
  remoteVersion: number;
}

export interface ParsedInvoiceRecord {
  invoiceNo: string;
  date: string;
  sellerName: string;
  amount: number;
  items: string[];
  category: string;
  rawLine: string;
}

export interface InvoiceInboxItem {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  sellerName: string;
  amount: number;
  items: string[];
  rawCsvLine?: string;
  importedAt?: string | null;
  createdAt?: string;
}

export interface SyncAuthUser {
  id: string;
  email: string;
  invoiceAlias: string;
  invoiceDomain?: string;
}

export interface SyncAuthResponse {
  token: string;
  user: SyncAuthUser;
}

export interface SyncPushConflictDto {
  recordId: string;
  clientItem?: EncryptedSyncRecord;
  serverItem: EncryptedSyncRecord;
}

export interface SyncPushResponse {
  accepted: Array<{ recordId: string; version: number; updatedAt?: string }>;
  conflicts: SyncPushConflictDto[];
  serverTime: string;
}

export interface SyncPullResponse {
  records: EncryptedSyncRecord[];
  serverTime: string;
}

export interface SyncResult {
  pulledTransactions: Transaction[];
  conflicts: SyncConflictItem[];
  updatedVersions: Record<string, number>;
  serverTime: string;
  pushedCount: number;
}

export type SyncConflictResolution = 'keep_local' | 'keep_remote' | 'keep_both';
