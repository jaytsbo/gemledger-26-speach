import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ApiService } from '../src/services/apiService';
import { Database, MOCK_STORAGE_KEYS } from '../src/services/database';
import type { AIParsedDraft } from '../src/types/ledger';
import {
  DEFAULT_AI_AUTO_COMMIT,
  evaluateAutoCommitEligibility,
  sanitizeAiAutoCommit,
} from '../src/utils/aiAutoCommit';
import { DEFAULT_EXCHANGE_RATES } from '../src/utils/currency';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return mockStorage;
}

function makeDraft(overrides: Partial<AIParsedDraft> = {}): AIParsedDraft {
  return {
    name: '日式拉麵',
    amount: -280,
    currency: 'TWD',
    category: '食',
    account: '現金',
    date: '2026-12-30',
    time: '12:30',
    note: '',
    ...overrides,
  };
}

describe('sanitizeAiAutoCommit', () => {
  it('returns default config for null, undefined, primitives, and arrays', () => {
    assert.deepEqual(sanitizeAiAutoCommit(null), DEFAULT_AI_AUTO_COMMIT);
    assert.deepEqual(sanitizeAiAutoCommit(undefined), DEFAULT_AI_AUTO_COMMIT);
    assert.deepEqual(sanitizeAiAutoCommit('invalid'), DEFAULT_AI_AUTO_COMMIT);
    assert.deepEqual(sanitizeAiAutoCommit(123), DEFAULT_AI_AUTO_COMMIT);
    assert.deepEqual(sanitizeAiAutoCommit([]), DEFAULT_AI_AUTO_COMMIT);
  });

  it('clamps invalid, negative, NaN, zero, and float maxAmountBase safely', () => {
    assert.deepEqual(
      sanitizeAiAutoCommit({ enabled: true, maxAmountBase: -500 }),
      { enabled: true, maxAmountBase: 1000 },
    );
    assert.deepEqual(
      sanitizeAiAutoCommit({ enabled: true, maxAmountBase: 0 }),
      { enabled: true, maxAmountBase: 1000 },
    );
    assert.deepEqual(
      sanitizeAiAutoCommit({ enabled: true, maxAmountBase: Number.NaN }),
      { enabled: true, maxAmountBase: 1000 },
    );
    assert.deepEqual(
      sanitizeAiAutoCommit({ enabled: true, maxAmountBase: Number.POSITIVE_INFINITY }),
      { enabled: true, maxAmountBase: 1000 },
    );
    assert.deepEqual(
      sanitizeAiAutoCommit({ enabled: true, maxAmountBase: 'bad' }),
      { enabled: true, maxAmountBase: 1000 },
    );
    assert.deepEqual(
      sanitizeAiAutoCommit({ enabled: true, maxAmountBase: 499.6 }),
      { enabled: true, maxAmountBase: 500 },
    );
    assert.deepEqual(
      sanitizeAiAutoCommit({ enabled: true, maxAmountBase: 0.2 }),
      { enabled: true, maxAmountBase: 1 },
    );
    assert.deepEqual(
      sanitizeAiAutoCommit({ enabled: 'yes', maxAmountBase: 500 }),
      { enabled: false, maxAmountBase: 500 },
    );
    assert.deepEqual(
      sanitizeAiAutoCommit({ enabled: true, maxAmountBase: 9_999_999 }),
      { enabled: true, maxAmountBase: 1_000_000 },
    );
  });
});

describe('evaluateAutoCommitEligibility', () => {
  const enabledConfig = { enabled: true, maxAmountBase: 1000 };

  it('returns false when disabled or config is omitted', () => {
    assert.equal(
      evaluateAutoCommitEligibility({
        drafts: [makeDraft()],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
    assert.equal(
      evaluateAutoCommitEligibility({
        config: { ...DEFAULT_AI_AUTO_COMMIT },
        drafts: [makeDraft()],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
  });

  it('returns false when drafts length is not 1', () => {
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft(), makeDraft({ name: '咖啡', amount: -80 })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
  });

  it('returns false for fallback parse results', () => {
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft()],
        isFallback: true,
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
  });

  it('returns false when name, category, account is blank or amount is zero/NaN', () => {
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft({ name: '   ' })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft({ category: '' })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft({ account: '  ' })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft({ amount: 0 })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft({ amount: Number.NaN })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
  });

  it('returns false when amount exceeds cap and true at or under cap', () => {
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft({ amount: -1001 })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft({ amount: -1000 })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      true,
    );
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft({ amount: 500, category: '收入' })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      true,
    );
  });

  it('converts multi-currency JPY drafts against baseCurrency cap', () => {
    // DEFAULT_EXCHANGE_RATES: TWD=1, JPY=4.65 => 4500 JPY ≈ 967.74 TWD (<= 1000)
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft({ amount: -4500, currency: 'JPY' })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      true,
    );

    // 5000 JPY ≈ 1075.27 TWD (> 1000)
    assert.equal(
      evaluateAutoCommitEligibility({
        config: enabledConfig,
        drafts: [makeDraft({ amount: -5000, currency: 'JPY' })],
        baseCurrency: 'TWD',
        exchangeRates: DEFAULT_EXCHANGE_RATES,
      }),
      false,
    );
  });
});

describe('Database aiAutoCommit persistence', () => {
  let storage: ReturnType<typeof installMockLocalStorage>;

  beforeEach(() => {
    storage = installMockLocalStorage();
    storage.clear();
    ApiService.clearCache();
  });

  afterEach(() => {
    storage.clear();
    ApiService.clearCache();
  });

  it('defaults legacy settings safely and round-trips sanitized aiAutoCommit without mutating transactions', async () => {
    const seedBefore = await Database.getTransactions();

    storage.setItem(
      MOCK_STORAGE_KEYS.CUSTOM_SETTINGS,
      JSON.stringify({
        accounts: ['現金'],
        categories: ['食'],
        currencies: ['TWD'],
        baseCurrency: 'TWD',
      }),
    );

    const legacy = await Database.getSettings();
    assert.deepEqual(legacy.aiAutoCommit, DEFAULT_AI_AUTO_COMMIT);

    await Database.saveSettings({
      aiAutoCommit: { enabled: true, maxAmountBase: 499.7 },
    });
    const saved = await Database.getSettings();
    assert.deepEqual(saved.aiAutoCommit, { enabled: true, maxAmountBase: 500 });

    const seedAfter = await Database.getTransactions();
    assert.deepEqual(seedAfter, seedBefore);
  });
});
