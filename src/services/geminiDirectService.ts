import {
  AIBookkeeperResponse,
  AIParsedDraft,
  CustomSettings,
  GeminiConnectionTestResult,
  GeminiFailureCode,
} from '../types/ledger';
import { normalizeCurrencyCode } from '../utils/currency';
import { normalizeDateStr, normalizeTimeStr } from '../utils/dateTime';
import { normalizeTags } from '../utils/reimbursement';
import { fallbackParseTransaction } from './fallbackParser';

const USER_GEMINI_KEY_STORAGE = 'GEMLEDGER_USER_GEMINI_API_KEY';
const MODEL_CAP_CACHE_STORAGE = 'GEMLEDGER_GEMINI_MODEL_CAP_CACHE_V1';
const MODEL_COOLDOWN_STORAGE = 'GEMLEDGER_GEMINI_MODEL_COOLDOWN_V1';
const MODEL_COOLDOWN_MS = 5 * 60 * 1000;
const GEMINI_TEST_TIMEOUT_MS = 10000;
const GEMINI_TEXT_TIMEOUT_MS = 8000;
const GEMINI_MEDIA_TIMEOUT_MS = 30000;
const SECURE_STORE_RETRY_DELAY_MS = 150;
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

export const GEMINI_MAX_OUTPUT_TOKENS = 2048;
export const GEMINI_THINKING_LEVEL = 'minimal' as const;

export const BOOKKEEPER_LITE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING' },
    transactions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          amount: { type: 'NUMBER' },
          currency: { type: 'STRING' },
          category: { type: 'STRING' },
          account: { type: 'STRING' },
          date: { type: 'STRING' },
          time: { type: 'STRING' },
          note: { type: 'STRING' },
        },
        required: ['name', 'amount', 'currency', 'category', 'account', 'date', 'time', 'note'],
      },
    },
  },
  required: ['reply', 'transactions'],
} as const;

export const BOOKKEEPER_LITE_WITH_PROJECT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING' },
    transactions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          amount: { type: 'NUMBER' },
          currency: { type: 'STRING' },
          category: { type: 'STRING' },
          account: { type: 'STRING' },
          date: { type: 'STRING' },
          time: { type: 'STRING' },
          note: { type: 'STRING' },
          projectId: { type: 'STRING' },
        },
        required: ['name', 'amount', 'currency', 'category', 'account', 'date', 'time', 'note'],
      },
    },
  },
  required: ['reply', 'transactions'],
} as const;

export const BOOKKEEPER_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING' },
    transactions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          amount: { type: 'NUMBER' },
          currency: { type: 'STRING' },
          category: { type: 'STRING' },
          account: { type: 'STRING' },
          date: { type: 'STRING' },
          time: { type: 'STRING' },
          note: { type: 'STRING' },
          tags: { type: 'ARRAY', items: { type: 'STRING' } },
          projectId: { type: 'STRING' },
          splitGroupKey: { type: 'STRING' },
          reimbursementStatus: { type: 'STRING' },
        },
        required: ['name', 'amount', 'currency', 'category', 'account', 'date', 'time', 'note'],
      },
    },
  },
  required: ['reply', 'transactions'],
} as const;

export type AdaptiveGenerationField = 'thinkingConfig' | 'responseSchema';

const unsupportedModelFields = new Map<string, Set<AdaptiveGenerationField>>();
const modelCooldownUntil = new Map<string, number>();
let capCacheHydrated = false;

function hydrateModelCapabilitiesCache(): void {
  if (capCacheHydrated) return;
  capCacheHydrated = true;
  if (!isWebStorageAvailable()) return;
  try {
    const raw = (globalThis as any).localStorage.getItem(MODEL_CAP_CACHE_STORAGE);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        for (const [model, fields] of Object.entries(parsed)) {
          if (!Array.isArray(fields)) continue;
          const valid = new Set<AdaptiveGenerationField>();
          for (const f of fields) {
            if (f === 'thinkingConfig' || f === 'responseSchema') {
              valid.add(f);
            }
          }
          if (valid.size > 0) {
            unsupportedModelFields.set(model, valid);
          }
        }
      }
    }
    const rawCooldown = (globalThis as any).localStorage.getItem(MODEL_COOLDOWN_STORAGE);
    if (rawCooldown) {
      const parsedCooldown = JSON.parse(rawCooldown) as Record<string, unknown>;
      const now = Date.now();
      if (parsedCooldown && typeof parsedCooldown === 'object') {
        for (const [model, until] of Object.entries(parsedCooldown)) {
          if (typeof until === 'number' && Number.isFinite(until) && until > now) {
            modelCooldownUntil.set(model, until);
          }
        }
      }
    }
  } catch (err) {
    console.warn(
      '[GeminiDirect/hydrateModelCapabilitiesCache] Failed -',
      err instanceof Error ? err.message : 'unknown',
    );
  }
}

function persistModelCooldownCache(): void {
  if (!isWebStorageAvailable()) return;
  try {
    const now = Date.now();
    const obj: Record<string, number> = {};
    for (const [model, until] of modelCooldownUntil.entries()) {
      if (until > now) {
        obj[model] = until;
      } else {
        modelCooldownUntil.delete(model);
      }
    }
    if (Object.keys(obj).length > 0) {
      (globalThis as any).localStorage.setItem(MODEL_COOLDOWN_STORAGE, JSON.stringify(obj));
    } else {
      (globalThis as any).localStorage.removeItem(MODEL_COOLDOWN_STORAGE);
    }
  } catch (err) {
    console.warn(
      '[GeminiDirect/persistModelCooldownCache] Failed -',
      err instanceof Error ? err.message : 'unknown',
    );
  }
}

function markModelCooldown(model: string): void {
  modelCooldownUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
  persistModelCooldownCache();
}

