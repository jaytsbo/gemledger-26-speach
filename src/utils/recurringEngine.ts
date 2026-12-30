import {
  RecurringFrequency,
  RecurringPendingDraft,
  RecurringRule,
  Transaction,
  TransactionInput,
} from '../types/ledger';
import { getLocalDateStr, isValidCalendarDate } from './dateTime';

const DEFAULT_MAX_CATCH_UP_CYCLES = 12;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDate(year: number, month1To12: number, day: number): string {
  return `${year}-${pad2(month1To12)}-${pad2(day)}`;
}

function parseDateParts(dateStr: string): { year: number; month: number; day: number } | null {
  const trimmed = (dateStr || '').trim();
  if (!isValidCalendarDate(trimmed)) return null;
  const [y, m, d] = trimmed.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month1To12: number): number {
  if (month1To12 === 2) return isLeapYear(year) ? 29 : 28;
  if (month1To12 === 4 || month1To12 === 6 || month1To12 === 9 || month1To12 === 11) return 30;
  return 31;
}

export function computeNextDueDate(
  currentDueDate: string,
  frequency: RecurringFrequency,
  dayOfCycle: number,
): string {
  const parts = parseDateParts(currentDueDate);
  if (!parts) {
    const fallback = getLocalDateStr();
    console.warn(
      `[recurringEngine/computeNextDueDate] InvalidDate - Input:${currentDueDate}, Fallback:${fallback}`,
    );
    return fallback;
  }

  const targetDay =
    Number.isFinite(dayOfCycle) && dayOfCycle >= 1
      ? Math.min(31, Math.trunc(dayOfCycle))
      : parts.day;

  if (frequency === 'weekly') {
    const dt = new Date(parts.year, parts.month - 1, parts.day + 7);
    return formatDate(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  }

  if (frequency === 'monthly') {
    const nextMonthZero = parts.month; // 0-indexed next month (current month1To12 == next monthIndex)
    const nextYear = parts.year + Math.floor(nextMonthZero / 12);
    const nextMonth = (nextMonthZero % 12) + 1;
    const clampedDay = Math.min(targetDay, daysInMonth(nextYear, nextMonth));
    return formatDate(nextYear, nextMonth, clampedDay);
  }

  // yearly
  const nextYear = parts.year + 1;
  const clampedDay = Math.min(targetDay, daysInMonth(nextYear, parts.month));
  return formatDate(nextYear, parts.month, clampedDay);
}

export function buildRecurringDedupeKey(ruleId: string, dueDate: string): string {
  return `${ruleId}::${dueDate}`;
}

export interface EvaluateRecurringResult {
  autoPostInputs: TransactionInput[];
  newPendingDrafts: RecurringPendingDraft[];
  updatedRules: RecurringRule[];
  triggeredCount: number;
}

export function evaluateDueRecurringRules(params: {
  rules: RecurringRule[];
  existingTransactions: Transaction[];
  existingPendingDrafts: RecurringPendingDraft[];
  todayStr: string;
  maxCatchUpCycles?: number;
}): EvaluateRecurringResult {
  const {
    rules,
    existingTransactions,
    existingPendingDrafts,
    todayStr,
    maxCatchUpCycles = DEFAULT_MAX_CATCH_UP_CYCLES,
  } = params;

  const safeToday = isValidCalendarDate(todayStr) ? todayStr : getLocalDateStr();
  const maxCycles =
    Number.isFinite(maxCatchUpCycles) && maxCatchUpCycles >= 1
      ? Math.trunc(maxCatchUpCycles)
      : DEFAULT_MAX_CATCH_UP_CYCLES;
  const maxIterations = maxCycles * 4;

  const existingKeys = new Set<string>();
  for (const tx of existingTransactions) {
    if (tx.recurringRuleId && tx.recurringDueDate) {
      existingKeys.add(buildRecurringDedupeKey(tx.recurringRuleId, tx.recurringDueDate));
    }
  }
  for (const draft of existingPendingDrafts) {
    if (draft.ruleId && draft.dueDate) {
      existingKeys.add(buildRecurringDedupeKey(draft.ruleId, draft.dueDate));
    }
  }

  const autoPostInputs: TransactionInput[] = [];
  const newPendingDrafts: RecurringPendingDraft[] = [];
  const updatedRules: RecurringRule[] = [];
  const nowIso = new Date().toISOString();
  let triggeredCount = 0;

  for (const rule of rules) {
    const nextRule: RecurringRule = {
      ...rule,
      ...(rule.tags ? { tags: [...rule.tags] } : {}),
    };

    const hasInstallmentCap =
      typeof nextRule.totalInstallments === 'number' &&
      Number.isFinite(nextRule.totalInstallments) &&
      nextRule.totalInstallments > 0;
    const cap = hasInstallmentCap ? Math.trunc(nextRule.totalInstallments as number) : Infinity;

    if (nextRule.paused) {
      updatedRules.push(nextRule);
      continue;
    }

    if (hasInstallmentCap && nextRule.completedInstallments >= cap) {
      nextRule.paused = true;
      updatedRules.push(nextRule);
      continue;
    }

    if (!isValidCalendarDate(nextRule.nextDueDate)) {
      updatedRules.push(nextRule);
      continue;
    }

    let triggeredForRule = 0;
    let iterations = 0;

    while (
      triggeredForRule < maxCycles &&
      iterations < maxIterations &&
      nextRule.nextDueDate <= safeToday
    ) {
      if (hasInstallmentCap && nextRule.completedInstallments >= cap) {
        nextRule.paused = true;
        break;
      }

      iterations += 1;
      const dueDate = nextRule.nextDueDate;
      const dedupeKey = buildRecurringDedupeKey(nextRule.id, dueDate);

      if (!existingKeys.has(dedupeKey)) {
        const input: TransactionInput = {
          date: dueDate,
          time: '09:00',
          account: nextRule.account,
          name: nextRule.name,
          category: nextRule.category,
          currency: nextRule.currency,
          amount: nextRule.amount,
          note: nextRule.note ?? '',
          ...(nextRule.tags && nextRule.tags.length > 0 ? { tags: [...nextRule.tags] } : {}),
          ...(nextRule.projectId ? { projectId: nextRule.projectId } : {}),
          recurringRuleId: nextRule.id,
          recurringDueDate: dueDate,
        };

        if (nextRule.mode === 'auto_post') {
          autoPostInputs.push(input);
        } else {
          newPendingDrafts.push({
            id: `draft_${nextRule.id}_${dueDate}`,
            ruleId: nextRule.id,
            dueDate,
            input,
            createdAt: nowIso,
          });
        }

        existingKeys.add(dedupeKey);
        nextRule.completedInstallments += 1;
        triggeredForRule += 1;
        triggeredCount += 1;
      }

      const advanced = computeNextDueDate(dueDate, nextRule.frequency, nextRule.dayOfCycle);
      if (advanced <= dueDate) {
        break;
      }
      nextRule.nextDueDate = advanced;

      if (hasInstallmentCap && nextRule.completedInstallments >= cap) {
        nextRule.paused = true;
        break;
      }
    }

    updatedRules.push(nextRule);
  }

  console.log(
    `[recurringEngine/evaluateDueRecurringRules] Evaluated - rules=${rules.length}, today=${safeToday}, autoPost=${autoPostInputs.length}, drafts=${newPendingDrafts.length}, triggered=${triggeredCount}`,
  );

  return {
    autoPostInputs,
    newPendingDrafts,
    updatedRules,
    triggeredCount,
  };
}
