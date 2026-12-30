import type {
  AiAutoCommitConfig,
  AIParsedDraft,
  CurrencyCode,
  ExchangeRates,
} from '../types/ledger';
import { convertCurrency } from './currency';

export const DEFAULT_AI_AUTO_COMMIT: AiAutoCommitConfig = {
  enabled: false,
  maxAmountBase: 1000,
};

export const AUTO_COMMIT_CAP_PRESETS: readonly number[] = [300, 500, 1000, 2000] as const;

export const AUTO_COMMIT_UNDO_DURATION_MS = 5000;

const MIN_MAX_AMOUNT_BASE = 1;
const MAX_MAX_AMOUNT_BASE = 1_000_000;

export function sanitizeAiAutoCommit(raw: unknown): AiAutoCommitConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_AI_AUTO_COMMIT };
  }
  const obj = raw as Record<string, unknown>;
  const enabled = obj.enabled === true;

  const rawMax = obj.maxAmountBase;
  let maxAmountBase = DEFAULT_AI_AUTO_COMMIT.maxAmountBase;

  if (
    typeof rawMax !== 'boolean' &&
    rawMax !== null &&
    rawMax !== undefined &&
    rawMax !== ''
  ) {
    const parsed = Number(rawMax);
    if (Number.isFinite(parsed) && parsed > 0) {
      maxAmountBase = Math.max(
        MIN_MAX_AMOUNT_BASE,
        Math.min(MAX_MAX_AMOUNT_BASE, Math.round(parsed)),
      );
    }
  }

  return {
    enabled,
    maxAmountBase,
  };
}

export function evaluateAutoCommitEligibility(params: {
  config?: AiAutoCommitConfig;
  drafts: AIParsedDraft[];
  isFallback?: boolean;
  baseCurrency: CurrencyCode;
  exchangeRates: ExchangeRates;
}): boolean {
  const { config, drafts, isFallback, baseCurrency, exchangeRates } = params;

  if (config?.enabled !== true) {
    console.log('[aiAutoCommit/evaluate] Skip - Feature disabled');
    return false;
  }

  if (!Array.isArray(drafts) || drafts.length !== 1) {
    console.log(
      `[aiAutoCommit/evaluate] Skip - Draft count must be 1 (got ${Array.isArray(drafts) ? drafts.length : 'invalid'})`,
    );
    return false;
  }

  if (isFallback) {
    console.log('[aiAutoCommit/evaluate] Skip - Fallback parse result');
    return false;
  }

  const maxAmountBase = Number(config.maxAmountBase);
  if (!Number.isFinite(maxAmountBase) || maxAmountBase <= 0) {
    console.log(`[aiAutoCommit/evaluate] Skip - Invalid cap (${String(config.maxAmountBase)})`);
    return false;
  }

  const draft = drafts[0];
  if (!draft || typeof draft !== 'object') {
    return false;
  }

  const hasName = typeof draft.name === 'string' && draft.name.trim().length > 0;
  const hasCategory = typeof draft.category === 'string' && draft.category.trim().length > 0;
  const hasAccount = typeof draft.account === 'string' && draft.account.trim().length > 0;
  const amountNum = Number(draft.amount);
  const hasValidAmount = Number.isFinite(amountNum) && amountNum !== 0;

  if (!hasName || !hasCategory || !hasAccount || !hasValidAmount) {
    console.log(
      `[aiAutoCommit/evaluate] Skip - Incomplete draft (name:${hasName}, cat:${hasCategory}, acc:${hasAccount}, amt:${hasValidAmount})`,
    );
    return false;
  }

  const draftCurrency =
    typeof draft.currency === 'string' && draft.currency.trim()
      ? draft.currency.trim()
      : baseCurrency;
  const baseAmount = convertCurrency(amountNum, draftCurrency, baseCurrency, exchangeRates);

  if (!Number.isFinite(baseAmount)) {
    console.log('[aiAutoCommit/evaluate] Skip - Non-finite converted amount');
    return false;
  }

  const absBase = Math.abs(baseAmount);
  const eligible = absBase <= maxAmountBase;
  console.log(
    `[aiAutoCommit/evaluate] Result - eligible=${eligible}, absBase=${absBase.toFixed(2)} ${baseCurrency}, cap=${maxAmountBase}`,
  );
  return eligible;
}