function clearModelCooldown(model: string): void {
  if (modelCooldownUntil.delete(model)) {
    persistModelCooldownCache();
  }
}

function orderModelsByCooldown(modelsCascade: readonly string[]): string[] {
  const now = Date.now();
  const healthy: string[] = [];
  const cooledDown: string[] = [];
  for (const model of modelsCascade) {
    const until = modelCooldownUntil.get(model);
    if (until !== undefined && until > now) {
      cooledDown.push(model);
    } else {
      if (until !== undefined) {
        modelCooldownUntil.delete(model);
      }
      healthy.push(model);
    }
  }
  return [...healthy, ...cooledDown];
}

function persistModelCapabilitiesCache(): void {
  if (!isWebStorageAvailable()) return;
  try {
    const obj: Record<string, AdaptiveGenerationField[]> = {};
    for (const [model, fields] of unsupportedModelFields.entries()) {
      if (fields.size > 0) {
        obj[model] = Array.from(fields);
      }
    }
    (globalThis as any).localStorage.setItem(MODEL_CAP_CACHE_STORAGE, JSON.stringify(obj));
  } catch (err) {
    console.warn(
      '[GeminiDirect/persistModelCapabilitiesCache] Failed -',
      err instanceof Error ? err.message : 'unknown',
    );
  }
}

export function resetModelCapabilitiesCache(): void {
  unsupportedModelFields.clear();
  modelCooldownUntil.clear();
  capCacheHydrated = false;
  if (isWebStorageAvailable()) {
    try {
      (globalThis as any).localStorage.removeItem(MODEL_CAP_CACHE_STORAGE);
      (globalThis as any).localStorage.removeItem(MODEL_COOLDOWN_STORAGE);
    } catch {
      // ignore storage cleanup errors
    }
  }
}

export interface SecureStoreLike {
  getItemAsync: (k: string) => Promise<string | null>;
  setItemAsync: (k: string, v: string) => Promise<void>;
  deleteItemAsync: (k: string) => Promise<void>;
}

export interface GeminiStorageOptions {
  secureStore?: SecureStoreLike | null;
  retryDelayMs?: number;
}

export interface GeminiDirectCallOptions {
  retryDelayMs?: number;
  textTimeoutMs?: number;
  mediaTimeoutMs?: number;
  forcedProjectId?: string | null;
}

let memoryApiKeyFallback: string | null = null;

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function isAbortError(err: unknown, controller: AbortController | null): boolean {
  const errName =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name: unknown }).name)
      : '';
  return errName === 'AbortError' || controller?.signal?.aborted === true;
}

function isWebStorageAvailable(): boolean {
  try {
    return (
      typeof globalThis !== 'undefined' &&
      typeof (globalThis as any).localStorage !== 'undefined' &&
      Boolean((globalThis as any).localStorage)
    );
  } catch {
    return false;
  }
}

function getSecureStore(): SecureStoreLike | null {
  try {
    const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
    if (!isWebStorageAvailable() && !isNode) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require('expo-secure-store');
    }
  } catch (err) {
    console.warn(
      '[GeminiDirect/getSecureStore] Unavailable -',
      err instanceof Error ? err.message : 'require failed',
    );
    return null;
  }
  return null;
}

/**
 * Persist the user's personal Gemini API key in SecureStore (native) or localStorage (web).
 * Throws when no persistent storage backend is available so callers never show fake success.
 */
export async function saveUserGeminiApiKey(
  apiKey: string,
  options?: Pick<GeminiStorageOptions, 'secureStore'>,
): Promise<void> {
  const clean = apiKey.trim();
  const useLocalStorage = options?.secureStore === undefined && isWebStorageAvailable();

  if (useLocalStorage) {
    try {
      if (clean) {
        (globalThis as any).localStorage.setItem(USER_GEMINI_KEY_STORAGE, clean);
      } else {
        (globalThis as any).localStorage.removeItem(USER_GEMINI_KEY_STORAGE);
      }
      memoryApiKeyFallback = clean || null;
      console.log(`[GeminiDirect/saveUserGeminiApiKey] Saved - Storage:localStorage, hasKey=${Boolean(clean)}`);
      return;
    } catch (err) {
      console.warn(
        `[GeminiDirect/saveUserGeminiApiKey] Error - localStorage write failed (${err instanceof Error ? err.message : 'unknown'})`,
      );
      throw new Error('無法存取安全儲存空間，無法持久化 API Key');
    }
  }

  const secureStore = options?.secureStore !== undefined ? options.secureStore : getSecureStore();
  if (!secureStore) {
    console.error('[GeminiDirect/saveUserGeminiApiKey] Error - Persistent storage unavailable');
    throw new Error('無法存取安全儲存空間，無法持久化 API Key');
  }

  if (clean) {
    await secureStore.setItemAsync(USER_GEMINI_KEY_STORAGE, clean);
  } else {
    await secureStore.deleteItemAsync(USER_GEMINI_KEY_STORAGE);
  }
  memoryApiKeyFallback = clean || null;
  console.log(`[GeminiDirect/saveUserGeminiApiKey] Saved - Storage:SecureStore, hasKey=${Boolean(clean)}`);
}

/**
 * Load the user's personal Gemini API key from local secure storage.
 * Retries SecureStore reads once (~150ms) before falling back to memory cache.
 */
