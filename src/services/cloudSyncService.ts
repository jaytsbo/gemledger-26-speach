import type { Transaction } from '../types/ledger';
import type {
  CloudSyncConfig,
  EncryptedSyncRecord,
  InvoiceInboxItem,
  SyncAuthResponse,
  SyncAuthUser,
  SyncConflictItem,
  SyncConflictResolution,
  SyncPullResponse,
  SyncPushResponse,
  SyncResult,
} from '../types/sync';
import { decryptJson, encryptJson } from './e2eCrypto';

export const CLOUD_SYNC_CONFIG_KEY = 'GEMLEDGER_CLOUD_SYNC_CONFIG';
export const CLOUD_SYNC_VERSIONS_KEY = 'GEMLEDGER_CLOUD_SYNC_VERSIONS';

export type FetchLike = typeof fetch;

function getStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeWorkerUrl(workerUrl: string): string {
  const trimmed = (workerUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('請先輸入 Cloudflare Worker 同步網址。');
  }
  return trimmed;
}

function resolveFetch(fetchImpl?: FetchLike): FetchLike {
  const fn = fetchImpl ?? globalThis.fetch;
  if (typeof fn !== 'function') {
    throw new Error('目前環境缺少 fetch 實作。');
  }
  return fn;
}

async function readJsonSafe<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!response.ok) {
    let errMsg = `同步伺服器錯誤 (${response.status})`;
    try {
      const parsed = JSON.parse(text) as { error?: string; message?: string };
      if (parsed.error || parsed.message) {
        errMsg = parsed.error || parsed.message || errMsg;
      }
    } catch {
      if (text.trim()) {
        errMsg = `${errMsg}: ${text.trim().slice(0, 120)}`;
      }
    }
    throw new Error(errMsg);
  }
  if (!text.trim()) {
    return {} as T;
  }
  return JSON.parse(text) as T;
}

function normalizeAuthUser(raw: Record<string, unknown>): SyncAuthUser {
  return {
    id: String(raw.id ?? ''),
    email: String(raw.email ?? ''),
    invoiceAlias: String(raw.invoiceAlias ?? raw.invoice_alias ?? ''),
    invoiceDomain:
      typeof raw.invoiceDomain === 'string'
        ? raw.invoiceDomain
        : typeof raw.invoice_domain === 'string'
          ? raw.invoice_domain
          : undefined,
  };
}

function normalizeSyncRecord(raw: Record<string, unknown>): EncryptedSyncRecord {
  return {
    recordId: String(raw.recordId ?? raw.record_id ?? ''),
    version: Number(raw.version ?? 0),
    baseVersion:
      raw.baseVersion !== undefined
        ? Number(raw.baseVersion)
        : raw.base_version !== undefined
          ? Number(raw.base_version)
          : undefined,
    ciphertext: String(raw.ciphertext ?? ''),
    iv: String(raw.iv ?? ''),
    salt: String(raw.salt ?? ''),
    updatedAt: String(raw.updatedAt ?? raw.updated_at ?? new Date().toISOString()),
    deleted: Boolean(raw.deleted),
  };
}

