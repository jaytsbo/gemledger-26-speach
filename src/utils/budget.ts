import { getCategoryMeta } from '../theme/colors';
import {
  BudgetAlertPayload,
  BudgetConfig,
  BudgetStatus,
  CurrencyCode,
  ExchangeRates,
  Transaction,
  TransactionInput,
} from '../types/ledger';
import { isExcludedFlowTransaction } from './analytics';
import { convertCurrency, normalizeCurrencyCode } from './currency';
import { getLocalDateStr } from './dateTime';

export const DEFAULT_BUDGET_WARNING_THRESHOLD = 80;

export const EXCLUDED_BUDGET_CATEGORIES = new Set([
  '初始資產',
  '內部轉帳',
  '可報銷/代墊費用',
  '代墊款',
  '代墊回收',
  '可報銷代墊',
  '收入',
]);

export interface MonthTimePace {
  isCurrentMonth: boolean;
  isPastMonth: boolean;
  daysInMonth: number;
  daysElapsed: number;
  remainingDays: number;
  pacePct: number | null;
}

export interface CategoryBudgetItem {
  category: string;
  spent: number;
  limit: number;
  remaining: number;
  percentage: number;
  status: BudgetStatus;
  isOverride: boolean;
  dailySafeSpend: number;
  paceDeltaPct: number | null;
  color: string;
  icon: string;
}

export interface UnbudgetedCategoryItem {
  category: string;
  spent: number;
  color: string;
  icon: string;
}

export interface MonthlyBudgetSummary {
  yearMonth: string;
  currency: CurrencyCode;
  hasAnyBudget: boolean;
  hasCustomTotalCap: boolean;
  isTotalCapOverride: boolean;
  totalCap: number;
  allocatedTotal: number;
  totalSpent: number;
  unbudgetedSpent: number;
  totalRemaining: number;
  totalPct: number;
  totalStatus: BudgetStatus;
  dailySafeSpend: number;
  totalPaceDeltaPct: number | null;
  warningThresholdPercent: number;
  pace: MonthTimePace;
  budgetedCategories: CategoryBudgetItem[];
  unbudgetedCategories: UnbudgetedCategoryItem[];
}

export interface ComputeMonthlyBudgetSummaryParams {
  transactions: Transaction[];
  categories: string[];
  budgetConfig?: BudgetConfig;
  yearMonth: string;
  baseCurrency: CurrencyCode;
  exchangeRates?: ExchangeRates | Record<string, number>;
  todayStr?: string;
  excludedFlowCategories?: readonly string[];
}

export interface EvaluateBudgetAlertsParams {
  transactions: Transaction[];
  addedOrUpdatedTxs: Array<Transaction | TransactionInput>;
  budgetConfig?: BudgetConfig;
  baseCurrency: CurrencyCode;
  exchangeRates?: ExchangeRates | Record<string, number>;
}

const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function isValidYearMonth(ym: string): boolean {
  return YEAR_MONTH_RE.test(ym);
}

function clampWarningThreshold(raw: unknown): number {
  if (typeof raw === 'boolean' || raw === null || raw === undefined || raw === '') {
    return DEFAULT_BUDGET_WARNING_THRESHOLD;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return DEFAULT_BUDGET_WARNING_THRESHOLD;
  }
  return Math.min(99, Math.max(50, num));
}

