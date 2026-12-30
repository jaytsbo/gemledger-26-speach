import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ApiService } from '../src/services/apiService';
import { DEFAULT_SETTINGS, MOCK_STORAGE_KEYS } from '../src/services/database';
import { DEFAULT_FILTERS, useLedgerStore } from '../src/store/useLedgerStore';
import { BudgetConfig, CustomSettings, Transaction } from '../src/types/ledger';
import {
  computeMonthlyBudgetSummary,
  computeMonthTimePace,
  computePreviousMonthCategorySpent,
  createEmptyBudgetConfig,
  DEFAULT_BUDGET_WARNING_THRESHOLD,
  evaluateBudgetAlertsAfterTx,
  getDaysInMonth,
  getEffectiveCategoryBudget,
  getEffectiveTotalCap,
  isBudgetEligibleCategory,
  migrateBudgetOnDelete,
  migrateBudgetOnMerge,
  migrateBudgetOnRename,
  pruneBudgetForCategories,
  sanitizeBudgetConfig,
} from '../src/utils/budget';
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

function resetStoreState() {
  useLedgerStore.setState({
    transactions: [],
    filteredTransactions: [],
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    exchangeRates: {
      ...DEFAULT_EXCHANGE_RATES,
      rates: { ...DEFAULT_EXCHANGE_RATES.rates },
    },
    baseCurrency: 'TWD',
    filters: { ...DEFAULT_FILTERS },
    isLoading: false,
    isSyncingFX: false,
    initialized: false,
    aiChatMessages: [],
    budgetToast: null,
  });
}

function makeTx(overrides: Partial<Transaction> & { id: number | string }): Transaction {
  return {
    date: '2026-05-10',
    time: '12:00',
    account: '現金',
    name: '消費',
    category: '食',
    currency: 'TWD',
    amount: -100,
    note: '',
    ...overrides,
  };
}

describe('Budget Utils: Sanitization, Defaults & Monthly Overrides', () => {
  it('sanitizes invalid thresholds, non-positive limits, bad YYYY-MM keys, and excluded categories', () => {
    const sanitized = sanitizeBudgetConfig(
      {
        currency: 'usd',
        warningThresholdPercent: 120,
        totalCapDefault: -500,
        totalCapOverrides: {
          '2026-05': 25000,
          '2026-13': 10000,
          bad: 5000,
          '2026-06': 0,
        },
        categoryDefaults: {
          食: 6000,
          衣: Number.NaN,
          住: -100,
          收入: 99999,
          內部轉帳: 5000,
        },
        monthlyOverrides: {
          '2026-05': {
            食: 8500,
            代墊款: 3000,
            行: 0,
          },
          '2026-99': { 食: 1000 },
          '2026-07': { 初始資產: 1000 },
        },
      },
      'TWD',
    );

    assert.ok(sanitized);
    assert.equal(sanitized.currency, 'USD');
    assert.equal(sanitized.warningThresholdPercent, 99);
    assert.equal(sanitized.totalCapDefault, null);
    assert.deepEqual(sanitized.totalCapOverrides, { '2026-05': 25000 });
    assert.deepEqual(sanitized.categoryDefaults, { 食: 6000 });
    assert.deepEqual(sanitized.monthlyOverrides, { '2026-05': { 食: 8500 } });

    const lowThreshold = sanitizeBudgetConfig({ warningThresholdPercent: 10 }, 'TWD');
    assert.equal(lowThreshold?.warningThresholdPercent, 50);

    const boolThreshold = sanitizeBudgetConfig({ warningThresholdPercent: false }, 'TWD');
    assert.equal(boolThreshold?.warningThresholdPercent, DEFAULT_BUDGET_WARNING_THRESHOLD);

    assert.equal(sanitizeBudgetConfig(null, 'TWD'), undefined);
    assert.equal(isBudgetEligibleCategory('食'), true);
    assert.equal(isBudgetEligibleCategory('收入'), false);
    assert.equal(isBudgetEligibleCategory('內部轉帳'), false);
    assert.equal(isBudgetEligibleCategory('代墊款'), false);
    assert.equal(isBudgetEligibleCategory('代墊回收'), false);
    assert.equal(isBudgetEligibleCategory('初始資產'), false);
  });

  it('resolves effective category budgets & totalCap with monthly overrides isolated by month', () => {
    const config: BudgetConfig = {
      currency: 'TWD',
      warningThresholdPercent: 80,
      totalCapDefault: 20000,
      totalCapOverrides: { '2026-05': 28000 },
      categoryDefaults: { 食: 6000, 行: 2000 },
      monthlyOverrides: { '2026-05': { 食: 9000 } },
    };

    assert.deepEqual(getEffectiveCategoryBudget(config, '2026-05', '食'), {
      limit: 9000,
      isOverride: true,
      defaultLimit: 6000,
    });
    assert.deepEqual(getEffectiveCategoryBudget(config, '2026-06', '食'), {
      limit: 6000,
      isOverride: false,
      defaultLimit: 6000,
    });
    assert.deepEqual(getEffectiveCategoryBudget(config, '2026-05', '行'), {
      limit: 2000,
      isOverride: false,
      defaultLimit: 2000,
    });
    assert.deepEqual(getEffectiveTotalCap(config, '2026-05'), {
      limit: 28000,
      isOverride: true,
      defaultLimit: 20000,
    });
    assert.deepEqual(getEffectiveTotalCap(config, '2026-06'), {
      limit: 20000,
      isOverride: false,
      defaultLimit: 20000,
    });
  });
});

