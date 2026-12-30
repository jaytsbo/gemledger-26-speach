import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ApiService } from '../src/services/apiService';
import { DEFAULT_SETTINGS } from '../src/services/database';
import { DEFAULT_FILTERS, useLedgerStore } from '../src/store/useLedgerStore';
import { RecurringPendingDraft, RecurringRule, Transaction } from '../src/types/ledger';
import { DEFAULT_EXCHANGE_RATES } from '../src/utils/currency';
import {
  buildRecurringDedupeKey,
  computeNextDueDate,
  evaluateDueRecurringRules,
} from '../src/utils/recurringEngine';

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
    lastBookkeepCelebration: null,
  });
}

describe('recurringEngine pure date helpers', () => {
  it('computes weekly, monthly, and yearly next due dates with month-end and leap-year clamping', () => {
    // Weekly
    assert.equal(computeNextDueDate('2026-01-28', 'weekly', 3), '2026-02-04');
    assert.equal(computeNextDueDate('2026-12-29', 'weekly', 2), '2027-01-05');

    // Monthly month-end clamping (non-leap & leap years)
    assert.equal(computeNextDueDate('2026-01-31', 'monthly', 31), '2026-02-28');
    assert.equal(computeNextDueDate('2026-02-28', 'monthly', 31), '2026-03-31');
    assert.equal(computeNextDueDate('2026-03-31', 'monthly', 31), '2026-04-30');
    assert.equal(computeNextDueDate('2024-01-31', 'monthly', 31), '2024-02-29');
    assert.equal(computeNextDueDate('2024-02-29', 'monthly', 31), '2024-03-31');
    assert.equal(computeNextDueDate('2026-12-15', 'monthly', 15), '2027-01-15');

    // Yearly leap-year clamping
    assert.equal(computeNextDueDate('2024-02-29', 'yearly', 29), '2025-02-28');
    assert.equal(computeNextDueDate('2027-02-28', 'yearly', 29), '2028-02-29');
    assert.equal(computeNextDueDate('2026-06-15', 'yearly', 15), '2027-06-15');
  });

  it('builds deterministic dedupe keys', () => {
    assert.equal(buildRecurringDedupeKey('rule-1', '2026-03-01'), 'rule-1::2026-03-01');
  });
});