function sanitizePositiveLimit(raw: unknown): number | null {
  if (typeof raw === 'boolean' || raw === null || raw === undefined || raw === '') {
    return null;
  }
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function cleanFloatResidual(val: number, threshold = 1e-6): number {
  if (!Number.isFinite(val)) return 0;
  return Math.abs(val) < threshold || Object.is(val, -0) ? 0 : val;
}

function computeStatus(spent: number, limit: number, warningThresholdPercent: number): BudgetStatus {
  if (limit <= 0) return 'safe';
  if (spent > limit + 1e-6) return 'over';
  const pct = (spent / limit) * 100;
  if (pct >= warningThresholdPercent) return 'warning';
  return 'safe';
}

export function isBudgetEligibleCategory(
  category: string,
  excludedFlowCategories?: readonly string[] | ReadonlySet<string>,
): boolean {
  const clean = (category || '').trim();
  if (!clean) return false;
  if (EXCLUDED_BUDGET_CATEGORIES.has(clean)) return false;
  if (excludedFlowCategories instanceof Set) {
    if (excludedFlowCategories.has(clean)) return false;
  } else if (Array.isArray(excludedFlowCategories)) {
    if (excludedFlowCategories.some((c) => (c || '').trim() === clean)) return false;
  }
  return true;
}

export function createEmptyBudgetConfig(currency: CurrencyCode): BudgetConfig {
  const safeCurrency = normalizeCurrencyCode(currency, 'TWD') as CurrencyCode;
  return {
    currency: safeCurrency,
    warningThresholdPercent: DEFAULT_BUDGET_WARNING_THRESHOLD,
    totalCapDefault: null,
    totalCapOverrides: {},
    categoryDefaults: {},
    monthlyOverrides: {},
  };
}

export function sanitizeBudgetConfig(
  raw: unknown,
  fallbackCurrency: CurrencyCode,
): BudgetConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const safeFallback = normalizeCurrencyCode(fallbackCurrency, 'TWD') as CurrencyCode;
  const currency = normalizeCurrencyCode(obj.currency, safeFallback) as CurrencyCode;
  const warningThresholdPercent = clampWarningThreshold(obj.warningThresholdPercent);
  const totalCapDefault = sanitizePositiveLimit(obj.totalCapDefault);

  const totalCapOverrides: Record<string, number> = {};
  if (
    obj.totalCapOverrides &&
    typeof obj.totalCapOverrides === 'object' &&
    !Array.isArray(obj.totalCapOverrides)
  ) {
    for (const [rawYm, rawVal] of Object.entries(obj.totalCapOverrides)) {
      const ym = rawYm.trim();
      const limit = sanitizePositiveLimit(rawVal);
      if (isValidYearMonth(ym) && limit !== null) {
        totalCapOverrides[ym] = limit;
      }
    }
  }

  const categoryDefaults: Record<string, number> = {};
  if (
    obj.categoryDefaults &&
    typeof obj.categoryDefaults === 'object' &&
    !Array.isArray(obj.categoryDefaults)
  ) {
    for (const [rawCat, rawVal] of Object.entries(obj.categoryDefaults)) {
      const cat = rawCat.trim();
      const limit = sanitizePositiveLimit(rawVal);
      if (isBudgetEligibleCategory(cat) && limit !== null) {
        categoryDefaults[cat] = limit;
      }
    }
  }

  const monthlyOverrides: Record<string, Record<string, number>> = {};
  if (
    obj.monthlyOverrides &&
    typeof obj.monthlyOverrides === 'object' &&
    !Array.isArray(obj.monthlyOverrides)
  ) {
    for (const [rawYm, rawMonthMap] of Object.entries(obj.monthlyOverrides)) {
      const ym = rawYm.trim();
      if (
        !isValidYearMonth(ym) ||
        !rawMonthMap ||
        typeof rawMonthMap !== 'object' ||
        Array.isArray(rawMonthMap)
      ) {
        continue;
      }
      const cleanMonthMap: Record<string, number> = {};
      for (const [rawCat, rawVal] of Object.entries(rawMonthMap)) {
        const cat = rawCat.trim();
        const limit = sanitizePositiveLimit(rawVal);
        if (isBudgetEligibleCategory(cat) && limit !== null) {
          cleanMonthMap[cat] = limit;
        }
      }
      if (Object.keys(cleanMonthMap).length > 0) {
        monthlyOverrides[ym] = cleanMonthMap;
      }
    }
  }

  return {
    currency,
    warningThresholdPercent,
    totalCapDefault,
    totalCapOverrides,
    categoryDefaults,
    monthlyOverrides,
  };
}

export function getDaysInMonth(yearMonth: string): number {
  const ym = (yearMonth || '').trim();
  if (!isValidYearMonth(ym)) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  }
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  return new Date(year, month, 0).getDate();
}

