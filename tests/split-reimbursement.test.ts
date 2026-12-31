import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ApiService } from '../src/services/apiService';
import { DEFAULT_SETTINGS, Database } from '../src/services/database';
import { DEFAULT_FILTERS, useLedgerStore } from '../src/store/useLedgerStore';
import { ProjectLedger, RecurringRule, Transaction } from '../src/types/ledger';
import { computeAccountStats, computeKPIStats, groupTransactionsByDate } from '../src/utils/analytics';
import { groupTransactionsForDisplay } from '../src/utils/splitGroupDisplay';
import { DEFAULT_EXCHANGE_RATES } from '../src/utils/currency';
import { computeMonthlyBudgetSummary } from '../src/utils/budget';
import {
  buildReimbursementSettlementInput,
  buildSplitTransactionInputs,
  computeProjectBreakdown,
  computeTagBreakdown,
  normalizeTags,
  validateSplitItems,
} from '../src/utils/reimbursement';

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

describe('normalizeTags & split validation', () => {
  it('trims, strips leading #, dedupes, and clips tags to 20 chars', () => {
    const longTag = 'abcdefghij1234567890EXTRA';
    assert.deepEqual(
      normalizeTags(['  #日本旅遊 ', '##日本旅遊', '', '  ', longTag, '東京', 123]),
      ['日本旅遊', 'abcdefghij1234567890', '東京'],
    );
    assert.deepEqual(normalizeTags('#聚餐, 好友  #聚餐'), ['聚餐', '好友']);
  });

  it('validates balanced vs mismatched splits and requires >= 2 positive lines', () => {
    assert.equal(
      validateSplitItems(1000, [{ category: '食', amount: 1000 }]).valid,
      false,
    );
    assert.equal(
      validateSplitItems(1000, [
        { category: '食', amount: 600 },
        { category: '代墊款', amount: -400 },
      ]).valid,
      false,
    );
    const mismatch = validateSplitItems(1000, [
      { category: '食', amount: 600 },
      { category: '代墊款', amount: 350 },
    ]);
    assert.equal(mismatch.valid, false);
    assert.equal(mismatch.sum, 950);
    assert.equal(mismatch.diff, 50);

    const balanced = validateSplitItems(1000, [
      { category: '食', amount: 600 },
      { category: '代墊款', amount: 399.995 },
    ]);
    assert.equal(balanced.valid, true);
  });

  it('builds split transaction inputs with shared splitGroupId, pending reimbursement, tags, and projectId', () => {
    const inputs = buildSplitTransactionInputs({
      base: {
        date: '2026-05-01',
        time: '19:30',
        account: 'LINE Pay',
        name: '居酒屋聚餐',
        currency: 'TWD',
        note: '週末聚餐',
        tags: ['#聚餐'],
        projectId: 'proj-tokyo',
      },
      totalAmount: 1500,
      items: [
        { category: '食', amount: 500, note: '自己的部分', tags: ['自付'] },
        { category: '代墊款', amount: 1000, note: '代墊小明' },
      ],
    });

    assert.equal(inputs.length, 2);
    assert.ok(inputs[0].splitGroupId);
    assert.equal(inputs[0].splitGroupId, inputs[1].splitGroupId);
    assert.equal(inputs[0].amount, -500);
    assert.equal(inputs[0].reimbursementStatus, undefined);
    assert.deepEqual(inputs[0].tags, ['聚餐', '自付']);
    assert.equal(inputs[0].projectId, 'proj-tokyo');
    assert.equal(inputs[1].amount, -1000);
    assert.equal(inputs[1].reimbursementStatus, 'pending');
    assert.deepEqual(inputs[1].tags, ['聚餐']);
    assert.equal(inputs[1].projectId, 'proj-tokyo');

    const customReimb = buildSplitTransactionInputs({
      base: {
        account: '現金',
        name: '團購咖啡豆',
        currency: 'TWD',
      },
      totalAmount: 600,
      items: [
        { category: '食', amount: 300 },
        { category: '食', amount: 300, isReimbursement: true },
      ],
      splitGroupId: 'grp-fixed',
    });
    assert.equal(customReimb[0].splitGroupId, 'grp-fixed');
    assert.equal(customReimb[1].splitGroupId, 'grp-fixed');
    assert.equal(customReimb[1].reimbursementStatus, 'pending');
  });
});