export async function loadUserGeminiApiKey(options?: GeminiStorageOptions): Promise<string> {
  const retryDelayMs = options?.retryDelayMs ?? SECURE_STORE_RETRY_DELAY_MS;
  const useLocalStorage = options?.secureStore === undefined && isWebStorageAvailable();

  if (useLocalStorage) {
    try {
      const raw = (globalThis as any).localStorage.getItem(USER_GEMINI_KEY_STORAGE);
      const key = (raw ?? '').trim();
      memoryApiKeyFallback = key || null;
      console.log(
        `[GeminiDirect/loadUserGeminiApiKey] Loaded - Storage:localStorage, hasKey=${Boolean(key)}`,
      );
      return key;
    } catch (err) {
      const fallbackKey = (memoryApiKeyFallback ?? '').trim();
      console.warn(
        `[GeminiDirect/loadUserGeminiApiKey] Fallback - localStorage read failed (${err instanceof Error ? err.message : 'unknown'}), hasMemoryKey=${Boolean(fallbackKey)}`,
      );
      return fallbackKey;
    }
  }

  const secureStore = options?.secureStore !== undefined ? options.secureStore : getSecureStore();
  if (!secureStore) {
    const fallbackKey = (memoryApiKeyFallback ?? '').trim();
    console.warn(
      `[GeminiDirect/loadUserGeminiApiKey] Fallback - SecureStore unavailable, hasMemoryKey=${Boolean(fallbackKey)}`,
    );
    return fallbackKey;
  }

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const raw = await secureStore.getItemAsync(USER_GEMINI_KEY_STORAGE);
      const key = (raw ?? '').trim();
      memoryApiKeyFallback = key || null;
      console.log(
        `[GeminiDirect/loadUserGeminiApiKey] Loaded - Storage:SecureStore, Attempt:${attempt}, hasKey=${Boolean(key)}`,
      );
      return key;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'unknown';
      if (attempt === 1) {
        console.warn(
          `[GeminiDirect/loadUserGeminiApiKey] Retry - SecureStore getItemAsync failed on attempt 1 (${msg}), retrying in ${retryDelayMs}ms`,
        );
        await sleep(retryDelayMs);
      } else {
        const fallbackKey = (memoryApiKeyFallback ?? '').trim();
        console.warn(
          `[GeminiDirect/loadUserGeminiApiKey] Fallback - SecureStore getItemAsync failed twice (${msg}), returning memory cache (hasMemoryKey=${Boolean(fallbackKey)})`,
        );
        return fallbackKey;
      }
    }
  }

  return (memoryApiKeyFallback ?? '').trim();
}

/**
 * Clear the user's stored Gemini API key from both memory and persistent storage.
 */
export async function clearUserGeminiApiKey(
  options?: Pick<GeminiStorageOptions, 'secureStore'>,
): Promise<void> {
  console.log('[GeminiDirect/clearUserGeminiApiKey] Clearing stored key');
  memoryApiKeyFallback = null;
  const useLocalStorage = options?.secureStore === undefined && isWebStorageAvailable();
  if (useLocalStorage) {
    try {
      (globalThis as any).localStorage.removeItem(USER_GEMINI_KEY_STORAGE);
    } catch (err) {
      console.warn(
        `[GeminiDirect/clearUserGeminiApiKey] Warning - localStorage remove failed (${err instanceof Error ? err.message : 'unknown'})`,
      );
    }
    return;
  }
  const secureStore = options?.secureStore !== undefined ? options.secureStore : getSecureStore();
  if (secureStore) {
    await secureStore.deleteItemAsync(USER_GEMINI_KEY_STORAGE);
  }
}

async function readErrorBodyText(res: Response): Promise<string> {
  try {
    if (typeof (res as unknown as { text?: unknown }).text === 'function') {
      return await res.text();
    }
    if (typeof (res as unknown as { json?: unknown }).json === 'function') {
      return JSON.stringify(await res.json());
    }
  } catch {
    // Ignore unreadable error body
  }
  return '';
}

function isApiKeyInvalidBody(errBody: string): boolean {
  return /API_KEY_INVALID|API key not valid/i.test(errBody);
}

async function isApiKeyInvalidError(res: Response): Promise<boolean> {
  const errBody = await readErrorBodyText(res);
  return isApiKeyInvalidBody(errBody);
}