export function computeMonthTimePace(yearMonth: string, todayStr?: string): MonthTimePace {
  const ym = (yearMonth || '').trim();
  const daysInMonth = getDaysInMonth(ym);
  const cleanToday =
    typeof todayStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayStr.trim())
      ? todayStr.trim()
      : getLocalDateStr();
  const todayYm = cleanToday.slice(0, 7);

  if (ym === todayYm) {
    const dayNum = Number(cleanToday.slice(8, 10));
    const daysElapsed = Math.min(daysInMonth, Math.max(1, Number.isFinite(dayNum) ? dayNum : 1));
    const remainingDays = Math.max(1, daysInMonth - daysElapsed + 1);
    const pacePct = Math.round((daysElapsed / daysInMonth) * 100);
    return {
      isCurrentMonth: true,
      isPastMonth: false,
      daysInMonth,
      daysElapsed,
      remainingDays,
      pacePct,
    };
  }

  if (ym < todayYm) {
    const daysElapsed = daysInMonth;
    const remainingDays = Math.max(1, daysInMonth - daysElapsed + 1);
    return {
      isCurrentMonth: false,
      isPastMonth: true,
      daysInMonth,
      daysElapsed,
      remainingDays,
      pacePct: null,
    };
  }

  // Future month
  return {
    isCurrentMonth: false,
    isPastMonth: false,
    daysInMonth,
    daysElapsed: 0,
    remainingDays: daysInMonth,
    pacePct: null,
  };
}

export function getEffectiveCategoryBudget(
  budgetConfig: BudgetConfig | undefined,
  yearMonth: string,
  category: string,
): { limit: number | null; isOverride: boolean; defaultLimit: number | null } {
  const cat = (category || '').trim();
  if (!budgetConfig || !isBudgetEligibleCategory(cat)) {
    return { limit: null, isOverride: false, defaultLimit: null };
  }
  const defaultLimit = sanitizePositiveLimit(budgetConfig.categoryDefaults?.[cat]);
  const overrideLimit = sanitizePositiveLimit(budgetConfig.monthlyOverrides?.[yearMonth]?.[cat]);
  if (overrideLimit !== null) {
    return { limit: overrideLimit, isOverride: true, defaultLimit };
  }
  return { limit: defaultLimit, isOverride: false, defaultLimit };
}

export function getEffectiveTotalCap(
  budgetConfig: BudgetConfig | undefined,
  yearMonth: string,
): { limit: number | null; isOverride: boolean; defaultLimit: number | null } {
  if (!budgetConfig) {
    return { limit: null, isOverride: false, defaultLimit: null };
  }
  const defaultLimit = sanitizePositiveLimit(budgetConfig.totalCapDefault);
  const overrideLimit = sanitizePositiveLimit(budgetConfig.totalCapOverrides?.[yearMonth]);
  if (overrideLimit !== null) {
    return { limit: overrideLimit, isOverride: true, defaultLimit };
  }
  return { limit: defaultLimit, isOverride: false, defaultLimit };
}