describe('reimbursement settlement & tag/project breakdowns', () => {
  it('builds paired positive 可報銷/代墊費用 settlement input preserving projectId, tags, and cross-account note', () => {
    const original: Transaction = {
      id: 42,
      date: '2026-05-01',
      time: '19:30',
      account: 'LINE Pay',
      name: '代墊高鐵票',
      category: '可報銷/代墊費用',
      currency: 'TWD',
      amount: -1490,
      note: '帮阿華墊付',
      tags: ['出差', '代墊'],
      projectId: 'proj-trip',
      reimbursementStatus: 'pending',
    };

    const settlement = buildReimbursementSettlementInput(original, {
      date: '2026-05-03',
      time: '10:00',
      account: '永豐銀行',
    });

    assert.equal(settlement.amount, 1490);
    assert.equal(settlement.category, '可報銷/代墊費用');
    assert.equal(settlement.account, '永豐銀行');
    assert.equal(settlement.date, '2026-05-03');
    assert.equal(settlement.time, '10:00');
    assert.ok(settlement.name.includes('代墊高鐵票'));
    assert.ok((settlement.note ?? '').includes('LINE Pay'));
    assert.ok((settlement.note ?? '').includes('永豐銀行'));
    assert.deepEqual(settlement.tags, ['出差', '代墊']);
    assert.equal(settlement.projectId, 'proj-trip');
  });

  it('tracks cross-account cash advance -> LINE Pay repayment with neutral KPI and net worth', () => {
    const advance: Transaction = {
      id: 101,
      date: '2026-05-10',
      time: '12:00',
      account: '現金',
      name: '幫朋友代墊便當',
      category: '可報銷/代墊費用',
      currency: 'TWD',
      amount: -500,
      note: '',
      reimbursementStatus: 'pending',
    };
    const settlementInput = buildReimbursementSettlementInput(advance, {
      date: '2026-05-11',
      time: '18:00',
      account: 'LINE Pay',
    });
    const repayment: Transaction = {
      ...settlementInput,
      id: 102,
      date: '2026-05-11',
      time: '18:00',
      note: settlementInput.note ?? '',
    };
    const txs: Transaction[] = [{ ...advance, reimbursementStatus: 'settled' }, repayment];

    assert.equal(repayment.category, '可報銷/代墊費用');
    assert.equal(repayment.account, 'LINE Pay');
    assert.equal(repayment.amount, 500);
    assert.ok(repayment.note.includes('現金'));
    assert.ok(repayment.note.includes('LINE Pay'));

    const accStats = computeAccountStats(txs, ['現金', 'LINE Pay'], 'TWD', DEFAULT_EXCHANGE_RATES);
    const cash = accStats.find((a) => a.account === '現金');
    const linePay = accStats.find((a) => a.account === 'LINE Pay');
    assert.equal(cash?.balance, -500);
    assert.equal(linePay?.balance, 500);

    const kpi = computeKPIStats(txs, 'TWD', DEFAULT_EXCHANGE_RATES);
    assert.equal(kpi.realIncome, 0);
    assert.equal(kpi.realExpense, 0);
    assert.equal(kpi.netCashflow, 0);
    assert.equal(kpi.netWorth, 0);
  });

  it('computes tag and project breakdowns excluding non-expense categories', () => {
    const projects: ProjectLedger[] = [
      { id: 'proj-jp', name: '東京自由行', color: '#38BDF8', budgetLimit: 50000 },
      { id: 'proj-empty', name: '備用專案', color: '#A78BFA' },
    ];
    const txs: Transaction[] = [
      {
        id: 1,
        date: '2026-05-01',
        time: '12:00',
        account: '現金',
        name: '拉麵',
        category: '食',
        currency: 'TWD',
        amount: -300,
        note: '',
        tags: ['東京', '美食'],
        projectId: 'proj-jp',
      },
      {
        id: 2,
        date: '2026-05-01',
        time: '18:00',
        account: '現金',
        name: '燒肉',
        category: '食',
        currency: 'TWD',
        amount: -700,
        note: '',
        tags: ['東京'],
        projectId: 'proj-jp',
      },
      {
        id: 3,
        date: '2026-05-01',
        time: '19:00',
        account: '現金',
        name: '代墊伴手禮',
        category: '代墊款',
        currency: 'TWD',
        amount: -2000,
        note: '',
        tags: ['東京'],
        projectId: 'proj-jp',
        reimbursementStatus: 'pending',
      },
      {
        id: 4,
        date: '2026-05-02',
        time: '09:00',
        account: '永豐銀行',
        name: '內部轉帳',
        category: '內部轉帳',
        currency: 'TWD',
        amount: -5000,
        note: '',
        tags: ['東京'],
        projectId: 'proj-jp',
      },
      {
        id: 5,
        date: '2026-05-02',
        time: '10:00',
        account: '永豐銀行',
        name: '代墊回收',
        category: '代墊回收',
        currency: 'TWD',
        amount: 2000,
        note: '',
        tags: ['東京'],
        projectId: 'proj-jp',
      },
      {
        id: 6,
        date: '2026-05-02',
        time: '11:00',
        account: '永豐銀行',
        name: '薪水',
        category: '收入',
        currency: 'TWD',
        amount: 50000,
        note: '',
        tags: ['薪資'],
        projectId: 'proj-jp',
      },
      {
        id: 7,
        date: '2026-05-02',
        time: '12:00',
        account: '永豐銀行',
        name: '期初',
        category: '初始資產',
        currency: 'TWD',
        amount: -1000,
        note: '',
        tags: ['東京'],
        projectId: 'proj-jp',
      },
      {
        id: 8,
        date: '2026-05-03',
        time: '12:00',
        account: '永豐銀行',
        name: '幫朋友墊便當',
        category: '食',
        currency: 'TWD',
        amount: -450,
        note: '',
        tags: ['東京'],
        projectId: 'proj-jp',
        reimbursementStatus: 'pending',
      },
    ];

    const tagStats = computeTagBreakdown(txs, 'TWD', DEFAULT_EXCHANGE_RATES);
    assert.equal(tagStats.length, 2);
    assert.equal(tagStats[0].tag, '東京');
    assert.equal(tagStats[0].amount, 1000);
    assert.equal(tagStats[0].count, 2);
    assert.equal(tagStats[1].tag, '美食');
    assert.equal(tagStats[1].amount, 300);
    assert.equal(tagStats[1].count, 1);

    const projectStats = computeProjectBreakdown(txs, projects, 'TWD', DEFAULT_EXCHANGE_RATES);
    assert.equal(projectStats.length, 2);
    assert.equal(projectStats[0].projectId, 'proj-jp');
    assert.equal(projectStats[0].spent, 1000);
    assert.equal(projectStats[0].count, 2);
    assert.equal(projectStats[0].budgetLimit, 50000);
    assert.equal(projectStats[1].projectId, 'proj-empty');
    assert.equal(projectStats[1].spent, 0);
    assert.equal(projectStats[1].count, 0);

    const budgetSummary = computeMonthlyBudgetSummary({
      transactions: txs,
      categories: ['食', '行', '代墊款', '代墊回收'],
      budgetConfig: {
        currency: 'TWD',
        warningThresholdPercent: 80,
        categoryDefaults: { 食: 5000 },
      },
      yearMonth: '2026-05',
      baseCurrency: 'TWD',
      exchangeRates: DEFAULT_EXCHANGE_RATES,
      todayStr: '2026-05-15',
    });
    assert.equal(budgetSummary.totalSpent, 1000);
  });
});

