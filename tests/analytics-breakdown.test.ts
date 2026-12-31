import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getAccountMeta, getCategoryMeta } from '../src/theme/colors';
import { FilterState, Transaction } from '../src/types/ledger';
import {
  BreakdownStat,
  buildAnalyticsDrilldownFilter,
  computeFlowBreakdown,
  computeKPIStats,
  computeTrendStats,
  deriveHomeTimeSelection,
  filterTransactions,
} from '../src/utils/analytics';
import { DEFAULT_EXCHANGE_RATES } from '../src/utils/currency';
import { computeMonthlyBudgetSummary } from '../src/utils/budget';
import { computeProjectBreakdown, computeTagBreakdown } from '../src/utils/reimbursement';

function makeTx(overrides: Partial<Transaction> & { id: number | string }): Transaction {
  return {
    date: '2026-11-20',
    time: '12:00',
    account: '現金',
    name: '測試項目',
    category: '食',
    currency: 'TWD',
    amount: -100,
    note: '',
    ...overrides,
  };
}

describe('computeFlowBreakdown', () => {
  it('computes all 4 combinations (expense/income × category/account) and excludes neutral flow categories', () => {
    const txs: Transaction[] = [
      // Excluded categories (must be ignored in both category and account dimensions)
      makeTx({ id: 1, category: '初始資產', account: '永豐銀行', amount: 100000 }),
      makeTx({ id: 2, category: '內部轉帳', account: '永豐銀行', amount: -5000 }),
      makeTx({ id: 3, category: ' 內部轉帳 ', account: '現金', amount: 5000 }),
      makeTx({ id: 4, category: '代墊款', account: 'LINE Pay', amount: -1500 }),
      // Real expenses
      makeTx({ id: 5, category: '食', account: 'LINE Pay', amount: -300 }),
      makeTx({ id: 6, category: '食', account: '現金', amount: -200 }),
      makeTx({ id: 7, category: '行', account: 'LINE Pay', amount: -500 }),
      // Real incomes
      makeTx({ id: 8, category: '收入', account: '永豐銀行', amount: 60000 }),
      makeTx({ id: 9, category: '投資', account: '玉山銀行', amount: 15000 }),
      makeTx({ id: 10, category: '代墊回收', account: 'LINE Pay', amount: 5000 }),
      makeTx({ id: 11, category: '收入', account: '永豐銀行', amount: 20000 }),
    ];

    // 1. expense × category
    const expCat: BreakdownStat[] = computeFlowBreakdown(
      txs,
      'expense',
      'category',
      'TWD',
      DEFAULT_EXCHANGE_RATES,
    );
    assert.equal(expCat.length, 2);
    assert.equal(expCat[0].key, '食');
    assert.equal(expCat[0].amount, 500);
    assert.equal(expCat[0].percentage, 50);
    assert.equal(expCat[0].count, 2);
    assert.equal(expCat[0].color, getCategoryMeta('食').color);
    assert.equal(expCat[0].icon, getCategoryMeta('食').icon);

    assert.equal(expCat[1].key, '行');
    assert.equal(expCat[1].amount, 500);
    assert.equal(expCat[1].percentage, 50);
    assert.equal(expCat[1].count, 1);

    // 2. expense × account
    const expAcc = computeFlowBreakdown(
      txs,
      'expense',
      'account',
      'TWD',
      DEFAULT_EXCHANGE_RATES,
    );
    assert.equal(expAcc.length, 2);
    assert.equal(expAcc[0].key, 'LINE Pay');
    assert.equal(expAcc[0].amount, 800);
    assert.equal(expAcc[0].percentage, 80);
    assert.equal(expAcc[0].count, 2);
    assert.equal(expAcc[0].color, getAccountMeta('LINE Pay').color);
    assert.equal(expAcc[0].icon, getAccountMeta('LINE Pay').icon);

    assert.equal(expAcc[1].key, '現金');
    assert.equal(expAcc[1].amount, 200);
    assert.equal(expAcc[1].percentage, 20);
    assert.equal(expAcc[1].count, 1);

    // 3. income × category
    const incCat = computeFlowBreakdown(
      txs,
      'income',
      'category',
      'TWD',
      DEFAULT_EXCHANGE_RATES,
    );
    assert.deepEqual(
      incCat.map((item) => ({
        key: item.key,
        amount: item.amount,
        percentage: item.percentage,
        count: item.count,
      })),
      [
        { key: '收入', amount: 80000, percentage: 84.2, count: 2 },
        { key: '投資', amount: 15000, percentage: 15.8, count: 1 },
      ],
    );
    assert.equal(incCat[0].color, getCategoryMeta('收入').color);
    assert.equal(incCat[0].icon, getCategoryMeta('收入').icon);

    // 4. income × account
    const incAcc = computeFlowBreakdown(
      txs,
      'income',
      'account',
      'TWD',
      DEFAULT_EXCHANGE_RATES,
    );
    assert.deepEqual(
      incAcc.map((item) => ({
        key: item.key,
        amount: item.amount,
        percentage: item.percentage,
        count: item.count,
      })),
      [
        { key: '永豐銀行', amount: 80000, percentage: 84.2, count: 2 },
        { key: '玉山銀行', amount: 15000, percentage: 15.8, count: 1 },
      ],
    );
    assert.equal(incAcc[0].color, getAccountMeta('永豐銀行').color);
    assert.equal(incAcc[0].icon, getAccountMeta('永豐銀行').icon);
  });

  it('excludes 代墊款, 代墊回收, and reimbursementStatus-flagged entries from KPI, breakdown, and trend while keeping netWorth', () => {
    const txs: Transaction[] = [
      makeTx({ id: 1, date: '2026-11-20', category: '食', amount: -500 }),
      makeTx({ id: 2, date: '2026-11-20', category: '收入', amount: 2000 }),
      makeTx({ id: 3, date: '2026-11-20', category: '代墊款', amount: -1200, reimbursementStatus: 'pending' }),
      makeTx({ id: 4, date: '2026-11-20', category: '代墊回收', amount: 1200 }),
      makeTx({ id: 5, date: '2026-11-20', category: '食', amount: -300, reimbursementStatus: 'pending' }),
      makeTx({ id: 6, date: '2026-11-20', category: '食', amount: -200, reimbursementStatus: 'settled' }),
    ];

    const kpi = computeKPIStats(txs, 'TWD', DEFAULT_EXCHANGE_RATES);
    assert.equal(kpi.realIncome, 2000);
    assert.equal(kpi.realExpense, 500);
    assert.equal(kpi.netCashflow, 1500);
    assert.equal(kpi.netWorth, 1000);

    const expCat = computeFlowBreakdown(txs, 'expense', 'category', 'TWD', DEFAULT_EXCHANGE_RATES);
    assert.deepEqual(
      expCat.map((item) => ({ key: item.key, amount: item.amount })),
      [{ key: '食', amount: 500 }],
    );

    const incCat = computeFlowBreakdown(txs, 'income', 'category', 'TWD', DEFAULT_EXCHANGE_RATES);
    assert.deepEqual(
      incCat.map((item) => ({ key: item.key, amount: item.amount })),
      [{ key: '收入', amount: 2000 }],
    );

    const trend = computeTrendStats(txs, 'TWD', DEFAULT_EXCHANGE_RATES, 'day');
    assert.equal(trend.length, 1);
    assert.equal(trend[0].income, 2000);
    assert.equal(trend[0].expense, 500);
  });

  it('excludes 可報銷代墊 by default and respects custom excludedFlowCategories across KPI, breakdown, trend, budget, tag, project, and flow filter', () => {
    const txs: Transaction[] = [
      makeTx({ id: 1, date: '2026-11-20', category: '食', amount: -500, tags: ['日常'], projectId: 'p1' }),
      makeTx({ id: 2, date: '2026-11-20', category: '收入', amount: 2000 }),
      makeTx({ id: 3, date: '2026-11-20', category: '可報銷代墊', amount: -800, tags: ['出差'], projectId: 'p1' }),
      makeTx({ id: 4, date: '2026-11-20', category: '公司墊付', amount: -600, tags: ['出差'], projectId: 'p1' }),
      makeTx({ id: 5, date: '2026-11-20', category: '獎金退回', amount: 400 }),
    ];
    const customExcluded = ['初始資產', '內部轉帳', '代墊款', '代墊回收', '可報銷代墊', '公司墊付', '獎金退回'];

    const kpi = computeKPIStats(txs, 'TWD', DEFAULT_EXCHANGE_RATES, undefined, customExcluded);
    assert.equal(kpi.realIncome, 2000);
    assert.equal(kpi.realExpense, 500);
    assert.equal(kpi.netCashflow, 1500);
    assert.equal(kpi.netWorth, 500);

    const expCat = computeFlowBreakdown(txs, 'expense', 'category', 'TWD', DEFAULT_EXCHANGE_RATES, customExcluded);
    assert.deepEqual(expCat.map((item) => ({ key: item.key, amount: item.amount })), [{ key: '食', amount: 500 }]);

    const incCat = computeFlowBreakdown(txs, 'income', 'category', 'TWD', DEFAULT_EXCHANGE_RATES, customExcluded);
    assert.deepEqual(incCat.map((item) => ({ key: item.key, amount: item.amount })), [{ key: '收入', amount: 2000 }]);

    const trend = computeTrendStats(txs, 'TWD', DEFAULT_EXCHANGE_RATES, 'day', customExcluded);
    assert.equal(trend.length, 1);
    assert.equal(trend[0].income, 2000);
    assert.equal(trend[0].expense, 500);

    const budgetSummary = computeMonthlyBudgetSummary({
      transactions: txs,
      categories: ['食', '可報銷代墊', '公司墊付'],
      yearMonth: '2026-11',
      baseCurrency: 'TWD',
      exchangeRates: DEFAULT_EXCHANGE_RATES,
      todayStr: '2026-11-20',
      excludedFlowCategories: customExcluded,
    });
    assert.equal(budgetSummary.totalSpent, 500);
    assert.deepEqual(
      budgetSummary.unbudgetedCategories.map((c) => c.category),
      ['食'],
    );

    const tagStats = computeTagBreakdown(txs, 'TWD', DEFAULT_EXCHANGE_RATES, customExcluded);
    assert.deepEqual(tagStats.map((t) => ({ tag: t.tag, amount: t.amount })), [{ tag: '日常', amount: 500 }]);

    const projectStats = computeProjectBreakdown(
      txs,
      [{ id: 'p1', name: '專案一', color: '#047857' }],
      'TWD',
      DEFAULT_EXCHANGE_RATES,
      customExcluded,
    );
    assert.equal(projectStats[0].spent, 500);
    assert.equal(projectStats[0].count, 1);

    const baseFilters: FilterState = {
      year: 'ALL',
      month: 'ALL',
      date: '',
      account: 'ALL',
      category: 'ALL',
      currency: 'ALL',
      searchQuery: '',
    };
    const filteredExp = filterTransactions(txs, { ...baseFilters, flow: 'expense' }, customExcluded);
    assert.deepEqual(filteredExp.map((t) => t.id), [1]);
    const filteredInc = filterTransactions(txs, { ...baseFilters, flow: 'income' }, customExcluded);
    assert.deepEqual(filteredInc.map((t) => t.id), [2]);
  });

  it('converts multi-currency amounts accurately into baseCurrency and rounds percentages to 1 decimal', () => {
    const txs: Transaction[] = [
      // 10 USD = 320 TWD at DEFAULT_EXCHANGE_RATES (USD: 0.03125 -> 10 / 0.03125 = 320)
      makeTx({ id: 1, category: '食', account: '國泰世華', currency: 'USD', amount: -10 }),
      // 4650 JPY = 1000 TWD at DEFAULT_EXCHANGE_RATES (JPY: 4.65 -> 4650 / 4.65 = 1000)
      makeTx({ id: 2, category: '行', account: '現金', currency: 'JPY', amount: -4650 }),
      makeTx({ id: 3, category: '育樂', account: 'LINE Pay', currency: 'TWD', amount: -680 }),
    ];

    const stats = computeFlowBreakdown(txs, 'expense', 'category', 'TWD', DEFAULT_EXCHANGE_RATES);
    assert.equal(stats.length, 3);
    assert.equal(stats[0].key, '行');
    assert.equal(Math.round(stats[0].amount), 1000);
    assert.equal(stats[0].percentage, 50);

    assert.equal(stats[1].key, '育樂');
    assert.equal(stats[1].amount, 680);
    assert.equal(stats[1].percentage, 34);

    assert.equal(stats[2].key, '食');
    assert.equal(Math.round(stats[2].amount), 320);
    assert.equal(stats[2].percentage, 16);

    // 1/3 vs 2/3 -> 33.3% and 66.7%
    const ratioTxs: Transaction[] = [
      makeTx({ id: 10, category: '食', amount: -100 }),
      makeTx({ id: 11, category: '行', amount: -200 }),
    ];
    const ratioStats = computeFlowBreakdown(ratioTxs, 'expense', 'category', 'TWD');
    assert.equal(ratioStats[0].key, '行');
    assert.equal(ratioStats[0].percentage, 66.7);
    assert.equal(ratioStats[1].key, '食');
    assert.equal(ratioStats[1].percentage, 33.3);
  });

  it('handles blank keys with fallbacks, empty datasets, non-finite amounts, zeros, and float residuals', () => {
    // Empty input
    assert.deepEqual(computeFlowBreakdown([], 'expense', 'category'), []);
    assert.deepEqual(computeFlowBreakdown([], 'income', 'account'), []);

    const edgeTxs: Transaction[] = [
      makeTx({ id: 1, category: '   ', account: '   ', amount: -150 }),
      makeTx({ id: 2, category: '食', account: '現金', amount: 0 }),
      makeTx({ id: 3, category: '食', account: '現金', amount: -0 }),
      makeTx({ id: 4, category: '食', account: '現金', amount: Number.NaN }),
      makeTx({ id: 5, category: '食', account: '現金', amount: Number.POSITIVE_INFINITY }),
      makeTx({ id: 6, category: '食', account: '現金', amount: Number.NEGATIVE_INFINITY }),
      makeTx({ id: 7, category: '殘值分類', account: '殘值帳戶', amount: -1e-12 }),
      makeTx({ id: 8, category: '殘值收入', account: '殘值帳戶', amount: 1e-12 }),
      makeTx({ id: 9, category: '   ', account: '   ', amount: 250 }),
    ];

    const expCat = computeFlowBreakdown(edgeTxs, 'expense', 'category');
    assert.equal(expCat.length, 1);
    assert.equal(expCat[0].key, '未分類');
    assert.equal(expCat[0].amount, 150);
    assert.equal(expCat[0].percentage, 100);
    assert.equal(expCat[0].count, 1);

    const expAcc = computeFlowBreakdown(edgeTxs, 'expense', 'account');
    assert.equal(expAcc.length, 1);
    assert.equal(expAcc[0].key, '現金');
    assert.equal(expAcc[0].amount, 150);
    assert.equal(expAcc[0].percentage, 100);

    const incCat = computeFlowBreakdown(edgeTxs, 'income', 'category');
    assert.equal(incCat.length, 1);
    assert.equal(incCat[0].key, '未分類');
    assert.equal(incCat[0].amount, 250);
    assert.equal(incCat[0].percentage, 100);

    const incAcc = computeFlowBreakdown(edgeTxs, 'income', 'account');
    assert.equal(incAcc.length, 1);
    assert.equal(incAcc[0].key, '現金');
    assert.equal(incAcc[0].amount, 250);
    assert.equal(incAcc[0].percentage, 100);
  });
});