export function computeMonthlyBudgetSummary({
  transactions,
  categories,
  budgetConfig,
  yearMonth,
  baseCurrency,
  exchangeRates,
  todayStr,
  excludedFlowCategories,
}: ComputeMonthlyBudgetSummaryParams): MonthlyBudgetSummary {
  const ym = (yearMonth || '').trim();
  const safeBaseCurrency = normalizeCurrencyCode(baseCurrency, 'TWD') as CurrencyCode;
  const budgetCurrency = normalizeCurrencyCode(
    budgetConfig?.currency,
    safeBaseCurrency,
  ) as CurrencyCode;
  const warningThresholdPercent = clampWarningThreshold(budgetConfig?.warningThresholdPercent);
  const pace = computeMonthTimePace(ym, todayStr);

  // Aggregate expenses per eligible category for the target month in baseCurrency
  const spentByCategory = new Map<string, number>();
  for (const tx of transactions) {
    const txDate = (tx.date || '').trim();
    if (txDate.slice(0, 7) !== ym) continue;
    const rawAmt = Number(tx.amount);
    if (!Number.isFinite(rawAmt) || rawAmt >= 0) continue;
    const cat = (tx.category || '').trim();
    if (!isBudgetEligibleCategory(cat, excludedFlowCategories)) continue;
    if (isExcludedFlowTransaction(tx, excludedFlowCategories)) continue;
    const convertedExpense = Math.abs(
      convertCurrency(rawAmt, tx.currency, safeBaseCurrency, exchangeRates),
    );
    spentByCategory.set(cat, (spentByCategory.get(cat) ?? 0) + convertedExpense);
  }

  // Collect all eligible categories from settings, budget config, and monthly spending
  const allEligibleSet = new Set<string>();
  for (const rawCat of categories) {
    const cat = (rawCat || '').trim();
    if (isBudgetEligibleCategory(cat, excludedFlowCategories)) allEligibleSet.add(cat);
  }
  if (budgetConfig?.categoryDefaults) {
    for (const rawCat of Object.keys(budgetConfig.categoryDefaults)) {
      const cat = rawCat.trim();
      if (isBudgetEligibleCategory(cat, excludedFlowCategories)) allEligibleSet.add(cat);
    }
  }
  const monthOverrides = budgetConfig?.monthlyOverrides?.[ym];
  if (monthOverrides) {
    for (const rawCat of Object.keys(monthOverrides)) {
      const cat = rawCat.trim();
      if (isBudgetEligibleCategory(cat, excludedFlowCategories)) allEligibleSet.add(cat);
    }
  }
  for (const cat of spentByCategory.keys()) {
    allEligibleSet.add(cat);
  }

  const budgetedCategories: CategoryBudgetItem[] = [];
  const unbudgetedCategories: UnbudgetedCategoryItem[] = [];
  let allocatedTotal = 0;
  let totalSpent = 0;
  let unbudgetedSpent = 0;

  for (const category of allEligibleSet) {
    const spent = cleanFloatResidual(spentByCategory.get(category) ?? 0);
    totalSpent += spent;

    const effective = getEffectiveCategoryBudget(budgetConfig, ym, category);
    const meta = getCategoryMeta(category);

    if (effective.limit !== null) {
      const limitInBase = cleanFloatResidual(
        convertCurrency(effective.limit, budgetCurrency, safeBaseCurrency, exchangeRates),
      );
      allocatedTotal += limitInBase;
      const remaining = cleanFloatResidual(limitInBase - spent);
      const percentage = limitInBase > 0 ? cleanFloatResidual((spent / limitInBase) * 100) : 0;
      const status = computeStatus(spent, limitInBase, warningThresholdPercent);
      const dailySafeSpend =
        pace.isPastMonth || remaining <= 0
          ? 0
          : cleanFloatResidual(remaining / pace.remainingDays);
      const paceDeltaPct =
        pace.pacePct !== null && limitInBase > 0
          ? Math.round(percentage - pace.pacePct)
          : null;

      budgetedCategories.push({
        category,
        spent,
        limit: limitInBase,
        remaining,
        percentage,
        status,
        isOverride: effective.isOverride,
        dailySafeSpend,
        paceDeltaPct,
        color: meta.color,
        icon: meta.icon,
      });
    } else {
      unbudgetedSpent += spent;
      unbudgetedCategories.push({
        category,
        spent,
        color: meta.color,
        icon: meta.icon,
      });
    }
  }

  budgetedCategories.sort((a, b) => {
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    if (b.spent !== a.spent) return b.spent - a.spent;
    return a.category.localeCompare(b.category);
  });

  unbudgetedCategories.sort((a, b) => {
    if (b.spent !== a.spent) return b.spent - a.spent;
    return a.category.localeCompare(b.category);
  });

  allocatedTotal = cleanFloatResidual(allocatedTotal);
  totalSpent = cleanFloatResidual(totalSpent);
  unbudgetedSpent = cleanFloatResidual(unbudgetedSpent);

  const effectiveTotalCap = getEffectiveTotalCap(budgetConfig, ym);
  const convertedTotalCap =
    effectiveTotalCap.limit !== null
      ? cleanFloatResidual(
          convertCurrency(effectiveTotalCap.limit, budgetCurrency, safeBaseCurrency, exchangeRates),
        )
      : 0;
  const hasCustomTotalCap = convertedTotalCap > 0;
  const isTotalCapOverride = hasCustomTotalCap && effectiveTotalCap.isOverride;
  const totalCap = hasCustomTotalCap ? convertedTotalCap : allocatedTotal;
  const hasAnyBudget = budgetedCategories.length > 0 || hasCustomTotalCap;

  const totalRemaining = cleanFloatResidual(totalCap - totalSpent);
  const totalPct = totalCap > 0 ? cleanFloatResidual((totalSpent / totalCap) * 100) : 0;
  const totalStatus = computeStatus(totalSpent, totalCap, warningThresholdPercent);
  const dailySafeSpend =
    pace.isPastMonth || totalRemaining <= 0
      ? 0
      : cleanFloatResidual(totalRemaining / pace.remainingDays);
  const totalPaceDeltaPct =
    pace.pacePct !== null && totalCap > 0 ? Math.round(totalPct - pace.pacePct) : null;

  console.log(
    `[budget/computeMonthlyBudgetSummary] Computed - ym=${ym}, base=${safeBaseCurrency}, totalSpent=${totalSpent}, totalCap=${totalCap}, budgeted=${budgetedCategories.length}, unbudgeted=${unbudgetedCategories.length}`,
  );

  return {
    yearMonth: ym,
    currency: safeBaseCurrency,
    hasAnyBudget,
    hasCustomTotalCap,
    isTotalCapOverride,
    totalCap,
    allocatedTotal,
    totalSpent,
    unbudgetedSpent,
    totalRemaining,
    totalPct,
    totalStatus,
    dailySafeSpend,
    totalPaceDeltaPct,
    warningThresholdPercent,
    pace,
    budgetedCategories,
    unbudgetedCategories,
  };
}