describe('Database round-trip, Store filters & settleReimbursement end-to-end', () => {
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

  it('round-trips extended transaction fields and projects/recurringRules through Database & ApiService', async () => {
    const project: ProjectLedger = {
      id: 'proj-1',
      name: '裝潢專案',
      color: '#10B981',
      budgetLimit: 100000,
      currency: 'TWD',
    };
    const rule: RecurringRule = {
      id: 'rule-1',
      name: '管理費',
      amount: -2500,
      currency: 'TWD',
      account: '永豐銀行',
      category: '住',
      frequency: 'monthly',
      dayOfCycle: 1,
      mode: 'auto_post',
      completedInstallments: 0,
      nextDueDate: '2026-06-01',
      paused: false,
      tags: ['房屋'],
      projectId: 'proj-1',
    };

    await Database.saveSettings({
      projects: [project],
      recurringRules: [rule],
    });
    const loadedSettings = await Database.getSettings();
    assert.deepEqual(loadedSettings.projects, [project]);
    assert.deepEqual(loadedSettings.recurringRules, [rule]);

    const addRes = await Database.addTransaction({
      date: '2026-05-10',
      time: '14:00',
      account: 'LINE Pay',
      name: '燈具採購',
      category: '住',
      currency: 'TWD',
      amount: -3200,
      note: '客廳吊燈',
      tags: ['#裝潢', '客廳'],
      projectId: 'proj-1',
      splitGroupId: 'grp-abc',
      reimbursementStatus: 'pending',
      invoiceNo: 'AB-12345678',
      recurringRuleId: 'rule-1',
      recurringDueDate: '2026-05-01',
    });
    assert.equal(addRes.success, true);

    const txs = await Database.getTransactions();
    const saved = txs.find((t) => t.id === addRes.id);
    assert.ok(saved);
    assert.deepEqual(saved.tags, ['裝潢', '客廳']);
    assert.equal(saved.projectId, 'proj-1');
    assert.equal(saved.splitGroupId, 'grp-abc');
    assert.equal(saved.reimbursementStatus, 'pending');
    assert.equal(saved.invoiceNo, 'AB-12345678');
    assert.equal(saved.recurringRuleId, 'rule-1');
    assert.equal(saved.recurringDueDate, '2026-05-01');

    // CSV export includes extended columns when any row uses extended fields
    const csv = await ApiService.exportTransactionsCSV([saved]);
    const lines = csv.replace(/^\uFEFF/, '').split('\n');
    assert.ok(lines[0].includes('標籤'));
    assert.ok(lines[1].includes('裝潢|客廳'));
    assert.ok(lines[1].includes('AB-12345678'));
  });

  it('filters by tag, projectId, reimbursementOnly and executes settleReimbursement end-to-end', async () => {
    await useLedgerStore.getState().initialize();

    await useLedgerStore.getState().saveProjects([
      { id: 'proj-trip', name: '京都行', color: '#F59E0B' },
    ]);
    assert.equal(useLedgerStore.getState().settings.projects?.[0].name, '京都行');

    const splitInputs = buildSplitTransactionInputs({
      base: {
        date: '2026-05-20',
        time: '20:00',
        account: 'LINE Pay',
        name: '懷石料理',
        currency: 'TWD',
        tags: ['京都', '聚餐'],
        projectId: 'proj-trip',
      },
      totalAmount: 3000,
      items: [
        { category: '食', amount: 1500 },
        { category: '代墊款', amount: 1500 },
      ],
    });
    await useLedgerStore.getState().batchAddTransactions(splitInputs);

    // Filter by tag
    useLedgerStore.getState().setFilter({ tag: '#京都' });
    assert.equal(useLedgerStore.getState().filteredTransactions.length, 2);

    // Filter by projectId
    useLedgerStore.getState().setFilter({ tag: undefined, projectId: 'proj-trip' });
    assert.equal(useLedgerStore.getState().filteredTransactions.length, 2);

    // Filter reimbursementOnly
    useLedgerStore.getState().setFilter({ reimbursementOnly: true });
    assert.equal(useLedgerStore.getState().filteredTransactions.length, 1);
    const pendingTx = useLedgerStore.getState().filteredTransactions[0];
    assert.equal(pendingTx.reimbursementStatus, 'pending');

    // Settle reimbursement end-to-end
    const settleRes = await useLedgerStore.getState().settleReimbursement(pendingTx.id, '永豐銀行');
    assert.equal(settleRes.success, true);

    // No pending reimbursements left
    assert.equal(useLedgerStore.getState().filteredTransactions.length, 0);

    const updatedOriginal = useLedgerStore
      .getState()
      .transactions.find((t) => t.id === pendingTx.id);
    assert.equal(updatedOriginal?.reimbursementStatus, 'settled');

    const settlementTx = useLedgerStore
      .getState()
      .transactions.find((t) => t.id === settleRes.id);
    assert.ok(settlementTx);
    assert.equal(settlementTx.category, '可報銷/代墊費用');
    assert.equal(settlementTx.account, '永豐銀行');
    assert.equal(settlementTx.amount, 1500);
    assert.equal(settlementTx.projectId, 'proj-trip');
    assert.deepEqual(settlementTx.tags, ['京都', '聚餐']);
  });
});

