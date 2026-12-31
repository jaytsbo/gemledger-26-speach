import {
  CurrencyCode,
  ExchangeRates,
  ProjectLedger,
  Transaction,
  TransactionInput,
} from '../types/ledger';
import { isExcludedFlowTransaction, REIMBURSEMENT_CATEGORY } from './analytics';
import { convertCurrency } from './currency';
import { getLocalDateStr, getLocalTimeStr } from './dateTime';

const MAX_TAG_LENGTH = 20;
const SPLIT_EPSILON = 0.01;

export const EXCLUDED_TAG_PROJECT_CATEGORIES = new Set([
  '初始資產',
  '內部轉帳',
  REIMBURSEMENT_CATEGORY,
  '代墊款',
  '代墊回收',
  '可報銷代墊',
  '收入',
]);

export interface SplitLineItem {
  category: string;
  amount: number;
  note?: string;
  isReimbursement?: boolean;
  tags?: string[];
}

export interface TagBreakdownStat {
  tag: string;
  amount: number;
  count: number;
  percentage: number;
}

export interface ProjectBreakdownStat {
  projectId: string;
  name: string;
  color: string;
  spent: number;
  budgetLimit?: number;
  count: number;
}

function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function cleanResidual(value: number, threshold = 1e-6): number {
  if (!Number.isFinite(value)) return 0;
  return Math.abs(value) < threshold || Object.is(value, -0) ? 0 : value;
}

export function normalizeTags(raw: unknown): string[] {
  if (!raw) return [];
  const candidates: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\s,，]+/)
      : [];

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of candidates) {
    if (typeof item !== 'string') continue;
    const stripped = item.trim().replace(/^#+/, '').trim();
    if (!stripped) continue;
    const clipped = stripped.slice(0, MAX_TAG_LENGTH).trim();
    if (!clipped || seen.has(clipped)) continue;
    seen.add(clipped);
    result.push(clipped);
  }

  return result;
}

export function validateSplitItems(
  totalAmount: number,
  items: SplitLineItem[],
): { valid: boolean; sum: number; diff: number; error?: string } {
  const target = Math.abs(Number(totalAmount));
  if (!Number.isFinite(target) || target <= 0) {
    return { valid: false, sum: 0, diff: 0, error: '拆帳總金額必須大於 0' };
  }
  if (!Array.isArray(items) || items.length < 2) {
    const partialSum = Array.isArray(items)
      ? round2(
          items.reduce((acc, it) => {
            const amt = Number(it?.amount);
            return acc + (Number.isFinite(amt) && amt > 0 ? amt : 0);
          }, 0),
        )
      : 0;
    return {
      valid: false,
      sum: partialSum,
      diff: round2(target - partialSum),
      error: '拆帳至少需要 2 筆明細',
    };
  }

  let rawSum = 0;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const amt = Number(item?.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return {
        valid: false,
        sum: round2(rawSum),
        diff: round2(target - rawSum),
        error: `第 ${i + 1} 筆明細金額必須為正數`,
      };
    }
    rawSum += amt;
  }

  const sum = round2(rawSum);
  const diff = round2(target - rawSum);
  const valid = Math.abs(target - rawSum) <= SPLIT_EPSILON;

  if (!valid) {
    return {
      valid: false,
      sum,
      diff,
      error: `拆帳明細加總 (${sum}) 與總金額 (${round2(target)}) 不符，差額 ${diff}`,
    };
  }

  return { valid: true, sum, diff };
}