export function computePreviousMonthCategorySpent(
  transactions: Transaction[],
  yearMonth: string,
  baseCurrency: CurrencyCode,
  exchangeRates?: ExchangeRates | Record<string, number>,
): Record<string, number> {
  const ym = (yearMonth || '').trim();
  if (!isValidYearMonth(ym)) return {};
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYm = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
  const safeBaseCurrency = normalizeCurrencyCode(baseCurrency, 'TWD') as CurrencyCode;

  const result: Record<string, number> = {};
  for (const tx of transactions) {
    const txDate = (tx.date || '').trim();
    if (txDate.slice(0, 7) !== prevYm) continue;
    const rawAmt = Number(tx.amount);
    if (!Number.isFinite(rawAmt) || rawAmt >= 0) continue;
    const cat = (tx.category || '').trim();
    if (!isBudgetEligibleCategory(cat)) continue;
    if (tx.reimbursementStatus === 'pending' || tx.reimbursementStatus === 'settled') continue;
    const spent = Math.abs(convertCurrency(rawAmt, tx.currency, safeBaseCurrency, exchangeRates));
    result[cat] = cleanFloatResidual((result[cat] ?? 0) + spent);
  }
  return result;
}

export function evaluateBudgetAlertsAfterTx({
  transactions,
  addedOrUpdatedTxs,
  budgetConfig,
  baseCurrency,
  exchangeRates,
}: EvaluateBudgetAlertsParams): BudgetAlertPayload | null {
  if (!budgetConfig || !Array.isArray(addedOrUpdatedTxs) || addedOrUpdatedTxs.length === 0) {
    return null;
  }

  const safeBaseCurrency = normalizeCurrencyCode(baseCurrency, 'TWD') as CurrencyCode;
  const budgetCurrency = normalizeCurrencyCode(
    budgetConfig.currency,
    safeBaseCurrency,
  ) as CurrencyCode;
  const warningThresholdPercent = clampWarningThreshold(budgetConfig.warningThresholdPercent);
  const fallbackYm = getLocalDateStr().slice(0, 7);

  // Collect affected (yearMonth, category) pairs from negative-amount transactions
  const affectedTargets = new Map<string, { yearMonth: string; category: string; triggerTxName?: string }>();
  for (const tx of addedOrUpdatedTxs) {
    const rawAmt = Number(tx?.amount);
    if (!Number.isFinite(rawAmt) || rawAmt >= 0) continue;
    const category = (tx?.category || '').trim();
    if (!isBudgetEligibleCategory(category)) continue;
    if (tx?.reimbursementStatus === 'pending' || tx?.reimbursementStatus === 'settled') continue;
    const rawDate = typeof tx?.date === 'string' ? tx.date.trim() : '';
    const ym = isValidYearMonth(rawDate.slice(0, 7)) ? rawDate.slice(0, 7) : fallbackYm;
    const key = `${ym}::${category}`;
    const txName = typeof tx?.name === 'string' && tx.name.trim() ? tx.name.trim() : undefined;
    const existing = affectedTargets.get(key);
    affectedTargets.set(key, {
      yearMonth: ym,
      category,
      triggerTxName: txName ?? existing?.triggerTxName,
    });
  }

  if (affectedTargets.size === 0) {
    return null;
  }

  let bestAlert: BudgetAlertPayload | null = null;

  for (const target of affectedTargets.values()) {
    const effective = getEffectiveCategoryBudget(budgetConfig, target.yearMonth, target.category);
    if (effective.limit === null) continue;

    const limitInBase = cleanFloatResidual(
      convertCurrency(effective.limit, budgetCurrency, safeBaseCurrency, exchangeRates),
    );
    if (limitInBase <= 0) continue;

    let spentInBase = 0;
    for (const tx of transactions) {
      if ((tx.date || '').trim().slice(0, 7) !== target.yearMonth) continue;
      if ((tx.category || '').trim() !== target.category) continue;
      if (tx.reimbursementStatus === 'pending' || tx.reimbursementStatus === 'settled') continue;
      const amt = Number(tx.amount);
      if (!Number.isFinite(amt) || amt >= 0) continue;
      spentInBase += Math.abs(convertCurrency(amt, tx.currency, safeBaseCurrency, exchangeRates));
    }
    spentInBase = cleanFloatResidual(spentInBase);

    const status = computeStatus(spentInBase, limitInBase, warningThresholdPercent);
    if (status === 'safe') continue;

    const percentage = cleanFloatResidual((spentInBase / limitInBase) * 100);
    const candidate: BudgetAlertPayload = {
      id: `${target.yearMonth}:${target.category}:${status}:${Date.now()}`,
      yearMonth: target.yearMonth,
      category: target.category,
      status,
      spent: spentInBase,
      limit: limitInBase,
      percentage,
      currency: safeBaseCurrency,
      ...(target.triggerTxName ? { triggerTxName: target.triggerTxName } : {}),
    };

    if (!bestAlert) {
      bestAlert = candidate;
      continue;
    }

    const candidateRank = candidate.status === 'over' ? 2 : 1;
    const bestRank = bestAlert.status === 'over' ? 2 : 1;
    if (
      candidateRank > bestRank ||
      (candidateRank === bestRank && candidate.percentage > bestAlert.percentage)
    ) {
      bestAlert = candidate;
    }
  }

  return bestAlert;
}