describe('Budget Utils: TotalCap vs Auto-Sum, Multi-Currency & Time Pace', () => {
  it('computes auto-sum totalCap when custom totalCap is absent, and overrides when set', () => {
    const txs: Transaction[] = [
      makeTx({ id: 1, date: '2026-05-03', category: '食', amount: -5400 }),
      makeTx({ id: 2, date: '2026-05-04', category: '行', amount: -1000 }),
      makeTx({ id: 3, date: '2026-05-05', category: '衣', amount: -800 }), // unbudgeted
      makeTx({ id: 4, date: '2026-05-06', category: '收入', amount: 50000 }), // excluded income
      makeTx({ id: 5, date: '2026-05-07', category: '代墊款', amount: -3000 }), // excluded
      makeTx({ id: 6, date: '2026-04-28', category: '食', amount: -4200 }), // prev month
    ];

    const autoSumConfig: BudgetConfig = {
      currency: 'TWD',
      warningThresholdPercent: 80,
      totalCapDefault: null,
      categoryDefaults: { 食: 6000, 行: 2000 },
    };

    const summaryAuto = computeMonthlyBudgetSummary({
      transactions: txs,
      categories: ['食', '行', '衣', '住', '收入'],
      budgetConfig: autoSumConfig,
      yearMonth: '2026-05',
      baseCurrency: 'TWD',
      exchangeRates: DEFAULT_EXCHANGE_RATES,
      todayStr: '2026-05-16',
    });

    assert.equal(summaryAuto.hasAnyBudget, true);
    assert.equal(summaryAuto.hasCustomTotalCap, false);
    assert.equal(summaryAuto.isTotalCapOverride, false);
    assert.equal(summaryAuto.allocatedTotal, 8000);
    assert.equal(summaryAuto.totalCap, 8000);
    assert.equal(summaryAuto.totalSpent, 7200);
    assert.equal(summaryAuto.unbudgetedSpent, 800);
    assert.equal(summaryAuto.totalRemaining, 800);
    assert.equal(summaryAuto.totalPct, 90);
    assert.equal(summaryAuto.totalStatus, 'warning');
    assert.equal(summaryAuto.budgetedCategories[0].category, '食');
    assert.equal(summaryAuto.budgetedCategories[0].percentage, 90);
    assert.equal(summaryAuto.budgetedCategories[0].status, 'warning');
    assert.equal(summaryAuto.budgetedCategories[1].category, '行');
    assert.equal(summaryAuto.budgetedCategories[1].status, 'safe');
    assert.deepEqual(
      summaryAuto.unbudgetedCategories.map((u) => [u.category, u.spent]),
      [
        ['衣', 800],
        ['住', 0],
      ],
    );

    // Now test custom totalCap override
    const customCapConfig: BudgetConfig = {
      ...autoSumConfig,
      totalCapDefault: 15000,
      totalCapOverrides: { '2026-05': 12000 },
    };
    const summaryCustom = computeMonthlyBudgetSummary({
      transactions: txs,
      categories: ['食', '行', '衣', '收入'],
      budgetConfig: customCapConfig,
      yearMonth: '2026-05',
      baseCurrency: 'TWD',
      exchangeRates: DEFAULT_EXCHANGE_RATES,
      todayStr: '2026-05-16',
    });

    assert.equal(summaryCustom.hasCustomTotalCap, true);
    assert.equal(summaryCustom.isTotalCapOverride, true);
    assert.equal(summaryCustom.allocatedTotal, 8000);
    assert.equal(summaryCustom.totalCap, 12000);
    assert.equal(summaryCustom.totalRemaining, 4800);
    assert.equal(summaryCustom.totalStatus, 'safe');

    // Previous month spent helper
    const prevSpent = computePreviousMonthCategorySpent(
      txs,
      '2026-05',
      'TWD',
      DEFAULT_EXCHANGE_RATES,
    );
    assert.deepEqual(prevSpent, { 食: 4200 });
  });

  it('converts both budget limits and multi-currency expenses cleanly on baseCurrency switch', () => {
    const fx = {
      base: 'TWD',
      updated: '2026-05-01T00:00:00.000Z',
      rates: {
        TWD: 1,
        USD: 0.03125, // 1 USD = 32 TWD
        JPY: 5, // 1 TWD = 5 JPY
      },
    };
    const config: BudgetConfig = {
      currency: 'TWD',
      warningThresholdPercent: 80,
      totalCapDefault: 32000,
      categoryDefaults: { 食: 6400 },
    };
    const txs: Transaction[] = [
      makeTx({ id: 1, date: '2026-05-08', category: '食', currency: 'USD', amount: -100 }), // 3200 TWD / 100 USD
      makeTx({ id: 2, date: '2026-05-09', category: '食', currency: 'JPY', amount: -16000 }), // 3200 TWD / 100 USD
    ];

    const summaryTwd = computeMonthlyBudgetSummary({
      transactions: txs,
      categories: ['食'],
      budgetConfig: config,
      yearMonth: '2026-05',
      baseCurrency: 'TWD',
      exchangeRates: fx,
      todayStr: '2026-05-10',
    });
    assert.equal(summaryTwd.totalCap, 32000);
    assert.equal(summaryTwd.budgetedCategories[0].limit, 6400);
    assert.equal(summaryTwd.budgetedCategories[0].spent, 6400);
    assert.equal(summaryTwd.budgetedCategories[0].percentage, 100);

    const summaryUsd = computeMonthlyBudgetSummary({
      transactions: txs,
      categories: ['食'],
      budgetConfig: config,
      yearMonth: '2026-05',
      baseCurrency: 'USD',
      exchangeRates: fx,
      todayStr: '2026-05-10',
    });
    assert.equal(summaryUsd.currency, 'USD');
    assert.equal(summaryUsd.totalCap, 1000);
    assert.equal(summaryUsd.budgetedCategories[0].limit, 200);
    assert.equal(summaryUsd.budgetedCategories[0].spent, 200);
    assert.equal(summaryUsd.budgetedCategories[0].percentage, 100);
  });

  it('computes month time pace, remainingDays, dailySafeSpend, and paceDeltaPct accurately', () => {
    assert.equal(getDaysInMonth('2024-02'), 29);
    assert.equal(getDaysInMonth('2026-02'), 28);
    assert.equal(getDaysInMonth('2026-05'), 31);

    const midMonth = computeMonthTimePace('2026-05', '2026-05-16');
    assert.deepEqual(midMonth, {
      isCurrentMonth: true,
      isPastMonth: false,
      daysInMonth: 31,
      daysElapsed: 16,
      remainingDays: 16,
      pacePct: 52,
    });

    const pastMonth = computeMonthTimePace('2026-04', '2026-05-16');
    assert.deepEqual(pastMonth, {
      isCurrentMonth: false,
      isPastMonth: true,
      daysInMonth: 30,
      daysElapsed: 30,
      remainingDays: 1,
      pacePct: null,
    });

    const futureMonth = computeMonthTimePace('2026-06', '2026-05-16');
    assert.deepEqual(futureMonth, {
      isCurrentMonth: false,
      isPastMonth: false,
      daysInMonth: 30,
      daysElapsed: 0,
      remainingDays: 30,
      pacePct: null,
    });

    const summary = computeMonthlyBudgetSummary({
      transactions: [makeTx({ id: 1, date: '2026-05-10', category: '食', amount: -3200 })],
      categories: ['食'],
      budgetConfig: {
        currency: 'TWD',
        warningThresholdPercent: 80,
        categoryDefaults: { 食: 6400 },
      },
      yearMonth: '2026-05',
      baseCurrency: 'TWD',
      exchangeRates: DEFAULT_EXCHANGE_RATES,
      todayStr: '2026-05-16',
    });
    // spent 3200 / 6400 = 50%, remaining 3200 / 16 remainingDays = 200/day, pacePct = 52 -> delta = -2
    assert.equal(summary.dailySafeSpend, 200);
    assert.equal(summary.totalPaceDeltaPct, -2);
    assert.equal(summary.budgetedCategories[0].dailySafeSpend, 200);
    assert.equal(summary.budgetedCategories[0].paceDeltaPct, -2);
  });
});