function normalizeInvoiceItem(raw: Record<string, unknown>): InvoiceInboxItem {
  let items: string[] = [];
  if (Array.isArray(raw.items)) {
    items = raw.items.map((x) => String(x));
  } else if (typeof raw.items_json === 'string' && raw.items_json.trim()) {
    try {
      const parsed = JSON.parse(raw.items_json);
      if (Array.isArray(parsed)) items = parsed.map((x) => String(x));
    } catch {
      items = [];
    }
  } else if (typeof raw.itemsJson === 'string' && raw.itemsJson.trim()) {
    try {
      const parsed = JSON.parse(raw.itemsJson);
      if (Array.isArray(parsed)) items = parsed.map((x) => String(x));
    } catch {
      items = [];
    }
  }

  return {
    id: String(raw.id ?? raw.invoiceNo ?? raw.invoice_no ?? ''),
    invoiceNo: String(raw.invoiceNo ?? raw.invoice_no ?? ''),
    invoiceDate: String(raw.invoiceDate ?? raw.invoice_date ?? ''),
    sellerName: String(raw.sellerName ?? raw.seller_name ?? ''),
    amount: Number(raw.amount ?? 0),
    items,
    rawCsvLine:
      typeof raw.rawCsvLine === 'string'
        ? raw.rawCsvLine
        : typeof raw.raw_csv_line === 'string'
          ? raw.raw_csv_line
          : undefined,
    importedAt:
      typeof raw.importedAt === 'string'
        ? raw.importedAt
        : typeof raw.imported_at === 'string'
          ? raw.imported_at
          : null,
    createdAt:
      typeof raw.createdAt === 'string'
        ? raw.createdAt
        : typeof raw.created_at === 'string'
          ? raw.created_at
          : undefined,
  };
}

/**
 * Load persisted cloud sync config from localStorage. Never stores E2E passphrase.
 */
export function loadCloudSyncConfig(): CloudSyncConfig | null {
  const storage = getStorage();
  if (!storage) return null;
  const raw = storage.getItem(CLOUD_SYNC_CONFIG_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>;
    if (!parsed || typeof parsed !== 'object') return null;
    const config: CloudSyncConfig = {
      workerUrl: typeof parsed.workerUrl === 'string' ? parsed.workerUrl : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      userId: typeof parsed.userId === 'string' ? parsed.userId : '',
      token: typeof parsed.token === 'string' ? parsed.token : '',
      invoiceAlias: typeof parsed.invoiceAlias === 'string' ? parsed.invoiceAlias : '',
      invoiceDomain: typeof parsed.invoiceDomain === 'string' ? parsed.invoiceDomain : '',
      ...(typeof parsed.lastSyncedAt === 'string' ? { lastSyncedAt: parsed.lastSyncedAt } : {}),
    };
    console.log(
      `[cloudSyncService/loadCloudSyncConfig] Loaded - hasToken=${Boolean(config.token)}, workerUrl=${config.workerUrl || 'empty'}`,
    );
    return config;
  } catch {
    console.warn('[cloudSyncService/loadCloudSyncConfig] Failed - Corrupted config JSON');
    return null;
  }
}

/**
 * Persist cloud sync config to localStorage (explicitly stripping any accidental passphrase field).
 */
export function saveCloudSyncConfig(config: CloudSyncConfig): void {
  const storage = getStorage();
  if (!storage) return;
  const sanitized: CloudSyncConfig = {
    workerUrl: config.workerUrl.trim().replace(/\/+$/, ''),
    email: config.email.trim(),
    userId: config.userId,
    token: config.token,
    invoiceAlias: config.invoiceAlias,
    invoiceDomain: config.invoiceDomain,
    ...(config.lastSyncedAt ? { lastSyncedAt: config.lastSyncedAt } : {}),
  };
  storage.setItem(CLOUD_SYNC_CONFIG_KEY, JSON.stringify(sanitized));
  console.log(
    `[cloudSyncService/saveCloudSyncConfig] Saved - email=${sanitized.email || 'none'}, hasToken=${Boolean(sanitized.token)}`,
  );
}

export function clearCloudSyncConfig(): void {
  const storage = getStorage();
  if (!storage) return;
  storage.removeItem(CLOUD_SYNC_CONFIG_KEY);
  storage.removeItem(CLOUD_SYNC_VERSIONS_KEY);
  console.log('[cloudSyncService/clearCloudSyncConfig] Cleared - Removed sync config and versions');
}

export function loadLocalSyncVersions(): Record<string, number> {
  const storage = getStorage();
  if (!storage) return {};
  const raw = storage.getItem(CLOUD_SYNC_VERSIONS_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const versions: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) {
        versions[k] = Math.trunc(n);
      }
    }
    return versions;
  } catch {
    return {};
  }
}