export function buildSplitTransactionInputs(params: {
  base: Omit<TransactionInput, 'category' | 'amount' | 'splitGroupId' | 'reimbursementStatus'>;
  totalAmount: number;
  isIncome?: boolean;
  items: SplitLineItem[];
  splitGroupId?: string;
}): TransactionInput[] {
  const { base, totalAmount, isIncome = false, items } = params;
  const validation = validateSplitItems(totalAmount, items);
  if (!validation.valid) {
    throw new Error(validation.error || '拆帳明細驗證失敗');
  }

  const groupId =
    params.splitGroupId?.trim() ||
    `split_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const baseTags = normalizeTags(base.tags);
  const baseNote = typeof base.note === 'string' ? base.note.trim() : '';
  const sign = isIncome ? 1 : -1;

  const inputs = items.map((item) => {
    const category = (item.category || '').trim() || '食';
    const itemNote = typeof item.note === 'string' ? item.note.trim() : '';
    const mergedNote =
      baseNote && itemNote ? `${baseNote} · ${itemNote}` : itemNote || baseNote;
    const mergedTags = normalizeTags([...baseTags, ...normalizeTags(item.tags)]);
    const isReimbursement = Boolean(
      item.isReimbursement ||
        category === REIMBURSEMENT_CATEGORY ||
        category === '代墊款' ||
        category === '可報銷代墊',
    );
    const amount = round2(sign * Math.abs(Number(item.amount)));

    const txInput: TransactionInput = {
      ...(base.date ? { date: base.date } : {}),
      ...(base.time ? { time: base.time } : {}),
      account: base.account,
      name: base.name,
      category,
      currency: base.currency,
      amount,
      note: mergedNote,
      splitGroupId: groupId,
      ...(mergedTags.length > 0 ? { tags: mergedTags } : {}),
      ...(base.projectId?.trim() ? { projectId: base.projectId.trim() } : {}),
      ...(base.invoiceNo?.trim() ? { invoiceNo: base.invoiceNo.trim() } : {}),
      ...(base.recurringRuleId?.trim() ? { recurringRuleId: base.recurringRuleId.trim() } : {}),
      ...(base.recurringDueDate?.trim() ? { recurringDueDate: base.recurringDueDate.trim() } : {}),
      ...(isReimbursement ? { reimbursementStatus: 'pending' as const } : {}),
    };

    return txInput;
  });

  console.log(
    `[reimbursement/buildSplitTransactionInputs] Built - groupId=${groupId}, lines=${inputs.length}, total=${round2(Math.abs(totalAmount))}, isIncome=${isIncome}`,
  );
  return inputs;
}

export function buildReimbursementSettlementInput(
  originalTx: Transaction,
  params?: { date?: string; time?: string; account?: string },
): TransactionInput {
  const tags = normalizeTags(originalTx.tags);
  const projectId = (originalTx.projectId || '').trim();
  const settleDate = params?.date?.trim() || getLocalDateStr();
  const settleTime = params?.time?.trim() || getLocalTimeStr();
  const settleAccount = params?.account?.trim() || originalTx.account;
  const amount = round2(Math.abs(Number(originalTx.amount) || 0));
  const isCrossAccount = settleAccount !== (originalTx.account || '').trim();
  const note = isCrossAccount
    ? `原以「${originalTx.account}」代墊，由「${settleAccount}」收回 (${originalTx.date})`
    : `結清代墊「${originalTx.name}」(${originalTx.date})`;

  const txInput: TransactionInput = {
    date: settleDate,
    time: settleTime,
    account: settleAccount,
    name: `報銷收回 - ${originalTx.name}`,
    category: REIMBURSEMENT_CATEGORY,
    currency: originalTx.currency,
    amount,
    note,
    ...(tags.length > 0 ? { tags } : {}),
    ...(projectId ? { projectId } : {}),
  };

  console.log(
    `[reimbursement/buildReimbursementSettlementInput] Built - origId=${originalTx.id}, amount=${amount} ${originalTx.currency}, account=${settleAccount}`,
  );
  return txInput;
}

export function computeTagBreakdown(
  transactions: Transaction[],
  baseCurrency: CurrencyCode,
  exchangeRates: ExchangeRates,
  excludedFlowCategories?: readonly string[] | ReadonlySet<string>,
): TagBreakdownStat[] {
  const bucketMap = new Map<string, { amount: number; count: number }>();
  let total = 0;

  for (const tx of transactions) {
    const category = (tx.category || '').trim();
    if (EXCLUDED_TAG_PROJECT_CATEGORIES.has(category)) continue;
    if (isExcludedFlowTransaction(tx, excludedFlowCategories)) continue;

    const rawAmt = Number(tx.amount);
    if (!Number.isFinite(rawAmt) || rawAmt >= 0) continue;

    const tags = normalizeTags(tx.tags);
    if (tags.length === 0) continue;

    const converted = cleanResidual(
      Math.abs(convertCurrency(rawAmt, tx.currency, baseCurrency, exchangeRates)),
      1e-9,
    );
    if (!Number.isFinite(converted) || converted <= 0) continue;

    for (const tag of tags) {
      const prev = bucketMap.get(tag) ?? { amount: 0, count: 0 };
      bucketMap.set(tag, {
        amount: prev.amount + converted,
        count: prev.count + 1,
      });
      total += converted;
    }
  }

  const cleanTotal = cleanResidual(total, 1e-9);
  const stats: TagBreakdownStat[] = [];

  for (const [tag, info] of bucketMap.entries()) {
    const cleanAmount = cleanResidual(info.amount, 1e-9);
    if (cleanAmount <= 0) continue;
    stats.push({
      tag,
      amount: round2(cleanAmount),
      count: info.count,
      percentage: cleanTotal > 0 ? Number(((cleanAmount / cleanTotal) * 100).toFixed(1)) : 0,
    });
  }

  stats.sort((a, b) => b.amount - a.amount || a.tag.localeCompare(b.tag));
  console.log(
    `[reimbursement/computeTagBreakdown] Computed - tx=${transactions.length}, tags=${stats.length}, base=${baseCurrency}`,
  );
  return stats;
}

export function computeProjectBreakdown(
  transactions: Transaction[],
  projects: ProjectLedger[],
  baseCurrency: CurrencyCode,
  exchangeRates: ExchangeRates,
  excludedFlowCategories?: readonly string[] | ReadonlySet<string>,
): ProjectBreakdownStat[] {
  const projectMap = new Map<string, ProjectBreakdownStat>();

  for (const project of projects) {
    const id = (project?.id || '').trim();
    if (!id) continue;
    projectMap.set(id, {
      projectId: id,
      name: project.name,
      color: project.color,
      spent: 0,
      ...(typeof project.budgetLimit === 'number' && Number.isFinite(project.budgetLimit)
        ? { budgetLimit: project.budgetLimit }
        : {}),
      count: 0,
    });
  }

  for (const tx of transactions) {
    const projectId = (tx.projectId || '').trim();
    if (!projectId) continue;
    const bucket = projectMap.get(projectId);
    if (!bucket) continue;

    const category = (tx.category || '').trim();
    if (EXCLUDED_TAG_PROJECT_CATEGORIES.has(category)) continue;
    if (isExcludedFlowTransaction(tx, excludedFlowCategories)) continue;

    const rawAmt = Number(tx.amount);
    if (!Number.isFinite(rawAmt) || rawAmt >= 0) continue;

    const converted = cleanResidual(
      Math.abs(convertCurrency(rawAmt, tx.currency, baseCurrency, exchangeRates)),
      1e-9,
    );
    if (!Number.isFinite(converted) || converted <= 0) continue;

    bucket.spent = round2(bucket.spent + converted);
    bucket.count += 1;
  }

  const result = Array.from(projectMap.values());
  console.log(
    `[reimbursement/computeProjectBreakdown] Computed - projects=${result.length}, tx=${transactions.length}, base=${baseCurrency}`,
  );
  return result;
}
