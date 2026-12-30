import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BudgetConfig, Transaction } from '../src/types/ledger';
import { computeMonthlyBudgetSummary, MonthlyBudgetSummary } from '../src/utils/budget';
import { computeSafeToSpendView } from '../src/utils/safeToSpend';

function makeSummary(overrides: Partial<MonthlyBudgetSummary> = {}): MonthlyBudgetSummary {
  return {
    yearMonth: '2026-05',
    currency: 'TWD',
    hasAnyBudget: true,
    hasCustomTotalCap: true,
    isTotalCapOverride: false,
    totalCap: 30000,
    allocatedTotal: 0,
    totalSpent: 15000,
    unbudgetedSpent: 15000,
    totalRemaining: 15000,
    totalPct: 50,
    totalStatus: 'safe',
    dailySafeSpend: 1000,
    totalPaceDeltaPct: 0,
    warningThresholdPercent: 80,
    pace: {
      isCurrentMonth: true,
      isPastMonth: false,
      daysInMonth: 31,
      daysElapsed: 17,
      remainingDays: 15,
      pacePct: 55,
    },
    budgetedCategories: [],
    unbudgetedCategories: [],
    ...overrides,
  };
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

describe('Safe-to-Spend View', () => {
  it('computes mid-month normal budget accurately', () => {
    const view = computeSafeToSpendView(
      makeSummary({
        totalCap: 30000,
        totalSpent: 12000,
        totalRemaining: 18000,
        totalPct: 40,
        totalStatus: 'safe',
        dailySafeSpend: 1200,
        pace: {
          isCurrentMonth: true,
          isPastMonth: false,
          daysInMonth: 31,
          daysElapsed: 17,
          remainingDays: 15,
          pacePct: 55,
        },
      }),
    );

    assert.equal(view.hasBudget, true);
    assert.equal(view.dailyAllowance, 1200);
    assert.equal(view.remainingBudget, 18000);
    assert.equal(view.totalCap, 30000);
    assert.equal(view.totalSpent, 12000);
    assert.equal(view.usedPercent, 40);
    assert.equal(view.rawUsedPercent, 40);
    assert.equal(view.daysRemaining, 15);
    assert.equal(view.status, 'safe');
    assert.equal(view.currency, 'TWD');
  });

  it('handles last day of month (remainingDays: 1) cleanly', () => {
    const view = computeSafeToSpendView(
      makeSummary({
        totalCap: 20000,
        totalSpent: 17500,
        totalRemaining: 2500,
        totalPct: 87.5,
        totalStatus: 'warning',
        dailySafeSpend: 2500,
        pace: {
          isCurrentMonth: true,
          isPastMonth: false,
          daysInMonth: 31,
          daysElapsed: 31,
          remainingDays: 1,
          pacePct: 100,
        },
      }),
    );

    assert.equal(view.hasBudget, true);
    assert.equal(view.daysRemaining, 1);
    assert.equal(view.dailyAllowance, 2500);
    assert.equal(view.remainingBudget, 2500);
    assert.equal(view.usedPercent, 87.5);
    assert.equal(view.rawUsedPercent, 87.5);
    assert.equal(view.status, 'warning');
  });

  it('clamps dailyAllowance to 0 and usedPercent to 100 when overspent while preserving signed remaining and rawUsedPercent', () => {
    const view = computeSafeToSpendView(
      makeSummary({
        totalCap: 10000,
        totalSpent: 13500,
        totalRemaining: -3500,
        totalPct: 135,
        totalStatus: 'over',
        dailySafeSpend: 0,
        pace: {
          isCurrentMonth: true,
          isPastMonth: false,
          daysInMonth: 31,
          daysElapsed: 20,
          remainingDays: 12,
          pacePct: 65,
        },
      }),
    );

    assert.equal(view.hasBudget, true);
    assert.equal(view.dailyAllowance, 0);
    assert.equal(view.remainingBudget, -3500);
    assert.equal(view.usedPercent, 100);
    assert.equal(view.rawUsedPercent, 135);
    assert.equal(view.daysRemaining, 12);
    assert.equal(view.status, 'over');
  });

  it('returns hasBudget false and dailyAllowance 0 when no budget is configured', () => {
    const view = computeSafeToSpendView(
      makeSummary({
        hasAnyBudget: false,
        hasCustomTotalCap: false,
        totalCap: 0,
        totalSpent: 4200,
        totalRemaining: -4200,
        totalPct: 0,
        totalStatus: 'safe',
        dailySafeSpend: 0,
      }),
    );

    assert.equal(view.hasBudget, false);
    assert.equal(view.dailyAllowance, 0);
    assert.equal(view.usedPercent, 0);
    assert.equal(view.rawUsedPercent, 0);
    assert.equal(view.status, 'safe');
    assert.equal(view.totalSpent, 4200);
  });

  it('falls back to remaining / max(1, remainingDays) when dailySafeSpend is NaN', () => {
    const view = computeSafeToSpendView(
      makeSummary({
        totalCap: 15000,
        totalSpent: 5000,
        totalRemaining: 10000,
        totalPct: 33.33,
        dailySafeSpend: Number.NaN,
        pace: {
          isCurrentMonth: true,
          isPastMonth: false,
          daysInMonth: 30,
          daysElapsed: 21,
          remainingDays: 10,
          pacePct: 70,
        },
      }),
    );

    assert.equal(view.dailyAllowance, 1000);
    assert.equal(view.daysRemaining, 10);
  });

  it('integrates with computeMonthlyBudgetSummary across multiple currencies (TWD + JPY + USD)', () => {
    const budgetConfig: BudgetConfig = {
      currency: 'TWD',
      warningThresholdPercent: 80,
      totalCapDefault: 30000,
      totalCapOverrides: {},
      categoryDefaults: {},
      monthlyOverrides: {},
    };
    // Rates relative to TWD: 1 TWD = 5 JPY, 1 TWD = 0.03125 USD (1 USD = 32 TWD)
    const exchangeRates = {
      base: 'TWD' as const,
      updated: '2026-05-01T00:00:00.000Z',
      rates: {
        TWD: 1,
        JPY: 5,
        USD: 0.03125,
      },
    };
    const transactions: Transaction[] = [
      makeTx({ id: 1, date: '2026-05-02', currency: 'TWD', amount: -3600, category: '食' }),
      makeTx({ id: 2, date: '2026-05-05', currency: 'JPY', amount: -10000, category: '行' }), // 2000 TWD
      makeTx({ id: 3, date: '2026-05-12', currency: 'USD', amount: -100, category: '育樂' }), // 3200 TWD
      makeTx({ id: 4, date: '2026-05-14', currency: 'TWD', amount: -5000, category: '內部轉帳' }), // excluded
      makeTx({ id: 5, date: '2026-05-15', currency: 'TWD', amount: 50000, category: '收入' }), // excluded
      makeTx({ id: 6, date: '2026-04-30', currency: 'TWD', amount: -9000, category: '食' }), // previous month
    ];

    const summary = computeMonthlyBudgetSummary({
      transactions,
      categories: ['食', '行', '育樂', '內部轉帳', '收入'],
      budgetConfig,
      yearMonth: '2026-05',
      baseCurrency: 'TWD',
      exchangeRates,
      todayStr: '2026-05-22', // 31 - 22 + 1 = 10 days remaining
    });
    const view = computeSafeToSpendView(summary);

    // Total spent = 3600 + 2000 + 3200 = 8800 TWD; Remaining = 21200 TWD; Daily = 2120 TWD
    assert.equal(view.hasBudget, true);
    assert.equal(view.currency, 'TWD');
    assert.equal(view.totalCap, 30000);
    assert.equal(view.totalSpent, 8800);
    assert.equal(view.remainingBudget, 21200);
    assert.equal(view.daysRemaining, 10);
    assert.equal(view.dailyAllowance, 2120);
    assert.ok(Math.abs(view.usedPercent - (8800 / 30000) * 100) < 1e-4);
    assert.equal(view.status, 'safe');
  });
});