export function saveLocalSyncVersions(versions: Record<string, number>): void {
  const storage = getStorage();
  if (!storage) return;
  storage.setItem(CLOUD_SYNC_VERSIONS_KEY, JSON.stringify(versions));
}

export async function requestMagicLink(
  workerUrl: string,
  email: string,
  fetchImpl?: FetchLike,
): Promise<{ ok: boolean; message?: string; devToken?: string }> {
  const base = normalizeWorkerUrl(workerUrl);
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('請輸入有效的 Email 地址。');
  }
  const f = resolveFetch(fetchImpl);
  console.log(`[cloudSyncService/requestMagicLink] Request - email=${cleanEmail}`);
  const res = await f(`${base}/auth/magic-link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleanEmail }),
  });
  const data = await readJsonSafe<{
    ok?: boolean;
    success?: boolean;
    message?: string;
    devToken?: string;
    token?: string;
  }>(res);
  return {
    ok: data.ok ?? data.success ?? true,
    message: data.message,
    devToken: data.devToken ?? data.token,
  };
}

export async function verifyMagicLink(
  workerUrl: string,
  token: string,
  fetchImpl?: FetchLike,
): Promise<SyncAuthResponse> {
  const base = normalizeWorkerUrl(workerUrl);
  const cleanToken = (token || '').trim();
  if (!cleanToken) {
    throw new Error('請貼上驗證連結中的 Token。');
  }
  const f = resolveFetch(fetchImpl);
  console.log('[cloudSyncService/verifyMagicLink] Request - Verifying magic link token');
  const res = await f(`${base}/auth/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: cleanToken }),
  });
  const data = await readJsonSafe<{ token: string; user: Record<string, unknown> }>(res);
  if (!data.token || !data.user) {
    throw new Error('驗證回應格式不完整。');
  }
  return {
    token: data.token,
    user: normalizeAuthUser(data.user),
  };
}