describe('Budget Migration Helpers', () => {
  it('handles rename, merge (summing defaults and overrides), delete, and overwrite pruning', () => {
    const base: BudgetConfig = {
      currency: 'TWD',
      warningThresholdPercent: 80,
      totalCapDefault: 20000,
      categoryDefaults: { 食: 5000, 外食: 3000, 行: 2000 },
      monthlyOverrides: {
        '2026-05': { 食: 6000, 外食: 4000, 衣: 1500 },
        '2026-06': { 外食: 3500 },
      },
    };

    const merged = migrateBudgetOnMerge(base, '外食', '食');
    assert.deepEqual(merged?.categoryDefaults, { 食: 8000, 行: 2000 });
    assert.deepEqual(merged?.monthlyOverrides, {
      '2026-05': { 食: 10000, 衣: 1500 },
      '2026-06': { 食: 3500 },
    });

    const renamed = migrateBudgetOnRename(merged, '食', '餐飲');
    assert.deepEqual(renamed?.categoryDefaults, { 餐飲: 8000, 行: 2000 });
    assert.deepEqual(renamed?.monthlyOverrides, {
      '2026-05': { 餐飲: 10000, 衣: 1500 },
      '2026-06': { 餐飲: 3500 },
    });

    const deleted = migrateBudgetOnDelete(renamed, '衣');
    assert.deepEqual(deleted?.monthlyOverrides, {
      '2026-05': { 餐飲: 10000 },
      '2026-06': { 餐飲: 3500 },
    });

    const pruned = pruneBudgetForCategories(deleted, ['餐飲', '收入']);
    assert.deepEqual(pruned?.categoryDefaults, { 餐飲: 8000 });
  });
});