function cloneMonthlyOverrides(
  overrides: Record<string, Record<string, number>> | undefined,
): Record<string, Record<string, number>> {
  const next: Record<string, Record<string, number>> = {};
  if (!overrides) return next;
  for (const [ym, map] of Object.entries(overrides)) {
    if (!map || typeof map !== 'object') continue;
    next[ym] = { ...map };
  }
  return next;
}

export function migrateBudgetOnRename(
  budgetConfig: BudgetConfig | undefined,
  oldName: string,
  newName: string,
): BudgetConfig | undefined {
  if (!budgetConfig) return undefined;
  const oldClean = (oldName || '').trim();
  const newClean = (newName || '').trim();
  if (!oldClean || !newClean || oldClean === newClean) {
    return budgetConfig;
  }

  const nextDefaults = { ...(budgetConfig.categoryDefaults ?? {}) };
  if (oldClean in nextDefaults) {
    if (isBudgetEligibleCategory(newClean) && !(newClean in nextDefaults)) {
      nextDefaults[newClean] = nextDefaults[oldClean];
    }
    delete nextDefaults[oldClean];
  }

  const nextOverrides = cloneMonthlyOverrides(budgetConfig.monthlyOverrides);
  for (const [ym, map] of Object.entries(nextOverrides)) {
    if (oldClean in map) {
      if (isBudgetEligibleCategory(newClean) && !(newClean in map)) {
        map[newClean] = map[oldClean];
      }
      delete map[oldClean];
    }
    if (Object.keys(map).length === 0) {
      delete nextOverrides[ym];
    }
  }

  return {
    ...budgetConfig,
    categoryDefaults: nextDefaults,
    monthlyOverrides: nextOverrides,
  };
}