describe('groupTransactionsForDisplay (collapsible split groups)', () => {
  it('folds >=2 items with same splitGroupId into one expandable group row and keeps single items unwrapped', () => {
    const txs: Transaction[] = [
      {
        id: 1,
        date: '2026-12-19',
        time: '21:47',
        account: '現金',
        name: '天龍牌EVA輕量前開式速乾風雨衣-灰2XL',
        category: '衣',
        currency: 'TWD',
        amount: -399,
        note: '寶雅國際股份有限公司霧峰中正二分公司 GU41524367',
        splitGroupId: 'split_poya',
        invoiceNo: 'GU41524367',
      },
      {
        id: 2,
        date: '2026-12-19',
        time: '21:47',
        account: '現金',
        name: '莫蘭迪純棉浴巾-藍65*138cm',
        category: '可報銷/代墊費用',
        currency: 'TWD',
        amount: -199,
        note: '寶雅國際股份有限公司霧峰中正二分公司 GU41524367',
        splitGroupId: 'split_poya',
        reimbursementStatus: 'pending',
        invoiceNo: 'GU41524367',
      },
      {
        id: 3,
        date: '2026-12-19',
        time: '21:47',
        account: '現金',
        name: '統一藥品DIY自我檢測驗孕試紙',
        category: '可報銷/代墊費用',
        currency: 'TWD',
        amount: -138,
        note: '寶雅國際股份有限公司霧峰中正二分公司 GU41524367',
        splitGroupId: 'split_poya',
        reimbursementStatus: 'pending',
        invoiceNo: 'GU41524367',
      },
      {
        id: 4,
        date: '2026-12-19',
        time: '12:00',
        account: '現金',
        name: '單筆午餐',
        category: '食',
        currency: 'TWD',
        amount: -120,
        note: '',
        splitGroupId: 'solo_group_after_filter',
      },
    ];

    const displaySections = groupTransactionsForDisplay(
      groupTransactionsByDate(txs),
      'TWD',
      DEFAULT_EXCHANGE_RATES,
    );
    assert.equal(displaySections.length, 1);
    const rows = displaySections[0].data;
    assert.equal(rows.length, 2);

    const groupRow = rows[0];
    assert.equal(groupRow.kind, 'splitGroup');
    if (groupRow.kind === 'splitGroup') {
      assert.equal(groupRow.totalAmount, -736);
      assert.equal(groupRow.items.length, 3);
      assert.equal(groupRow.pendingCount, 2);
      assert.deepEqual(
        [...groupRow.categories].sort(),
        ['衣', '可報銷/代墊費用'].sort(),
      );
      assert.equal(groupRow.account, '現金');
      assert.ok(groupRow.title.includes('寶雅國際股份有限公司霧峰中正二分公司'));
      assert.ok(groupRow.sharedNote.includes('GU41524367'));
    }

    const soloRow = rows[1];
    assert.equal(soloRow.kind, 'single');
    if (soloRow.kind === 'single') {
      assert.equal(soloRow.transaction.id, 4);
    }
  });
});