describe('buildAnalyticsDrilldownFilter', () => {
  it('maps all/year/month/day × category/account × expense/income and blank fallbacks', () => {
    assert.deepEqual(
      buildAnalyticsDrilldownFilter({
        timeMode: 'all',
        selectedTimeValue: 'ALL',
        flow: 'expense',
        dimension: 'category',
        key: '食',
      }),
      {
        year: 'ALL',
        month: 'ALL',
        date: '',
        account: 'ALL',
        category: '食',
        currency: 'ALL',
        searchQuery: '',
        flow: 'expense',
      },
    );

    assert.deepEqual(
      buildAnalyticsDrilldownFilter({
        timeMode: 'year',
        selectedTimeValue: '2026',
        flow: 'income',
        dimension: 'account',
        key: '永豐銀行',
      }),
      {
        year: '2026',
        month: 'ALL',
        date: '',
        account: '永豐銀行',
        category: 'ALL',
        currency: 'ALL',
        searchQuery: '',
        flow: 'income',
      },
    );

    assert.deepEqual(
      buildAnalyticsDrilldownFilter({
        timeMode: 'month',
        selectedTimeValue: '2026-11',
        flow: 'expense',
        dimension: 'account',
        key: '   ',
      }),
      {
        year: '2026',
        month: '11',
        date: '',
        account: '現金',
        category: 'ALL',
        currency: 'ALL',
        searchQuery: '',
        flow: 'expense',
      },
    );

    assert.deepEqual(
      buildAnalyticsDrilldownFilter({
        timeMode: 'day',
        selectedTimeValue: '2026-11-20',
        flow: 'income',
        dimension: 'category',
        key: '',
      }),
      {
        year: '2026',
        month: '11',
        date: '2026-11-20',
        account: 'ALL',
        category: '未分類',
        currency: 'ALL',
        searchQuery: '',
        flow: 'income',
      },
    );
  });
});