export function migrateBudgetOnMerge(
  budgetConfig: BudgetConfig | undefined,
  sourceCategory: string,
  targetCategory: string,
): BudgetConfig | undefined {
  if (!budgetConfig) return undefined;
  const sourceClean = (sourceCategory || '').trim();
  const targetClean = (targetCategory || '').trim();
  if (!sourceClean || !targetClean || sourceClean === targetClean) {
    return budgetConfig;
  }

  const nextDefaults = { ...(budgetConfig.categoryDefaults ?? {}) };
  if (sourceClean in nextDefaults) {
    if (isBudgetEligibleCategory(targetClean)) {
      nextDefaults[targetClean] = (nextDefaults[targetClean] ?? 0) + nextDefaults[sourceClean];
    }
    delete nextDefaults[sourceClean];
  }

  const nextOverrides = cloneMonthlyOverrides(budgetConfig.monthlyOverrides);
  for (const [ym, map] of Object.entries(nextOverrides)) {
    if (sourceClean in map) {
      if (isBudgetEligibleCategory(targetClean)) {
        map[targetClean] = (map[targetClean] ?? 0) + map[sourceClean];
      }
      delete map[sourceClean];
    }
    if (Object.keys(map).length === 0) {
      delete nextOverrides[ym];
    }
  }

  return {
    ...budgetConfig,
    categoryDefaults: nextDefaults,
    monthlyOverrides: nextOverrides,
  };
}

export function migrateBudgetOnDelete(
  budgetConfig: BudgetConfig | undefined,
  categoryName: string,
): BudgetConfig | undefined {
  if (!budgetConfig) return undefined;
  const targetClean = (categoryName || '').trim();
  if (!targetClean) return budgetConfig;

  const nextDefaults = { ...(budgetConfig.categoryDefaults ?? {}) };
  delete nextDefaults[targetClean];

  const nextOverrides = cloneMonthlyOverrides(budgetConfig.monthlyOverrides);
  for (const [ym, map] of Object.entries(nextOverrides)) {
    if (targetClean in map) {
      delete map[targetClean];
    }
    if (Object.keys(map).length === 0) {
      delete nextOverrides[ym];
    }
  }

  return {
    ...budgetConfig,
    categoryDefaults: nextDefaults,
    monthlyOverrides: nextOverrides,
  };
}

export function pruneBudgetForCategories(
  budgetConfig: BudgetConfig | undefined,
  allowedCategories: string[],
): BudgetConfig | undefined {
  if (!budgetConfig) return undefined;
  const allowed = new Set(
    allowedCategories.map((c) => (c || '').trim()).filter((c) => isBudgetEligibleCategory(c)),
  );

  const nextDefaults: Record<string, number> = {};
  for (const [cat, limit] of Object.entries(budgetConfig.categoryDefaults ?? {})) {
    const clean = cat.trim();
    if (allowed.has(clean)) {
      nextDefaults[clean] = limit;
    }
  }

  const nextOverrides: Record<string, Record<string, number>> = {};
  for (const [ym, map] of Object.entries(budgetConfig.monthlyOverrides ?? {})) {
    if (!map || typeof map !== 'object') continue;
    const cleanMap: Record<string, number> = {};
    for (const [cat, limit] of Object.entries(map)) {
      const clean = cat.trim();
      if (allowed.has(clean)) {
        cleanMap[clean] = limit;
      }
    }
    if (Object.keys(cleanMap).length > 0) {
      nextOverrides[ym] = cleanMap;
    }
  }

  return {
    ...budgetConfig,
    categoryDefaults: nextDefaults,
    monthlyOverrides: nextOverrides,
  };
}