export async function signInWithGoogleIdToken(
  workerUrl: string,
  idToken: string,
  fetchImpl?: FetchLike,
): Promise<SyncAuthResponse> {
  const base = normalizeWorkerUrl(workerUrl);
  const cleanIdToken = (idToken || '').trim();
  if (!cleanIdToken) {
    throw new Error('請提供 Google ID Token。');
  }
  const f = resolveFetch(fetchImpl);
  console.log('[cloudSyncService/signInWithGoogleIdToken] Request - Verifying Google ID token');
  const res = await f(`${base}/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: cleanIdToken }),
  });
  const data = await readJsonSafe<{ token: string; user: Record<string, unknown> }>(res);
  if (!data.token || !data.user) {
    throw new Error('Google 登入回應格式不完整。');
  }
  return {
    token: data.token,
    user: normalizeAuthUser(data.user),
  };
}

/**
 * Encrypt local transactions on-device, push with optimistic concurrency `baseVersion`,
 * pull remote updates since `config.lastSyncedAt`, and decrypt remote records & conflicts.
 */
export async function syncTransactionsEncrypted(params: {
  config: CloudSyncConfig;
  passphrase: string;
  localTransactions: Transaction[];
  localVersions: Record<string, number>;
  fetchImpl?: FetchLike;
}): Promise<SyncResult> {
  const { config, passphrase, localTransactions, localVersions, fetchImpl } = params;
  const base = normalizeWorkerUrl(config.workerUrl);
  if (!config.token) {
    throw new Error('尚未登入雲端同步帳號。');
  }
  if (!passphrase || !passphrase.trim()) {
    throw new Error('請輸入端對端加密密碼（Passphrase）。');
  }

  const f = resolveFetch(fetchImpl);
  const authHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.token}`,
  };

  console.log(
    `[cloudSyncService/syncTransactionsEncrypted] Start - localTx=${localTransactions.length}, since=${config.lastSyncedAt || 'initial'}`,
  );

  const localTxMap = new Map<string, Transaction>();
  const encryptedRecords: EncryptedSyncRecord[] = [];
  const nowIso = new Date().toISOString();

  for (const tx of localTransactions) {
    const recordId = String(tx.id);
    localTxMap.set(recordId, tx);
    const payload = await encryptJson(tx, passphrase);
    const baseVersion = localVersions[recordId] ?? 0;
    encryptedRecords.push({
      recordId,
      version: baseVersion,
      baseVersion,
      ciphertext: payload.ciphertext,
      iv: payload.iv,
      salt: payload.salt,
      updatedAt: tx.updatedAt || nowIso,
      deleted: false,
    });
  }

  // 1. Push encrypted records
  const pushHttpRes = await f(`${base}/sync/push`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ records: encryptedRecords }),
  });
  const pushData = await readJsonSafe<SyncPushResponse>(pushHttpRes);

  const updatedVersions: Record<string, number> = { ...localVersions };
  const acceptedList = Array.isArray(pushData.accepted) ? pushData.accepted : [];
  for (const item of acceptedList) {
    const rid = String(item.recordId ?? (item as unknown as { record_id?: string }).record_id ?? '');
    if (rid && Number.isFinite(Number(item.version))) {
      updatedVersions[rid] = Number(item.version);
    }
  }

  // 2. Decrypt any push conflicts
  const conflicts: SyncConflictItem[] = [];
  const conflictIds = new Set<string>();
  const rawConflicts = Array.isArray(pushData.conflicts) ? pushData.conflicts : [];
  for (const c of rawConflicts) {
    const serverItem = normalizeSyncRecord(
      (c.serverItem ?? {}) as unknown as Record<string, unknown>,
    );
    const recordId = c.recordId || serverItem.recordId;
    if (!recordId || !serverItem.ciphertext) continue;

    const remoteTx = await decryptJson<Transaction>(
      {
        ciphertext: serverItem.ciphertext,
        iv: serverItem.iv,
        salt: serverItem.salt,
      },
      passphrase,
    );

    let localTx = localTxMap.get(recordId);
    if (!localTx && c.clientItem?.ciphertext) {
      localTx = await decryptJson<Transaction>(
        {
          ciphertext: c.clientItem.ciphertext,
          iv: c.clientItem.iv,
          salt: c.clientItem.salt,
        },
        passphrase,
      );
    }
    if (!localTx) continue;

    conflictIds.add(recordId);
    conflicts.push({
      recordId,
      localTx,
      remoteTx,
      remoteVersion: serverItem.version,
    });
  }

  // 3. Pull remote changes since lastSyncedAt
  const sinceQuery = config.lastSyncedAt
    ? `?since=${encodeURIComponent(config.lastSyncedAt)}`
    : '';
  const pullHttpRes = await f(`${base}/sync/pull${sinceQuery}`, {
    method: 'GET',
    headers: authHeaders,
  });
  const pullData = await readJsonSafe<SyncPullResponse>(pullHttpRes);

  const pulledTransactions: Transaction[] = [];
  const pulledRecords = Array.isArray(pullData.records) ? pullData.records : [];
  for (const rawRec of pulledRecords) {
    const rec = normalizeSyncRecord(rawRec as unknown as Record<string, unknown>);
    if (!rec.recordId) continue;

    if (rec.version > 0 && !conflictIds.has(rec.recordId)) {
      updatedVersions[rec.recordId] = Math.max(updatedVersions[rec.recordId] ?? 0, rec.version);
    }
    if (rec.deleted || conflictIds.has(rec.recordId) || !rec.ciphertext) {
      continue;
    }

    const tx = await decryptJson<Transaction>(
      {
        ciphertext: rec.ciphertext,
        iv: rec.iv,
        salt: rec.salt,
      },
      passphrase,
    );
    pulledTransactions.push(tx);
  }

  const serverTime = pullData.serverTime || pushData.serverTime || nowIso;
  console.log(
    `[cloudSyncService/syncTransactionsEncrypted] Done - pushed=${acceptedList.length}, pulled=${pulledTransactions.length}, conflicts=${conflicts.length}`,
  );

  return {
    pulledTransactions,
    conflicts,
    updatedVersions,
    serverTime,
    pushedCount: acceptedList.length,
  };
}