describe('deriveHomeTimeSelection', () => {
  it('derives day, month, year, and recent modes from FilterState', () => {
    assert.deepEqual(
      deriveHomeTimeSelection({ year: '2026', month: '11', date: '2026-11-20' }),
      { timeMode: 'day', selectedTimeValue: '2026-11-20' },
    );

    assert.deepEqual(
      deriveHomeTimeSelection({ year: '2026', month: '11', date: '' }),
      { timeMode: 'month', selectedTimeValue: '2026-11' },
    );

    assert.deepEqual(
      deriveHomeTimeSelection({ year: '2026', month: 'ALL', date: '' }),
      { timeMode: 'year', selectedTimeValue: '2026' },
    );

    assert.deepEqual(
      deriveHomeTimeSelection({ year: 'ALL', month: 'ALL', date: '' }),
      { timeMode: 'recent', selectedTimeValue: 'RECENT' },
    );
  });
});

describe('filterTransactions flow & blank fallback normalization', () => {
  const baseFilters: FilterState = {
    year: 'ALL',
    month: 'ALL',
    date: '',
    account: 'ALL',
    category: 'ALL',
    currency: 'ALL',
    searchQuery: '',
    flow: 'ALL',
  };

  it('excludes reimbursements from expense/income flow filters while keeping ALL intact and excluding zeros', () => {
    const txs: Transaction[] = [
      makeTx({ id: 1, category: '食', amount: -200 }),
      makeTx({ id: 2, category: '內部轉帳', amount: -5000 }),
      makeTx({ id: 3, category: '代墊款', amount: -1200, reimbursementStatus: 'pending' }),
      makeTx({ id: 4, category: '初始資產', amount: 100000 }),
      makeTx({ id: 5, category: '收入', amount: 60000 }),
      makeTx({ id: 6, category: '內部轉帳', amount: 5000 }),
      makeTx({ id: 7, category: '食', amount: 0 }),
      makeTx({ id: 8, category: '食', amount: Number.NaN }),
      makeTx({ id: 9, category: '代墊回收', amount: 1200 }),
      makeTx({ id: 10, category: '食', amount: -350, reimbursementStatus: 'pending' }),
    ];

    const expenses = filterTransactions(txs, { ...baseFilters, flow: 'expense' });
    assert.deepEqual(
      expenses.map((tx) => tx.id),
      [2, 1],
    );

    const incomes = filterTransactions(txs, { ...baseFilters, flow: 'income' });
    assert.deepEqual(
      incomes.map((tx) => tx.id),
      [6, 5, 4],
    );

    const all = filterTransactions(txs, { ...baseFilters, flow: 'ALL' });
    assert.equal(all.length, 10);
  });

  it('matches trimmed account and normalizes blank category to 未分類 when filtering', () => {
    const txs: Transaction[] = [
      makeTx({ id: 1, account: '   ', category: '   ', amount: -100 }),
      makeTx({ id: 2, account: ' 現金 ', category: '未分類', amount: -200 }),
      makeTx({ id: 3, account: '玉山銀行', category: '食', amount: -300 }),
    ];

    const byCash = filterTransactions(txs, { ...baseFilters, account: '現金' });
    assert.deepEqual(
      byCash.map((tx) => tx.id),
      [2],
    );

    const byUncategorized = filterTransactions(txs, { ...baseFilters, category: '未分類' });
    assert.deepEqual(
      byUncategorized.map((tx) => tx.id),
      [2, 1],
    );
  });
});
