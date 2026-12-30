import { BudgetStatus, CurrencyCode } from '../types/ledger';
import { MonthlyBudgetSummary } from './budget';

export interface SafeToSpendView {
  hasBudget: boolean;
  dailyAllowance: number;
  remainingBudget: number;
  totalCap: number;
  totalSpent: number;
  usedPercent: number;
  rawUsedPercent: number;
  daysRemaining: number;
  status: BudgetStatus;
  currency: CurrencyCode;
}

function cleanZero(val: number): number {
  if (!Number.isFinite(val) || Object.is(val, -0) || Math.abs(val) < 1e-6) {
    return 0;
  }
  return val;
}

export function computeSafeToSpendView(summary: MonthlyBudgetSummary): SafeToSpendView {
  const totalCap =
    Number.isFinite(summary.totalCap) && summary.totalCap > 0
      ? cleanZero(summary.totalCap)
      : 0;
  const totalSpent =
    Number.isFinite(summary.totalSpent) && summary.totalSpent > 0
      ? cleanZero(summary.totalSpent)
      : 0;
  const hasBudget = Boolean(summary.hasAnyBudget && totalCap > 0);
  const remainingBudget = Number.isFinite(summary.totalRemaining)
    ? cleanZero(summary.totalRemaining)
    : 0;
  const daysRemaining = Math.max(
    0,
    Number.isFinite(summary.pace?.remainingDays) ? Math.floor(summary.pace.remainingDays) : 0,
  );
  const rawUsedPercent =
    !hasBudget || !Number.isFinite(summary.totalPct)
      ? 0
      : cleanZero(Math.max(0, summary.totalPct));
  const usedPercent = Math.min(100, Math.max(0, rawUsedPercent));

  let dailyAllowance = 0;
  if (hasBudget && remainingBudget > 0 && !summary.pace?.isPastMonth) {
    if (Number.isFinite(summary.dailySafeSpend) && summary.dailySafeSpend >= 0) {
      dailyAllowance = cleanZero(summary.dailySafeSpend);
    } else {
      dailyAllowance = cleanZero(Math.max(0, remainingBudget / Math.max(1, daysRemaining)));
    }
  }

  const status: BudgetStatus = hasBudget ? summary.totalStatus : 'safe';

  console.log(
    `[safeToSpend/computeSafeToSpendView] Computed - ym=${summary.yearMonth}, hasBudget=${hasBudget}, daily=${dailyAllowance}, remaining=${remainingBudget}, days=${daysRemaining}, status=${status}`,
  );

  return {
    hasBudget,
    dailyAllowance,
    remainingBudget,
    totalCap,
    totalSpent,
    usedPercent,
    rawUsedPercent,
    daysRemaining,
    status,
    currency: summary.currency,
  };
}