export async function fetchInvoiceInbox(
  config: CloudSyncConfig,
  fetchImpl?: FetchLike,
): Promise<InvoiceInboxItem[]> {
  const base = normalizeWorkerUrl(config.workerUrl);
  if (!config.token) {
    throw new Error('尚未登入雲端同步帳號。');
  }
  const f = resolveFetch(fetchImpl);
  console.log('[cloudSyncService/fetchInvoiceInbox] Request - Fetching inbox invoices');
  const res = await f(`${base}/invoices/inbox`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${config.token}`,
    },
  });
  const data = await readJsonSafe<
    InvoiceInboxItem[] | { invoices?: Record<string, unknown>[]; items?: Record<string, unknown>[] }
  >(res);

  const rawList = Array.isArray(data)
    ? data
    : Array.isArray(data.invoices)
      ? data.invoices
      : Array.isArray(data.items)
        ? data.items
        : [];
  const normalized = rawList.map((item) =>
    normalizeInvoiceItem(item as unknown as Record<string, unknown>),
  );
  console.log(`[cloudSyncService/fetchInvoiceInbox] Done - count=${normalized.length}`);
  return normalized;
}

export async function ackInvoices(
  config: CloudSyncConfig,
  invoiceNos: string[],
  fetchImpl?: FetchLike,
): Promise<{ ok: boolean; ackedCount: number }> {
  const base = normalizeWorkerUrl(config.workerUrl);
  if (!config.token) {
    throw new Error('尚未登入雲端同步帳號。');
  }
  const cleanNos = invoiceNos.map((n) => n.trim()).filter(Boolean);
  if (cleanNos.length === 0) {
    return { ok: true, ackedCount: 0 };
  }
  const f = resolveFetch(fetchImpl);
  console.log(`[cloudSyncService/ackInvoices] Request - count=${cleanNos.length}`);
  const res = await f(`${base}/invoices/ack`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.token}`,
    },
    body: JSON.stringify({ invoiceNos: cleanNos }),
  });
  await readJsonSafe<unknown>(res);
  return { ok: true, ackedCount: cleanNos.length };
}

/**
 * Pure conflict resolution helper supporting keep_local, keep_remote, and keep_both.
 * `keep_both` clones the remote transaction with a fresh unique ID so neither edit is lost.
 */
export function resolveSyncConflict(
  conflict: SyncConflictItem,
  resolution: SyncConflictResolution,
): { toUpsert: Transaction[]; resolvedRecordId: string } {
  console.log(
    `[cloudSyncService/resolveSyncConflict] Resolve - recordId=${conflict.recordId}, resolution=${resolution}`,
  );

  if (resolution === 'keep_local') {
    return {
      toUpsert: [{ ...conflict.localTx }],
      resolvedRecordId: conflict.recordId,
    };
  }

  if (resolution === 'keep_remote') {
    return {
      toUpsert: [{ ...conflict.remoteTx }],
      resolvedRecordId: conflict.recordId,
    };
  }

  // keep_both: preserve local record as-is and clone remote edit under a new unique ID
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const clonedRemoteId = `${String(conflict.remoteTx.id)}_remote_${suffix}`;
  const noteBase = (conflict.remoteTx.note || '').trim();
  const clonedRemote: Transaction = {
    ...conflict.remoteTx,
    id: clonedRemoteId,
    note: noteBase ? `${noteBase} [雲端衝突保留]` : '[雲端衝突保留]',
  };

  return {
    toUpsert: [{ ...conflict.localTx }, clonedRemote],
    resolvedRecordId: conflict.recordId,
  };
}