function detectUnsupportedGenerationFields(
  errBody: string,
  activeFields: { thinkingConfig: boolean; responseSchema: boolean },
): AdaptiveGenerationField[] {
  if (!errBody) return [];
  const unsupported: AdaptiveGenerationField[] = [];
  if (
    activeFields.thinkingConfig &&
    (/\b(thinkingConfig|thinking_config|thinkingLevel|thinking_level|thinkingBudget|thinking_budget)\b/i.test(
      errBody,
    ) ||
      /thinking(?:\s+(?:level|config|mode|budget))?(?:\s+(?:\\?['"`])?[\w-]+(?:\\?['"`])?)?\s*(?:is\s+)?not\s+supported/i.test(
        errBody,
      ))
  ) {
    unsupported.push('thinkingConfig');
  }
  if (
    activeFields.responseSchema &&
    (/\b(responseSchema|response_schema|responseJsonSchema|response_json_schema)\b/i.test(
      errBody,
    ) ||
      /structured\s+output(?:s)?\s+(?:is|are)\s+not\s+supported/i.test(errBody))
  ) {
    unsupported.push('responseSchema');
  }
  return unsupported;
}

/**
 * Test connectivity and authorization of a Gemini API key without consuming generation quota.
 */
export async function testUserGeminiApiKey(
  apiKey: string,
  options?: { timeoutMs?: number },
): Promise<GeminiConnectionTestResult> {
  const cleanKey = (apiKey || '').trim();
  if (!cleanKey) {
    console.log('[GeminiDirect/testUserGeminiApiKey] Result - Code:KEY_MISSING');
    return {
      ok: false,
      code: 'KEY_MISSING',
      message: '尚未填入 Gemini API Key，請先貼上您的 API Key 後再測試。',
    };
  }

  const timeoutMs = options?.timeoutMs ?? GEMINI_TEST_TIMEOUT_MS;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    console.log(`[GeminiDirect/testUserGeminiApiKey] Request - Endpoint:v1beta/models, TimeoutMs:${timeoutMs}`);
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: {
        'x-goog-api-key': cleanKey,
      },
      signal: controller?.signal,
    });

    if (res.ok) {
      console.log(`[GeminiDirect/testUserGeminiApiKey] Result - Status:${res.status}, Code:OK`);
      return {
        ok: true,
        status: res.status,
        code: 'OK',
        message: 'Gemini API Key 連線成功！可正常使用雲端 AI 與語音記帳。',
      };
    }

    if (res.status === 401 || res.status === 403) {
      console.warn(`[GeminiDirect/testUserGeminiApiKey] Result - Status:${res.status}, Code:AUTH_INVALID_KEY`);
      return {
        ok: false,
        status: res.status,
        code: 'AUTH_INVALID_KEY',
        message: 'API Key 無效或權限不足 (401/403)，請確認是否複製完整或已啟用 Gemini API。',
      };
    }

    if (res.status === 429) {
      console.warn('[GeminiDirect/testUserGeminiApiKey] Result - Status:429, Code:RATE_LIMIT_429');
      return {
        ok: false,
        status: 429,
        code: 'RATE_LIMIT_429',
        message: 'Gemini API 請求過於頻繁或額度已達上限 (429)，請稍後再試。',
      };
    }

    if (res.status === 400) {
      if (await isApiKeyInvalidError(res)) {
        console.warn('[GeminiDirect/testUserGeminiApiKey] Result - Status:400, Code:AUTH_INVALID_KEY');
        return {
          ok: false,
          status: 400,
          code: 'AUTH_INVALID_KEY',
          message: 'API Key 格式或內容無效 (400)，請檢查後重新貼上。',
        };
      }
      console.warn('[GeminiDirect/testUserGeminiApiKey] Result - Status:400, Code:BAD_REQUEST_400');
      return {
        ok: false,
        status: 400,
        code: 'BAD_REQUEST_400',
        message: 'Gemini API 拒絕此連線請求 (400 Bad Request)。',
      };
    }

    console.warn(`[GeminiDirect/testUserGeminiApiKey] Result - Status:${res.status}, Code:SERVER_503`);
    return {
      ok: false,
      status: res.status,
      code: 'SERVER_503',
      message: `Gemini 伺服器暫時無法回應 (HTTP ${res.status})，請稍後再試。`,
    };
  } catch (err) {
    if (isAbortError(err, controller)) {
      console.warn('[GeminiDirect/testUserGeminiApiKey] Result - Code:TIMEOUT');
      return {
        ok: false,
        code: 'TIMEOUT',
        message: '連線 Gemini 伺服器逾時（10 秒無回應），請檢查網路環境後重試。',
      };
    }
    const msg = err instanceof Error ? err.message : 'network error';
    console.warn(`[GeminiDirect/testUserGeminiApiKey] Result - Code:NETWORK_ERROR, Detail:${msg}`);
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      message: `無法連線至 Gemini 伺服器（網路異常：${msg}）。`,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type RawGeminiDraft = Partial<AIParsedDraft> & { splitGroupKey?: unknown };

function generateSplitGroupId(): string {
  return `split_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getActiveProjects(settings: CustomSettings): Array<{ id: string; name: string }> {
  if (!Array.isArray(settings.projects)) return [];
  return settings.projects
    .filter((p) => p && !p.archived && typeof p.id === 'string' && p.id.trim() && typeof p.name === 'string' && p.name.trim())
    .map((p) => ({ id: p.id.trim(), name: p.name.trim() }));
}

function resolveProjectId(candidate: unknown, settings: CustomSettings): string | undefined {
  if (typeof candidate !== 'string') return undefined;
  const trimmed = candidate.trim();
  if (!trimmed) return undefined;
  const active = getActiveProjects(settings);
  if (active.length === 0) return undefined;
  const byId = active.find((p) => p.id === trimmed);
  if (byId) return byId.id;
  const lower = trimmed.toLowerCase();
  const byName = active.find((p) => p.name.toLowerCase() === lower);
  return byName?.id;
}

const EXTENDED_SCHEMA_KEYWORD_RE = /(拆|平分|分帳|其中|一半)/;
const SINGLE_REIMB_INTENT_RE = /(代墊|幫[^\s，,。、]{0,6}墊|先墊|報銷)/;
const REIMB_RECOVERY_INTENT_RE = /(還我|還錢|歸還|收回|報銷入帳|報銷收回)/;
const HASHTAG_RE = /#([^\s#，,、。！!？?]+)/g;
const INVOICE_NO_RE = /\b([A-Z]{2})[- ]?(\d{8})\b/i;

function extractInvoiceNo(...texts: Array<string | undefined>): string | undefined {
  for (const raw of texts) {
    if (!raw) continue;
    const m = INVOICE_NO_RE.exec(raw);
    if (m) {
      return `${m[1].toUpperCase()}${m[2]}`;
    }
  }
  return undefined;
}

function extractHashtagsFromMessage(msg?: string): string[] {
  if (!msg || !msg.includes('#')) return [];
  const matches: string[] = [];
  msg.replace(HASHTAG_RE, (_full, tag: string) => {
    matches.push(tag);
    return ' ';
  });
  return normalizeTags(matches);
}

function matchActiveProjectFromMessage(
  msg: string | undefined,
  settings: CustomSettings,
): string | undefined {
  const clean = (msg || '').trim();
  if (!clean) return undefined;
  const active = getActiveProjects(settings).sort((a, b) => b.name.length - a.name.length);
  if (active.length === 0) return undefined;
  const lower = clean.toLowerCase();
  return active.find((p) => lower.includes(p.name.toLowerCase()))?.id;
}

export function needsExtendedAiSchema(userMessage: string, settings: CustomSettings): boolean {
  const msg = (userMessage || '').trim();
  if (!msg) return false;
  if (msg.includes('#')) return true;
  if (EXTENDED_SCHEMA_KEYWORD_RE.test(msg)) return true;
  const activeProjects = getActiveProjects(settings);
  if (activeProjects.length > 0) {
    const lower = msg.toLowerCase();
    if (activeProjects.some((p) => lower.includes(p.name.toLowerCase()))) {
      return true;
    }
  }
  return false;
}

function resolveLockedProjectId(
  forcedProjectId: string | null | undefined,
  settings: CustomSettings,
): string | undefined {
  if (typeof forcedProjectId !== 'string') return undefined;
  const trimmed = forcedProjectId.trim();
  if (!trimmed) return undefined;
  if (Array.isArray(settings.projects)) {
    const matched = settings.projects.find((p) => p && p.id === trimmed);
    if (matched?.archived) return undefined;
  }
  return trimmed;
}

function buildDirectSystemPrompt(
  currentDateStr: string,
  currentTimeStr: string,
  settings: CustomSettings,
  options?: { isImage?: boolean; isAudio?: boolean },
): string {
  const lines = [
    `記帳助手。現在:${currentDateStr} ${currentTimeStr}。預設幣別:${settings.baseCurrency || 'TWD'}。`,
    `分類白名單:${JSON.stringify(settings.categories)}`,
    `帳戶白名單:${JSON.stringify(settings.accounts)}`,
    `規則:`,
    `1.日期時間未指定時用 ${currentDateStr} / ${currentTimeStr}（YYYY-MM-DD / HH:mm）。`,
    `2.金額：收入為正數，支出為負數；category/account 必選白名單；凡提及代墊/報銷（無論餐飲交通）category 必選「可報銷/代墊費用」。`,
  ];
  let nextRule = 3;
  if (options?.isImage) {
    lines.push(
      `${nextRule}.圖片為發票或收據且含多項明細時，除非使用者要求合記一筆，否則請依各品項拆成多筆 transactions（各自對應合適 category，金額加總須等於合計，日期時間用發票時間），並在 note 保留商家名與發票號碼（如 GU41524367）。`,
    );
    nextRule += 1;
  }
  const replyRule = options?.isAudio
    ? `${nextRule}.reply 限一句≤20字繁中短句；語音輸入必以「🗣️ 聽到：「<≤15字摘要>」\\n」開頭再接短句。`
    : `${nextRule}.reply 限一句≤20字繁中短句。`;
  lines.push(
    replyRule,
    `${nextRule + 1}.輸出JSON:{"reply":"","transactions":[{"name":"","amount":-100,"currency":"TWD","category":"","account":"","date":"${currentDateStr}","time":"${currentTimeStr}","note":""}]}`,
  );
  return lines.join('\n');
}

function matchWhitelist(
  candidate: unknown,
  whitelist: readonly string[],
  fallback: string,
): string {
  const trimmed = typeof candidate === 'string' ? candidate.trim() : '';
  if (!trimmed || whitelist.length === 0) return fallback;
  const exact = whitelist.find((item) => item === trimmed);
  if (exact) return exact;
  const lower = trimmed.toLowerCase();
  const ciMatch = whitelist.find((item) => item.trim().toLowerCase() === lower);
  return ciMatch ?? fallback;
}

function sanitizeGeminiDraft(
  draft: RawGeminiDraft,
  settings: CustomSettings,
  currentDateStr: string,
  currentTimeStr: string,
  options?: {
    userMessage?: string;
    replyText?: string;
    totalDraftCount?: number;
    forcedProjectId?: string;
  },
): AIParsedDraft {
  const accounts = Array.isArray(settings.accounts) ? settings.accounts : [];
  const categories = Array.isArray(settings.categories) ? settings.categories : [];
  const parsedAmount = Number(draft.amount);
  const amount = Number.isFinite(parsedAmount) && parsedAmount !== 0 ? parsedAmount : -100;

  const accountFallback = accounts[0] || '現金';
  const categoryFallback =
    amount > 0
      ? categories.includes('收入')
        ? '收入'
        : categories.includes('投資')
          ? '投資'
          : categories[0] || '收入'
      : categories.includes('其他')
        ? '其他'
        : categories.includes('醫療/雜項')
          ? '醫療/雜項'
          : categories[0] || '食';

  const rawCategory = typeof draft.category === 'string' ? draft.category.trim() : '';
  let category = matchWhitelist(draft.category, categories, categoryFallback);
  const tags = normalizeTags([
    ...normalizeTags(draft.tags),
    ...extractHashtagsFromMessage(options?.userMessage),
  ]);
  const projectId =
    typeof options?.forcedProjectId === 'string' && options.forcedProjectId.trim()
      ? options.forcedProjectId.trim()
      : undefined;
  const rawReimb = typeof draft.reimbursementStatus === 'string' ? draft.reimbursementStatus.trim() : '';
  let reimbursementStatus: 'pending' | 'settled' | undefined =
    rawReimb === 'pending' || rawReimb === 'settled'
      ? rawReimb
      : (category === '可報銷/代墊費用' || category === '代墊款' || category === '可報銷代墊') &&
          amount < 0
        ? 'pending'
        : undefined;

  const hasUnifiedReimbCat = categories.includes('可報銷/代墊費用');
  const hasLegacyReimbCat = categories.includes('代墊款');
  const draftSignalText = [draft.name, draft.note, rawCategory]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ');
  const reimbSignalText =
    (options?.totalDraftCount ?? 1) === 1
      ? [options?.userMessage, options?.replyText, draftSignalText]
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .join(' ')
      : draftSignalText;
  const hasReimbIntent =
    reimbursementStatus === 'pending' ||
    reimbursementStatus === 'settled' ||
    SINGLE_REIMB_INTENT_RE.test(reimbSignalText);

  if (hasReimbIntent) {
    if (hasUnifiedReimbCat) {
      category = '可報銷/代墊費用';
    } else if (hasLegacyReimbCat && category !== '代墊回收') {
      category = '代墊款';
    } else {
      category = '可報銷/代墊費用';
    }
    if (
      reimbursementStatus === undefined &&
      amount < 0 &&
      !REIMB_RECOVERY_INTENT_RE.test(reimbSignalText)
    ) {
      reimbursementStatus = 'pending';
    }
    console.log(
      `[GeminiDirect/sanitizeGeminiDraft] ReimbCheck - RawCat:${rawCategory || 'none'}, FinalCat:${category}, Reimb:${reimbursementStatus ?? 'none'}, HasUnified:${hasUnifiedReimbCat}`,
    );
  }

  return {
    name: typeof draft.name === 'string' && draft.name.trim() ? draft.name.trim() : 'AI 記帳項目',
    amount,
    currency: normalizeCurrencyCode(draft.currency, settings.baseCurrency || 'TWD'),
    category,
    account: matchWhitelist(draft.account, accounts, accountFallback),
    date: normalizeDateStr(draft.date, currentDateStr),
    time: normalizeTimeStr(draft.time, currentTimeStr),
    note: typeof draft.note === 'string' ? draft.note.trim() : '',
    ...(tags.length > 0 ? { tags } : {}),
    ...(projectId ? { projectId } : {}),
    ...(reimbursementStatus ? { reimbursementStatus } : {}),
  };
}

type AttemptOutcome =
  | { kind: 'success'; response: AIBookkeeperResponse }
  | {
      kind: 'failure';
      code: GeminiFailureCode;
      detail: string;
      retrySameModel: boolean;
      stopCascade: boolean;
      unsupportedFields?: AdaptiveGenerationField[];
    };

async function executeSingleGeminiAttempt(params: {
  endpoint: string;
  payload: string;
  cleanKey: string;
  model: string;
  attempt: number;
  canRetryTransient: boolean;
  activeFields: { thinkingConfig: boolean; responseSchema: boolean };
  schemaMode: 'lite';
  forcedProjectId?: string;
  isImage: boolean;
  userMessage: string;
  startedAt: number;
  timeoutMs: number;
  mediaLabel: string;
  settings: CustomSettings;
  currentDateStr: string;
  currentTimeStr: string;
}): Promise<AttemptOutcome> {
  const {
    endpoint,
    payload,
    cleanKey,
    model,
    attempt,
    canRetryTransient,
    activeFields,
    schemaMode,
    forcedProjectId,
    isImage,
    userMessage,
    startedAt,
    timeoutMs,
    mediaLabel,
    settings,
    currentDateStr,
    currentTimeStr,
  } = params;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let stage: 'fetch' | 'parse' = 'fetch';

  try {
    console.log(
      `[GeminiDirect/callGeminiDirectWithKey] Request - Model:${model}, Attempt:${attempt + 1}, TimeoutMs:${timeoutMs}, Media:${mediaLabel}, Thinking:${activeFields.thinkingConfig}, Schema:${activeFields.responseSchema}`,
    );
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': cleanKey,
      },
      body: payload,
      signal: controller?.signal,
    });

    if (!res.ok) {
      const detail = `HTTP ${res.status} on ${model}`;
      if (res.status === 401 || res.status === 403) {
        return {
          kind: 'failure',
          code: 'AUTH_INVALID_KEY',
          detail,
          retrySameModel: false,
          stopCascade: true,
        };
      }
      if (res.status === 400) {
        const errBody = await readErrorBodyText(res);
        if (isApiKeyInvalidBody(errBody)) {
          return {
            kind: 'failure',
            code: 'AUTH_INVALID_KEY',
            detail: `HTTP 400 (API_KEY_INVALID) on ${model}`,
            retrySameModel: false,
            stopCascade: true,
          };
        }
        const unsupportedFields = detectUnsupportedGenerationFields(errBody, activeFields);
        if (unsupportedFields.length > 0) {
          return {
            kind: 'failure',
            code: 'BAD_REQUEST_400',
            detail: `HTTP 400 (unsupported: ${unsupportedFields.join(',')}) on ${model}`,
            retrySameModel: false,
            stopCascade: false,
            unsupportedFields,
          };
        }
        return {
          kind: 'failure',
          code: 'BAD_REQUEST_400',
          detail,
          retrySameModel: false,
          stopCascade: false,
        };
      }
      if (RETRYABLE_STATUS_CODES.has(res.status)) {
        return {
          kind: 'failure',
          code: res.status === 429 ? 'RATE_LIMIT_429' : 'SERVER_503',
          detail,
          retrySameModel: res.status === 429 ? false : canRetryTransient,
          stopCascade: false,
        };
      }
      return {
        kind: 'failure',
        code: 'SERVER_503',
        detail,
        retrySameModel: false,
        stopCascade: false,
      };
    }

    stage = 'parse';
    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    };
    const responseParts = data?.candidates?.[0]?.content?.parts ?? [];
    const answerPart =
      responseParts.find((part) => !part?.thought && typeof part?.text === 'string' && part.text.trim()) ??
      responseParts.find((part) => typeof part?.text === 'string' && part.text.trim());
    const rawText = answerPart?.text ?? '';
    const cleanedJson = rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    if (!cleanedJson) {
      return {
        kind: 'failure',
        code: 'PARSE_ERROR',
        detail: `Empty response text on ${model}`,
        retrySameModel: false,
        stopCascade: false,
      };
    }

    const parsed = JSON.parse(cleanedJson) as {
      reply?: string;
      transactions?: Array<Partial<AIParsedDraft>>;
    };
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      (typeof parsed.reply !== 'string' && !Array.isArray(parsed.transactions))
    ) {
      return {
        kind: 'failure',
        code: 'PARSE_ERROR',
        detail: `Unexpected JSON schema on ${model}`,
        retrySameModel: false,
        stopCascade: false,
      };
    }

    const rawDrafts = (Array.isArray(parsed.transactions) ? parsed.transactions : []).filter(
      (d): d is RawGeminiDraft => Boolean(d && typeof d === 'object'),
    );
    const keyCounts = new Map<string, number>();
    const rawKeys = rawDrafts.map((d) => {
      const k =
        typeof d.splitGroupKey === 'string' && d.splitGroupKey.trim()
          ? d.splitGroupKey.trim()
          : typeof d.splitGroupId === 'string' && d.splitGroupId.trim()
            ? d.splitGroupId.trim()
            : '';
      if (k) keyCounts.set(k, (keyCounts.get(k) ?? 0) + 1);
      return k;
    });
    const keyToGroupId = new Map<string, string>();
    let drafts = rawDrafts.map((d, i) => {
      const base = sanitizeGeminiDraft(d, settings, currentDateStr, currentTimeStr, {
        userMessage,
        replyText: parsed.reply,
        totalDraftCount: rawDrafts.length,
        forcedProjectId,
      });
      const rawKey = rawKeys[i];
      if (rawKey && (keyCounts.get(rawKey) ?? 0) >= 2) {
        let groupId = keyToGroupId.get(rawKey);
        if (!groupId) {
          groupId = generateSplitGroupId();
          keyToGroupId.set(rawKey, groupId);
        }
        return { ...base, splitGroupId: groupId };
      }
      return base;
    });

    if (
      drafts.length >= 2 &&
      !drafts.some((d) => Boolean(d.splitGroupId)) &&
      (isImage || EXTENDED_SCHEMA_KEYWORD_RE.test(userMessage || ''))
    ) {
      const autoGroupId = generateSplitGroupId();
      drafts = drafts.map((d) => ({ ...d, splitGroupId: autoGroupId }));
    }

    const detectedInvoiceNo = extractInvoiceNo(
      parsed.reply,
      ...drafts.map((d) => d.note),
      ...drafts.map((d) => d.name),
      userMessage,
    );
    if (detectedInvoiceNo) {
      drafts = drafts.map((d) => (d.invoiceNo ? d : { ...d, invoiceNo: detectedInvoiceNo }));
    }
    const elapsedMs = Math.max(1, Date.now() - startedAt);
    console.log(
      `[GeminiDirect/callGeminiDirectWithKey] Success - Model:${model}, SchemaMode:${schemaMode}, ElapsedMs:${elapsedMs}, RawDrafts:${rawDrafts.length}, Drafts:${drafts.length}`,
    );
    return {
      kind: 'success',
      response: {
        reply: parsed.reply || `已使用您的 Gemini Key (${model}) 解析 ${drafts.length} 筆交易。`,
        parsedTransactions: drafts,
        modelUsed: model,
        elapsedMs,
      },
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'unknown';
    if (isAbortError(err, controller)) {
      return {
        kind: 'failure',
        code: 'TIMEOUT',
        detail: `Timeout (${timeoutMs}ms) on ${model}`,
        retrySameModel: false,
        stopCascade: false,
      };
    }
    if (stage === 'parse' || err instanceof SyntaxError) {
      return {
        kind: 'failure',
        code: 'PARSE_ERROR',
        detail: `JSON parse error on ${model}: ${errMsg}`,
        retrySameModel: false,
        stopCascade: false,
      };
    }
    return {
      kind: 'failure',
      code: 'NETWORK_ERROR',
      detail: `Network error on ${model}: ${errMsg}`,
      retrySameModel: false,
      stopCascade: false,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Call Google Gemini REST API directly using the user's own API key (BYOK),
 * iterating over the frozen `modelsCascade` order with fallback to local rule parser.
 */
export async function callGeminiDirectWithKey(
  apiKey: string,
  userMessage: string,
  mediaBase64: string | null | undefined,
  mimeType: string | null | undefined,
  settings: CustomSettings,
  currentDateStr: string,
  currentTimeStr: string,
  modelsCascade: readonly string[],
  options?: GeminiDirectCallOptions,
): Promise<AIBookkeeperResponse> {
  const startedAt = Date.now();
  const lockedProjectId = resolveLockedProjectId(options?.forcedProjectId, settings);
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    const fb = fallbackParseTransaction(userMessage, settings, currentDateStr, currentTimeStr, {
      code: 'KEY_MISSING',
      forcedProjectId: lockedProjectId,
    });
    return { ...fb, elapsedMs: Math.max(1, Date.now() - startedAt) };
  }

  hydrateModelCapabilitiesCache();

  const rawMedia = typeof mediaBase64 === 'string' ? mediaBase64.trim() : '';
  const dataUrlMatch = /^data:([^;]+);base64,/i.exec(rawMedia);
  const cleanMediaBase64 = dataUrlMatch ? rawMedia.slice(dataUrlMatch[0].length).trim() : rawMedia;
  const resolvedMimeType = mimeType || dataUrlMatch?.[1] || 'image/jpeg';
  const isAudio = Boolean(resolvedMimeType.startsWith('audio/'));
  const isImage = Boolean(cleanMediaBase64 && !isAudio);
  const timeoutMs = cleanMediaBase64
    ? (options?.mediaTimeoutMs ?? GEMINI_MEDIA_TIMEOUT_MS)
    : (options?.textTimeoutMs ?? GEMINI_TEXT_TIMEOUT_MS);

  // Project assignment is strictly channel-locked (never ask Gemini to guess projects)
  const schemaMode: 'lite' = 'lite';
  const selectedResponseSchema = BOOKKEEPER_LITE_RESPONSE_SCHEMA;

  const parts: Array<Record<string, unknown>> = [];
  if (cleanMediaBase64) {
    parts.push({
      inlineData: {
        mimeType: resolvedMimeType,
        data: cleanMediaBase64,
      },
    });
  }
  const fallbackPrompt = isAudio
    ? '請聆聽這段語音並辨識消費或收入明細來記帳'
    : '請辨識這張發票或收據明細；若有多項商品請逐項拆帳並分類記帳';
  parts.push({ text: userMessage || fallbackPrompt });

  const systemInstruction = {
    parts: [
      {
        text: buildDirectSystemPrompt(currentDateStr, currentTimeStr, settings, {
          isImage,
          isAudio,
        }),
      },
    ],
  };
  const contents = [{ role: 'user', parts }];
  const payloadCache = new Map<string, string>();

  const getSerializedPayload = (includeThinking: boolean, includeSchema: boolean): string => {
    const cacheKey = `${includeThinking ? 1 : 0}:${includeSchema ? 1 : 0}`;
    const cached = payloadCache.get(cacheKey);
    if (cached !== undefined) return cached;

    const generationConfig: Record<string, unknown> = {
      responseMimeType: 'application/json',
      temperature: 0.1,
      maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
    };
    if (includeSchema) {
      generationConfig.responseSchema = selectedResponseSchema;
    }
    if (includeThinking) {
      generationConfig.thinkingConfig = {
        thinkingLevel: GEMINI_THINKING_LEVEL,
      };
    }

    const serialized = JSON.stringify({
      systemInstruction,
      contents,
      generationConfig,
    });
    payloadCache.set(cacheKey, serialized);
    return serialized;
  };

  let lastFailureCode: GeminiFailureCode = 'SERVER_503';
  let lastFailureDetail = '';
  let stopCascade = false;
  let totalAttempts = 0;

  const orderedModels = orderModelsByCooldown(modelsCascade);
  for (const model of orderedModels) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent`;

    let transientRetries = 0;
    let downgradeRetries = 0;
    let callIndex = 0;

    while (true) {
      const disabled = unsupportedModelFields.get(model);
      const includeThinking = !disabled?.has('thinkingConfig');
      const includeSchema = !disabled?.has('responseSchema');
      const payload = getSerializedPayload(includeThinking, includeSchema);

      totalAttempts += 1;
      const outcome = await executeSingleGeminiAttempt({
        endpoint,
        payload,
        cleanKey,
        model,
        attempt: callIndex,
        canRetryTransient: transientRetries === 0,
        activeFields: {
          thinkingConfig: includeThinking,
          responseSchema: includeSchema,
        },
        schemaMode,
        forcedProjectId: lockedProjectId,
        isImage,
        userMessage,
        startedAt,
        timeoutMs,
        mediaLabel: cleanMediaBase64 ? resolvedMimeType : 'none',
        settings,
        currentDateStr,
        currentTimeStr,
      });
      callIndex += 1;

      if (outcome.kind === 'success') {
        clearModelCooldown(model);
        return { ...outcome.response, attemptCount: totalAttempts };
      }

      if (outcome.unsupportedFields && outcome.unsupportedFields.length > 0 && downgradeRetries < 2) {
        let modelSet = unsupportedModelFields.get(model);
        if (!modelSet) {
          modelSet = new Set<AdaptiveGenerationField>();
          unsupportedModelFields.set(model, modelSet);
        }
        const newlyDisabled: AdaptiveGenerationField[] = [];
        for (const field of outcome.unsupportedFields) {
          if (!modelSet.has(field)) {
            modelSet.add(field);
            newlyDisabled.push(field);
          }
        }
        if (newlyDisabled.length > 0) {
          persistModelCapabilitiesCache();
          downgradeRetries += 1;
          console.warn(
            `[GeminiDirect/callGeminiDirectWithKey] AdaptiveDowngrade - Model:${model}, Disabled:${newlyDisabled.join(',')}, Retrying immediately`,
          );
          continue;
        }
      }

      lastFailureCode = outcome.code;
      lastFailureDetail = outcome.detail;
      console.warn(
        `[GeminiDirect/callGeminiDirectWithKey] Failed - Model:${model}, Attempt:${callIndex}, Code:${outcome.code}, Detail:${outcome.detail}`,
      );

      if (outcome.stopCascade) {
        stopCascade = true;
        break;
      }

      if (outcome.retrySameModel && transientRetries === 0) {
        transientRetries += 1;
        const backoffMs =
          options?.retryDelayMs !== undefined
            ? options.retryDelayMs
            : Math.round(600 + Math.random() * 400);
        console.log(
          `[GeminiDirect/callGeminiDirectWithKey] RetryBackoff - Model:${model}, DelayMs:${backoffMs}`,
        );
        await sleep(backoffMs);
        continue;
      }

      if (
        outcome.code === 'TIMEOUT' ||
        outcome.code === 'RATE_LIMIT_429' ||
        outcome.code === 'SERVER_503'
      ) {
        markModelCooldown(model);
      }

      break;
    }

    if (stopCascade) break;
  }

  const elapsedMs = Math.max(1, Date.now() - startedAt);
  console.warn(
    `[GeminiDirect/callGeminiDirectWithKey] Exhausted - Code:${lastFailureCode}, Detail:${lastFailureDetail}, ElapsedMs:${elapsedMs}, Attempts:${totalAttempts}, Falling back to local parser`,
  );
  const fallback = fallbackParseTransaction(userMessage, settings, currentDateStr, currentTimeStr, {
    code: lastFailureCode,
    detail: lastFailureDetail,
    forcedProjectId: lockedProjectId,
  });
  return { ...fallback, elapsedMs, attemptCount: totalAttempts };
}
