export type CurrencyCode =
  | 'TWD'
  | 'JPY'
  | 'USD'
  | 'KRW'
  | 'EUR'
  | 'CNY'
  | 'GBP'
  | 'HKD'
  | 'SGD'
  | 'THB'
  | 'AUD';

export const SUPPORTED_CURRENCIES: readonly CurrencyCode[] = [
  'TWD',
  'JPY',
  'USD',
  'KRW',
  'EUR',
  'CNY',
  'GBP',
  'HKD',
  'SGD',
  'THB',
  'AUD',
] as const;

export interface Transaction {
  id: number | string;
  rowNumber?: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  account: string;
  name: string;
  category: string;
  currency: CurrencyCode | string;
  amount: number; // Positive for inflows, negative for outflows
  note: string;
  tags?: string[];
  projectId?: string;
  splitGroupId?: string;
  reimbursementStatus?: 'pending' | 'settled';
  invoiceNo?: string;
  recurringRuleId?: string;
  recurringDueDate?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TransactionInput {
  date?: string;
  time?: string;
  account: string;
  name: string;
  category: string;
  currency: CurrencyCode | string;
  amount: number;
  note?: string;
  tags?: string[];
  projectId?: string;
  splitGroupId?: string;
  reimbursementStatus?: 'pending' | 'settled';
  invoiceNo?: string;
  recurringRuleId?: string;
  recurringDueDate?: string;
}

export type RecurringFrequency = 'weekly' | 'monthly' | 'yearly';

export type RecurringMode = 'auto_post' | 'draft';

export interface RecurringRule {
  id: string;
  name: string;
  amount: number;
  currency: CurrencyCode;
  account: string;
  category: string;
  frequency: RecurringFrequency;
  dayOfCycle: number;
  mode: RecurringMode;
  totalInstallments?: number;
  completedInstallments: number;
  nextDueDate: string;
  paused: boolean;
  note?: string;
  tags?: string[];
  projectId?: string;
}

export interface RecurringPendingDraft {
  id: string;
  ruleId: string;
  dueDate: string;
  input: TransactionInput;
  createdAt: string;
}

export interface ProjectLedger {
  id: string;
  name: string;
  color: string;
  budgetLimit?: number;
  currency?: CurrencyCode;
  archived?: boolean;
}

export type BudgetStatus = 'safe' | 'warning' | 'over';

export type ThemePreset = 'fintech' | 'cyberpunk' | 'chiikawa';

export type ChiikawaCharacterId = 'chiikawa' | 'hachiware' | 'usagi';

export type ChiikawaMascotSetting = ChiikawaCharacterId | 'none';

export type ChiikawaSnackId = 'pudding' | 'ramen' | 'mega_pudding';

export type ChiikawaMood =
  | 'idle'
  | 'happy'
  | 'shy'
  | 'pet'
  | 'eating'
  | 'celebrate'
  | 'worried'
  | 'crying';

export interface ChiikawaCompanionState {
  character: ChiikawaMascotSetting;
  stars: number;
  intimacyExp: number;
  totalFedCount: number;
  lastSnack?: ChiikawaSnackId;
}

export interface BudgetConfig {
  currency: CurrencyCode;
  warningThresholdPercent: number;
  totalCapDefault?: number | null;
  totalCapOverrides?: Record<string, number>;
  categoryDefaults: Record<string, number>;
  monthlyOverrides?: Record<string, Record<string, number>>;
}

export interface BudgetAlertPayload {
  id: string;
  yearMonth: string;
  category: string;
  status: Exclude<BudgetStatus, 'safe'>;
  spent: number;
  limit: number;
  percentage: number;
  currency: CurrencyCode;
  triggerTxName?: string;
}

export interface AiAutoCommitConfig {
  enabled: boolean;
  maxAmountBase: number;
}

export interface CustomSettings {
  accounts: string[];
  categories: string[];
  excludedFlowCategories?: string[];
  currencies: CurrencyCode[];
  baseCurrency: CurrencyCode;
  accountIcons?: Record<string, string>;
  simulate503?: boolean;
  themeMode?: 'light' | 'dark' | 'system';
  themePreset?: ThemePreset;
  chiikawaCompanion?: ChiikawaCompanionState;
  budgetConfig?: BudgetConfig;
  aiAutoCommit?: AiAutoCommitConfig;
  disableQuickManual?: boolean;
  projects?: ProjectLedger[];
  recurringRules?: RecurringRule[];
  pendingRecurringDrafts?: RecurringPendingDraft[];
}

export interface ExchangeRates {
  base: CurrencyCode | string;
  updated: string;
  rates: Record<string, number>;
}

export interface AIParsedDraft {
  name: string;
  amount: number;
  currency: CurrencyCode | string;
  category: string;
  account: string;
  date: string;
  time: string;
  note: string;
  tags?: string[];
  projectId?: string;
  splitGroupId?: string;
  reimbursementStatus?: 'pending' | 'settled';
  invoiceNo?: string;
}

export type GeminiFailureCode =
  | 'KEY_MISSING'
  | 'SIMULATE_503'
  | 'AUTH_INVALID_KEY'
  | 'RATE_LIMIT_429'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'BAD_REQUEST_400'
  | 'PARSE_ERROR'
  | 'SERVER_503';

export interface GeminiConnectionTestResult {
  ok: boolean;
  status?: number;
  code: 'OK' | GeminiFailureCode;
  message: string;
}

export interface AIBookkeeperResponse {
  reply: string;
  parsedTransactions: AIParsedDraft[];
  isFallback?: boolean;
  fallbackReason?: string;
  errorType?: string;
  modelUsed?: string;
  elapsedMs?: number;
  attemptCount?: number;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageUri?: string;
  audioDurationSec?: number;
  drafts?: AIParsedDraft[];
  savedIndices?: number[];
  isFallback?: boolean;
  fallbackReason?: string;
  modelUsed?: string;
  elapsedMs?: number;
  attemptCount?: number;
  createdAt?: string;
}

export const GENERAL_AI_CHAT_CHANNEL = 'general' as const;

export type AiChatHistoryMap = Record<string, AiChatMessage[]>;

export function resolveAiChatChannelKey(projectId?: string | null): string {
  const trimmed = typeof projectId === 'string' ? projectId.trim() : '';
  return trimmed || GENERAL_AI_CHAT_CHANNEL;
}

export interface KPIStats {
  netWorth: number;
  realIncome: number;
  realExpense: number;
  netCashflow: number;
  transactionCount: number;
}

export interface AccountStat {
  account: string;
  balance: number;
  sharePercentage: number;
  transactionCount: number;
  currencyBreakdown: Record<string, number>;
  color: string;
  icon: string;
}

export interface TrendPoint {
  key: string; // YYYY-MM-DD or YYYY-MM
  label: string; // MM-DD or YYYY-MM
  income: number;
  expense: number;
  net: number;
}

export type FlowFilter = 'ALL' | 'expense' | 'income';

export interface FilterState {
  year: string; // 'ALL' or '2026'
  month: string; // 'ALL' or '01'..'12'
  date: string; // '' or 'YYYY-MM-DD'
  account: string; // 'ALL' or account name
  category: string; // 'ALL' or category name
  currency: string; // 'ALL' or CurrencyCode
  searchQuery: string;
  flow?: FlowFilter;
  tag?: string;
  projectId?: string;
  reimbursementOnly?: boolean;
}

export interface ApiActionResult {
  success: boolean;
  message?: string;
  rowNumber?: number;
  id?: number | string;
  count?: number;
  deletedCount?: number;
}