describe('Store & Database Integration: Alerts, Currency Fidelity, and Category Sync', () => {
  let storage: ReturnType<typeof installMockLocalStorage>;

  beforeEach(() => {
    storage = installMockLocalStorage();
    storage.clear();
    ApiService.clearCache();
    resetStoreState();
  });

  afterEach(() => {
    storage.clear();
    ApiService.clearCache();
    resetStoreState();
  });

  it('maintains baseCurrency switch fidelity when adding or updating budgets via store actions', async () => {
    const fx = {
      base: 'TWD',
      updated: '2026-05-01T00:00:00.000Z',
      rates: { TWD: 1, USD: 0.03125 },
    };
    useLedgerStore.setState({ exchangeRates: fx });

    // Initialize first budget in TWD
    await useLedgerStore.getState().setCategoryBudget({
      category: '食',
      amount: 6400,
      scope: 'default',
    });
    assert.equal(useLedgerStore.getState().settings.budgetConfig?.currency, 'TWD');
    assert.equal(useLedgerStore.getState().settings.budgetConfig?.categoryDefaults['食'], 6400);

    // Switch baseCurrency to USD and add another category budget (100 USD -> 3200 TWD)
    await useLedgerStore.getState().setBaseCurrency('USD');
    await useLedgerStore.getState().setCategoryBudget({
      category: '衣',
      amount: 100,
      scope: 'default',
    });
    await useLedgerStore.getState().setTotalBudgetCap({
      amount: 500,
      scope: 'month',
      yearMonth: '2026-05',
    });

    const cfg = useLedgerStore.getState().settings.budgetConfig;
    assert.equal(cfg?.currency, 'TWD');
    assert.equal(cfg?.categoryDefaults['食'], 6400);
    assert.equal(cfg?.categoryDefaults['衣'], 3200);
    assert.equal(cfg?.totalCapOverrides?.['2026-05'], 16000);

    // Clear category budget and verify empty config rebases to current baseCurrency on next write
    await useLedgerStore.getState().clearCategoryBudget({ category: '食', scope: 'default' });
    await useLedgerStore.getState().clearCategoryBudget({ category: '衣', scope: 'default' });
    await useLedgerStore
      .getState()
      .setTotalBudgetCap({ amount: null, scope: 'month', yearMonth: '2026-05' });

    await useLedgerStore.getState().setCategoryBudget({
      category: '行',
      amount: 50,
      scope: 'default',
    });
    assert.equal(useLedgerStore.getState().settings.budgetConfig?.currency, 'USD');
    assert.equal(useLedgerStore.getState().settings.budgetConfig?.categoryDefaults['行'], 50);
  });

  it('triggers budgetToast on addTransaction, batchAddTransactions, and updateTransaction with severity ranking', async () => {
    // Seed clean empty transactions in storage
    storage.setItem(MOCK_STORAGE_KEYS.SHEET_DATA, JSON.stringify([]));
    await useLedgerStore.getState().initialize();

    await useLedgerStore.getState().saveBatchBudgets({
      totalCapDefault: 15000,
      warningThresholdPercent: 80,
      categoryDefaults: { 食: 1000, 行: 500 },
    });

    // Safe transaction (500 / 1000 = 50% < 80%) -> no toast
    await useLedgerStore.getState().addTransaction({
      date: '2026-05-10',
      time: '12:00',
      account: '現金',
      name: '午餐',
      category: '食',
      currency: 'TWD',
      amount: -500,
    });
    assert.equal(useLedgerStore.getState().budgetToast, null);

    // Reaching warning threshold (850 / 1000 = 85%) -> warning toast
    await useLedgerStore.getState().addTransaction({
      date: '2026-05-10',
      time: '18:00',
      account: '現金',
      name: '晚餐燒肉',
      category: '食',
      currency: 'TWD',
      amount: -350,
    });
    const warnToast = useLedgerStore.getState().budgetToast;
    assert.ok(warnToast);
    assert.equal(warnToast.category, '食');
    assert.equal(warnToast.status, 'warning');
    assert.equal(warnToast.percentage, 85);
    assert.equal(warnToast.triggerTxName, '晚餐燒肉');

    useLedgerStore.getState().dismissBudgetToast();
    assert.equal(useLedgerStore.getState().budgetToast, null);

    // Batch add: 食 reaches 95% (warning), 行 reaches 120% (over) -> 'over' wins
    await useLedgerStore.getState().batchAddTransactions([
      {
        date: '2026-05-11',
        time: '09:00',
        account: '現金',
        name: '早餐咖啡',
        category: '食',
        currency: 'TWD',
        amount: -100,
      },
      {
        date: '2026-05-11',
        time: '09:30',
        account: '悠遊卡',
        name: '高鐵車票',
        category: '行',
        currency: 'TWD',
        amount: -600,
      },
    ]);
    const overToast = useLedgerStore.getState().budgetToast;
    assert.ok(overToast);
    assert.equal(overToast.category, '行');
    assert.equal(overToast.status, 'over');
    assert.equal(overToast.percentage, 120);
    assert.equal(overToast.triggerTxName, '高鐵車票');

    // Update first 食 tx from -500 to -800 -> 食 becomes 1250 / 1000 = 125% (over)
    useLedgerStore.getState().dismissBudgetToast();
    const targetTx = useLedgerStore
      .getState()
      .transactions.find((t) => t.name === '午餐' && t.category === '食');
    assert.ok(targetTx);
    await useLedgerStore.getState().updateTransaction(targetTx.id, {
      date: targetTx.date,
      time: targetTx.time,
      account: targetTx.account,
      name: '升級大餐',
      category: '食',
      currency: 'TWD',
      amount: -800,
    });
    const updateToast = useLedgerStore.getState().budgetToast;
    assert.ok(updateToast);
    assert.equal(updateToast.category, '食');
    assert.equal(updateToast.status, 'over');
    assert.equal(updateToast.triggerTxName, '升級大餐');

    // Income / excluded category never triggers alert
    useLedgerStore.getState().dismissBudgetToast();
    const alert = evaluateBudgetAlertsAfterTx({
      transactions: useLedgerStore.getState().transactions,
      addedOrUpdatedTxs: [
        {
          date: '2026-05-12',
          time: '10:00',
          account: '現金',
          name: '薪水',
          category: '收入',
          currency: 'TWD',
          amount: 50000,
        },
      ],
      budgetConfig: useLedgerStore.getState().settings.budgetConfig,
      baseCurrency: 'TWD',
      exchangeRates: DEFAULT_EXCHANGE_RATES,
    });
    assert.equal(alert, null);
  });

  it('syncs budgetConfig across category rename, merge, delete, and overwrite import', async () => {
    const initialSettings: CustomSettings = {
      ...DEFAULT_SETTINGS,
      categories: ['食', '外食', '行', '衣', '收入'],
      budgetConfig: {
        ...createEmptyBudgetConfig('TWD'),
        categoryDefaults: { 食: 5000, 外食: 3000, 行: 2000, 衣: 1500 },
        monthlyOverrides: { '2026-05': { 食: 6000, 外食: 4000, 衣: 1000 } },
      },
    };
    storage.setItem(MOCK_STORAGE_KEYS.CUSTOM_SETTINGS, JSON.stringify(initialSettings));
    storage.setItem(
      MOCK_STORAGE_KEYS.SHEET_DATA,
      JSON.stringify([makeTx({ id: 1, category: '外食', amount: -300 })]),
    );
    await useLedgerStore.getState().initialize();

    await useLedgerStore.getState().renameCategory('行', '交通');
    let cfg = useLedgerStore.getState().settings.budgetConfig!;
    assert.equal(cfg.categoryDefaults['交通'], 2000);
    assert.equal(cfg.categoryDefaults['行'], undefined);

    await useLedgerStore.getState().mergeCategories('外食', '食');
    cfg = useLedgerStore.getState().settings.budgetConfig!;
    assert.equal(cfg.categoryDefaults['食'], 8000);
    assert.equal(cfg.categoryDefaults['外食'], undefined);
    assert.equal(cfg.monthlyOverrides?.['2026-05']?.['食'], 10000);

    await useLedgerStore.getState().removeCategoryCascade('衣');
    cfg = useLedgerStore.getState().settings.budgetConfig!;
    assert.equal(cfg.categoryDefaults['衣'], undefined);
    assert.equal(cfg.monthlyOverrides?.['2026-05']?.['衣'], undefined);

    // Overwrite import keeps only imported categories in budgetConfig
    await useLedgerStore.getState().importTransactions(
      [
        {
          date: '2026-05-15',
          time: '12:00',
          account: '現金',
          name: '便當',
          category: '食',
          currency: 'TWD',
          amount: -120,
          note: '',
        },
      ],
      'overwrite',
    );
    cfg = useLedgerStore.getState().settings.budgetConfig!;
    assert.deepEqual(cfg.categoryDefaults, { 食: 8000 });
  });
});