describe('evaluateDueRecurringRules', () => {
  it('separates auto_post and draft rules, preserves tags/projectId, and skips paused rules', () => {
    const rules: RecurringRule[] = [
      {
        id: 'r-auto',
        name: '房租',
        amount: -18000,
        currency: 'TWD',
        account: '永豐銀行',
        category: '住',
        frequency: 'monthly',
        dayOfCycle: 5,
        mode: 'auto_post',
        completedInstallments: 0,
        nextDueDate: '2026-03-05',
        paused: false,
        note: '每月固定房租',
        tags: ['固定支出', '房租'],
        projectId: 'proj-home',
      },
      {
        id: 'r-draft',
        name: '手機費',
        amount: -999,
        currency: 'TWD',
        account: '國泰世華',
        category: '住',
        frequency: 'monthly',
        dayOfCycle: 10,
        mode: 'draft',
        completedInstallments: 0,
        nextDueDate: '2026-03-10',
        paused: false,
      },
      {
        id: 'r-paused',
        name: '已暫停訂閱',
        amount: -390,
        currency: 'TWD',
        account: '國泰世華',
        category: '育樂',
        frequency: 'monthly',
        dayOfCycle: 1,
        mode: 'auto_post',
        completedInstallments: 0,
        nextDueDate: '2026-01-01',
        paused: true,
      },
    ];

    const res = evaluateDueRecurringRules({
      rules,
      existingTransactions: [],
      existingPendingDrafts: [],
      todayStr: '2026-03-15',
    });

    assert.equal(res.triggeredCount, 2);
    assert.equal(res.autoPostInputs.length, 1);
    assert.equal(res.autoPostInputs[0].name, '房租');
    assert.equal(res.autoPostInputs[0].recurringRuleId, 'r-auto');
    assert.equal(res.autoPostInputs[0].recurringDueDate, '2026-03-05');
    assert.deepEqual(res.autoPostInputs[0].tags, ['固定支出', '房租']);
    assert.equal(res.autoPostInputs[0].projectId, 'proj-home');

    assert.equal(res.newPendingDrafts.length, 1);
    assert.equal(res.newPendingDrafts[0].ruleId, 'r-draft');
    assert.equal(res.newPendingDrafts[0].dueDate, '2026-03-10');
    assert.equal(res.newPendingDrafts[0].input.recurringRuleId, 'r-draft');

    assert.equal(res.updatedRules[0].nextDueDate, '2026-04-05');
    assert.equal(res.updatedRules[0].completedInstallments, 1);
    assert.equal(res.updatedRules[1].nextDueDate, '2026-04-10');
    assert.equal(res.updatedRules[1].completedInstallments, 1);
    assert.equal(res.updatedRules[2].nextDueDate, '2026-01-01');
    assert.equal(res.updatedRules[2].completedInstallments, 0);
  });

  it('auto-pauses rules when totalInstallments is reached and respects maxCatchUpCycles', () => {
    const installmentRule: RecurringRule = {
      id: 'r-inst',
      name: '筆電分期',
      amount: -3000,
      currency: 'TWD',
      account: '玉山銀行',
      category: '學習費用',
      frequency: 'monthly',
      dayOfCycle: 31,
      mode: 'auto_post',
      totalInstallments: 3,
      completedInstallments: 1,
      nextDueDate: '2026-01-31',
      paused: false,
    };

    const res = evaluateDueRecurringRules({
      rules: [installmentRule],
      existingTransactions: [],
      existingPendingDrafts: [],
      todayStr: '2026-06-30',
    });

    assert.equal(res.autoPostInputs.length, 2);
    assert.deepEqual(
      res.autoPostInputs.map((i) => i.recurringDueDate),
      ['2026-01-31', '2026-02-28'],
    );
    assert.equal(res.updatedRules[0].completedInstallments, 3);
    assert.equal(res.updatedRules[0].paused, true);

    const catchUpRule: RecurringRule = {
      id: 'r-catchup',
      name: '週報訂閱',
      amount: -100,
      currency: 'TWD',
      account: '現金',
      category: '學習費用',
      frequency: 'weekly',
      dayOfCycle: 1,
      mode: 'auto_post',
      completedInstallments: 0,
      nextDueDate: '2026-01-01',
      paused: false,
    };

    const capped = evaluateDueRecurringRules({
      rules: [catchUpRule],
      existingTransactions: [],
      existingPendingDrafts: [],
      todayStr: '2026-12-31',
      maxCatchUpCycles: 4,
    });
    assert.equal(capped.autoPostInputs.length, 4);
    assert.equal(capped.updatedRules[0].completedInstallments, 4);
  });

  it('is strictly idempotent against existing transactions and pending drafts', () => {
    const rule: RecurringRule = {
      id: 'r-idem',
      name: 'Netflix',
      amount: -390,
      currency: 'TWD',
      account: '國泰世華',
      category: '育樂',
      frequency: 'monthly',
      dayOfCycle: 15,
      mode: 'draft',
      completedInstallments: 0,
      nextDueDate: '2026-01-15',
      paused: false,
    };

    const existingTransactions: Transaction[] = [
      {
        id: 100,
        date: '2026-01-15',
        time: '09:00',
        account: '國泰世華',
        name: 'Netflix',
        category: '育樂',
        currency: 'TWD',
        amount: -390,
        note: '',
        recurringRuleId: 'r-idem',
        recurringDueDate: '2026-01-15',
      },
    ];
    const existingPendingDrafts: RecurringPendingDraft[] = [
      {
        id: 'draft_r-idem_2026-02-15',
        ruleId: 'r-idem',
        dueDate: '2026-02-15',
        createdAt: '2026-02-15T00:00:00.000Z',
        input: {
          date: '2026-02-15',
          time: '09:00',
          account: '國泰世華',
          name: 'Netflix',
          category: '育樂',
          currency: 'TWD',
          amount: -390,
          recurringRuleId: 'r-idem',
          recurringDueDate: '2026-02-15',
        },
      },
    ];

    const first = evaluateDueRecurringRules({
      rules: [rule],
      existingTransactions,
      existingPendingDrafts,
      todayStr: '2026-03-20',
    });

    assert.equal(first.newPendingDrafts.length, 1);
    assert.equal(first.newPendingDrafts[0].dueDate, '2026-03-15');

    // Re-run with original rules + newly added draft -> 0 duplicates
    const second = evaluateDueRecurringRules({
      rules: [rule],
      existingTransactions,
      existingPendingDrafts: [...existingPendingDrafts, ...first.newPendingDrafts],
      todayStr: '2026-03-20',
    });

    assert.equal(second.triggeredCount, 0);
    assert.equal(second.autoPostInputs.length, 0);
    assert.equal(second.newPendingDrafts.length, 0);

    // Re-run with updated rules -> 0 duplicates
    const third = evaluateDueRecurringRules({
      rules: first.updatedRules,
      existingTransactions,
      existingPendingDrafts: [...existingPendingDrafts, ...first.newPendingDrafts],
      todayStr: '2026-03-20',
    });
    assert.equal(third.triggeredCount, 0);
  });
});

describe('Store recurring workflow end-to-end', () => {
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

  it('processes auto_post and draft rules, stays idempotent, confirms & dismisses drafts', async () => {
    await useLedgerStore.getState().initialize();
    const initialCount = useLedgerStore.getState().transactions.length;

    const rules: RecurringRule[] = [
      {
        id: 'store-auto',
        name: '網路費',
        amount: -899,
        currency: 'TWD',
        account: '永豐銀行',
        category: '住',
        frequency: 'monthly',
        dayOfCycle: 5,
        mode: 'auto_post',
        totalInstallments: 2,
        completedInstallments: 1,
        nextDueDate: '2026-04-05',
        paused: false,
      },
      {
        id: 'store-draft-1',
        name: 'Spotify',
        amount: -149,
        currency: 'TWD',
        account: '國泰世華',
        category: '育樂',
        frequency: 'monthly',
        dayOfCycle: 8,
        mode: 'draft',
        completedInstallments: 0,
        nextDueDate: '2026-04-08',
        paused: false,
      },
      {
        id: 'store-draft-2',
        name: '待略過草稿',
        amount: -200,
        currency: 'TWD',
        account: '現金',
        category: '育樂',
        frequency: 'monthly',
        dayOfCycle: 9,
        mode: 'draft',
        completedInstallments: 0,
        nextDueDate: '2026-04-09',
        paused: false,
      },
    ];

    await useLedgerStore.getState().saveRecurringRules(rules);

    const run1 = await useLedgerStore.getState().processDueRecurringRules('2026-04-15');
    assert.deepEqual(run1, { autoPosted: 1, drafted: 2 });
    assert.equal(useLedgerStore.getState().transactions.length, initialCount + 1);
    assert.equal(useLedgerStore.getState().settings.pendingRecurringDrafts?.length, 2);

    const updatedAuto = useLedgerStore
      .getState()
      .settings.recurringRules?.find((r) => r.id === 'store-auto');
    assert.equal(updatedAuto?.paused, true);
    assert.equal(updatedAuto?.completedInstallments, 2);

    // Repeat run must be a no-op
    const run2 = await useLedgerStore.getState().processDueRecurringRules('2026-04-15');
    assert.deepEqual(run2, { autoPosted: 0, drafted: 0 });
    assert.equal(useLedgerStore.getState().transactions.length, initialCount + 1);

    // Confirm first draft
    const draft1 = useLedgerStore
      .getState()
      .settings.pendingRecurringDrafts?.find((d) => d.ruleId === 'store-draft-1');
    assert.ok(draft1);
    const confirmRes = await useLedgerStore.getState().confirmPendingRecurringDraft(draft1.id);
    assert.equal(confirmRes.success, true);
    assert.equal(useLedgerStore.getState().transactions.length, initialCount + 2);
    assert.equal(useLedgerStore.getState().settings.pendingRecurringDrafts?.length, 1);

    // Dismiss second draft
    const draft2 = useLedgerStore
      .getState()
      .settings.pendingRecurringDrafts?.find((d) => d.ruleId === 'store-draft-2');
    assert.ok(draft2);
    await useLedgerStore.getState().dismissPendingRecurringDraft(draft2.id);
    assert.equal(useLedgerStore.getState().settings.pendingRecurringDrafts?.length, 0);
  });
});
