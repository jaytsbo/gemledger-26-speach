import { create } from 'zustand';
import { ApiService } from '../services/apiService';
import { DEFAULT_SETTINGS } from '../services/database';
import {
  AIBookkeeperResponse,
  AiChatHistoryMap,
  AiChatMessage,
  ApiActionResult,
  BudgetAlertPayload,
  BudgetConfig,
  ChiikawaMascotSetting,
  ChiikawaSnackId,
  CurrencyCode,
  CustomSettings,
  ExchangeRates,
  FilterState,
  GENERAL_AI_CHAT_CHANNEL,
  ProjectLedger,
  RecurringRule,
  resolveAiChatChannelKey,
  Transaction,
  TransactionInput,
} from '../types/ledger';
import { filterTransactions } from '../utils/analytics';
import {
  applyFeedSnack,
  applyPetInteraction,
  calculateBookkeepStarReward,
  sanitizeChiikawaCompanion,
} from '../utils/chiikawaCompanion';
import {
  createEmptyBudgetConfig,
  DEFAULT_BUDGET_WARNING_THRESHOLD,
  evaluateBudgetAlertsAfterTx,
  isBudgetEligibleCategory,
  sanitizeBudgetConfig,
} from '../utils/budget';
import { convertCurrency, DEFAULT_EXCHANGE_RATES } from '../utils/currency';
import { getLocalDateStr } from '../utils/dateTime';
import { evaluateDueRecurringRules } from '../utils/recurringEngine';
import { buildReimbursementSettlementInput, normalizeTags } from '../utils/reimbursement';

export const DEFAULT_FILTERS: FilterState = {
  year: 'ALL',
  month: 'ALL',
  date: '',
  account: 'ALL',
  category: 'ALL',
  currency: 'ALL',
  searchQuery: '',
  flow: 'ALL',
  tag: undefined,
  projectId: undefined,
  reimbursementOnly: false,
};

function filterLedgerTransactions(
  transactions: Transaction[],
  filters: FilterState,
  excludedFlowCategories?: readonly string[],
): Transaction[] {
  const base = filterTransactions(transactions, filters, excludedFlowCategories);
  const tagTarget = filters.tag ? normalizeTags([filters.tag])[0] : '';
  const projectTarget =
    filters.projectId && filters.projectId !== 'ALL' ? filters.projectId.trim() : '';
  const reimbOnly = Boolean(filters.reimbursementOnly);

  if (!tagTarget && !projectTarget && !reimbOnly) {
    return base;
  }

  return base.filter((tx) => {
    if (tagTarget) {
      const txTags = normalizeTags(tx.tags);
      if (!txTags.includes(tagTarget)) return false;
    }
    if (projectTarget && (tx.projectId || '').trim() !== projectTarget) {
      return false;
    }
    if (reimbOnly && tx.reimbursementStatus !== 'pending') {
      return false;
    }
    return true;
  });
}

export interface LedgerState {
  transactions: Transaction[];
  filteredTransactions: Transaction[];
  settings: CustomSettings;
  exchangeRates: ExchangeRates;
  baseCurrency: CurrencyCode;
  filters: FilterState;
  isLoading: boolean;
  isSyncingFX: boolean;
  initialized: boolean;
  aiChatMessages: AiChatMessage[];
  aiChatByChannel: AiChatHistoryMap;
  budgetToast: BudgetAlertPayload | null;
  lastBookkeepCelebration: { at: number; starsEarned: number; txCount: number } | null;

  initialize: () => Promise<void>;
  refreshAll: (forceRefresh?: boolean) => Promise<void>;
  dismissBudgetToast: () => void;
  setChiikawaCharacter: (character: ChiikawaMascotSetting) => Promise<void>;
  feedChiikawaSnack: (snackId: ChiikawaSnackId) => Promise<{
    ok: boolean;
    reason?: 'insufficient_stars';
    missingStars?: number;
    expGain: number;
    starsLeft: number;
  }>;
  recordChiikawaPet: () => Promise<{ gained: boolean; intimacyExp: number }>;
  updateBudgetConfig: (nextConfig: BudgetConfig) => Promise<ApiActionResult>;
  setCategoryBudget: (params: {
    category: string;
    amount: number;
    scope: 'default' | 'month';
    yearMonth?: string;
  }) => Promise<ApiActionResult>;
  clearCategoryBudget: (params: {
    category: string;
    scope: 'default' | 'month';
    yearMonth?: string;
  }) => Promise<ApiActionResult>;
  setTotalBudgetCap: (params: {
    amount: number | null;
    scope: 'default' | 'month';
    yearMonth?: string;
  }) => Promise<ApiActionResult>;
  saveBatchBudgets: (params: {
    totalCapDefault?: number | null;
    warningThresholdPercent?: number;
    categoryDefaults: Record<string, number>;
  }) => Promise<ApiActionResult>;
  setAiChatMessages: (
    next: AiChatMessage[] | ((prev: AiChatMessage[]) => AiChatMessage[]),
  ) => void;
  setAiChatMessagesForChannel: (
    channelId: string,
    next: AiChatMessage[] | ((prev: AiChatMessage[]) => AiChatMessage[]),
  ) => void;
  clearAiChat: () => Promise<void>;
  clearAiChatChannel: (channelId: string) => Promise<void>;
  setBaseCurrency: (currency: CurrencyCode) => Promise<void>;
  setFilter: (patch: Partial<FilterState>) => void;
  resetFilters: () => void;
  addTransaction: (item: TransactionInput) => Promise<ApiActionResult>;
  batchAddTransactions: (items: TransactionInput[]) => Promise<ApiActionResult>;
  updateTransaction: (idOrRow: number | string, item: TransactionInput) => Promise<ApiActionResult>;
  deleteTransaction: (idOrRow: number | string) => Promise<ApiActionResult>;
  addAccount: (accountName: string) => Promise<ApiActionResult>;
  renameAccount: (oldName: string, newName: string) => Promise<ApiActionResult>;
  removeAccountCascade: (accountName: string) => Promise<ApiActionResult>;
  addCategory: (categoryName: string) => Promise<ApiActionResult>;
  renameCategory: (oldName: string, newName: string) => Promise<ApiActionResult>;
  mergeCategories: (sourceCategory: string, targetCategory: string) => Promise<ApiActionResult>;
  removeCategoryCascade: (categoryName: string) => Promise<ApiActionResult>;
  importTransactions: (
    items: Omit<Transaction, 'id' | 'rowNumber'>[],
    mode: 'append' | 'overwrite',
  ) => Promise<ApiActionResult>;
  updateSettings: (patch: Partial<CustomSettings>) => Promise<ApiActionResult>;
  settleReimbursement: (
    txId: number | string,
    settleAccount?: string,
  ) => Promise<ApiActionResult>;
  saveProjects: (projects: ProjectLedger[]) => Promise<void>;
  saveRecurringRules: (rules: RecurringRule[]) => Promise<void>;
  processDueRecurringRules: (
    todayStr?: string,
  ) => Promise<{ autoPosted: number; drafted: number }>;
  confirmPendingRecurringDraft: (draftId: string) => Promise<ApiActionResult>;
  dismissPendingRecurringDraft: (draftId: string) => Promise<void>;
  syncExchangeRates: () => Promise<ExchangeRates>;
  callAI: (
    userMessage: string,
    mediaBase64?: string | null,
    mimeType?: string | null,
    options?: { projectId?: string | null },
  ) => Promise<AIBookkeeperResponse>;
  resetToSeedData: () => Promise<ApiActionResult>;
}

const AI_CHAT_SAVE_DEBOUNCE_MS = 400;
const PET_EXP_THROTTLE_MS = 4000;

let initPromise: Promise<void> | null = null;
let settingsMutationQueue: Promise<unknown> = Promise.resolve();
const aiChatSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
const aiChatPersistEpochs = new Map<string, number>();
let aiChatStorageQueue: Promise<unknown> = Promise.resolve();
let fxApplyEpoch = 0;
let fxSyncInFlightCount = 0;
let lastPetExpAt = 0;

function enqueueSettingsMutation<T>(task: () => Promise<T>): Promise<T> {
  const next = settingsMutationQueue.then(task, task);
  settingsMutationQueue = next.catch(() => {});
  return next;
}

function enqueueAiChatStorage<T>(task: () => Promise<T>): Promise<T> {
  const next = aiChatStorageQueue.then(task, task);
  aiChatStorageQueue = next.catch(() => {});
  return next;
}

function isBudgetConfigEmpty(config?: BudgetConfig): boolean {
  if (!config) return true;
  const hasTotalDefault = typeof config.totalCapDefault === 'number' && config.totalCapDefault > 0;
  const hasTotalOverrides = Object.keys(config.totalCapOverrides ?? {}).length > 0;
  const hasCategoryDefaults = Object.keys(config.categoryDefaults ?? {}).length > 0;
  const hasMonthlyOverrides = Object.keys(config.monthlyOverrides ?? {}).length > 0;
  return !hasTotalDefault && !hasTotalOverrides && !hasCategoryDefaults && !hasMonthlyOverrides;
}

function hasBudgetMonthlyOverrides(config?: BudgetConfig): boolean {
  if (!config) return false;
  return (
    Object.keys(config.totalCapOverrides ?? {}).length > 0 ||
    Object.keys(config.monthlyOverrides ?? {}).length > 0
  );
}

function roundBudgetValue(value: number): number {
  return Math.round(value * 100) / 100;
}

export const useLedgerStore = create<LedgerState>((set, get) => {
  const syncTransactions = async (): Promise<void> => {
    const transactions = await ApiService.getSheetData(true);
    set((state) => ({
      transactions,
      filteredTransactions: filterLedgerTransactions(
        transactions,
        state.filters,
        state.settings.excludedFlowCategories,
      ),
    }));
  };

  const syncSettings = async (syncBaseCurrency = false): Promise<void> => {
    const updatedSettings = await ApiService.getCustomSettings();
    set((state) => ({
      settings: updatedSettings,
      filteredTransactions: filterLedgerTransactions(
        state.transactions,
        state.filters,
        updatedSettings.excludedFlowCategories,
      ),
      ...(syncBaseCurrency
        ? { baseCurrency: (updatedSettings.baseCurrency || state.baseCurrency) as CurrencyCode }
        : {}),
    }));
  };

  const syncSettingsAndTransactions = async (
    mapFilters?: (filters: FilterState) => FilterState,
  ): Promise<void> => {
    const [updatedSettings, transactions] = await Promise.all([
      ApiService.getCustomSettings(),
      ApiService.getSheetData(true),
    ]);
    set((state) => {
      const nextFilters = mapFilters ? mapFilters(state.filters) : state.filters;
      return {
        settings: updatedSettings,
        transactions,
        ...(mapFilters ? { filters: nextFilters } : {}),
        filteredTransactions: filterLedgerTransactions(
          transactions,
          nextFilters,
          updatedSettings.excludedFlowCategories,
        ),
      };
    });
  };

  const awardBookkeepStars = (items: TransactionInput[]): void => {
    const starsEarned = calculateBookkeepStarReward(items);
    if (starsEarned <= 0) return;
    set({
      lastBookkeepCelebration: {
        at: Date.now(),
        starsEarned,
        txCount: items.length,
      },
    });
    console.log(
      `[LedgerStore/awardBookkeepStars] Triggered - Tx:${items.length}, StarsEarned:${starsEarned}`,
    );
    void enqueueSettingsMutation(async () => {
      const currentSettings = get().settings;
      const currentCompanion = sanitizeChiikawaCompanion(currentSettings.chiikawaCompanion);
      const nextCompanion = {
        ...currentCompanion,
        stars: Math.min(Number.MAX_SAFE_INTEGER, currentCompanion.stars + starsEarned),
      };
      const nextSettings: CustomSettings = {
        ...currentSettings,
        chiikawaCompanion: nextCompanion,
      };
      await ApiService.saveCustomSettings(nextSettings);
      await syncSettings();
      console.log(
        `[LedgerStore/awardBookkeepStars] Persisted - Stars:${currentCompanion.stars} -> ${nextCompanion.stars}`,
      );
    }).catch((err) => {
      console.warn(
        '[LedgerStore/awardBookkeepStars] Failed - Non-blocking star reward skipped:',
        err instanceof Error ? err.message : 'unknown',
      );
    });
  };

  return {
  transactions: [],
  filteredTransactions: [],
  settings: DEFAULT_SETTINGS,
  exchangeRates: DEFAULT_EXCHANGE_RATES,
  baseCurrency: 'TWD',
  filters: { ...DEFAULT_FILTERS },
  isLoading: false,
  isSyncingFX: false,
  initialized: false,
  aiChatMessages: [],
  aiChatByChannel: { [GENERAL_AI_CHAT_CHANNEL]: [] },
  budgetToast: null,
  lastBookkeepCelebration: null,

  initialize: async () => {
    if (get().initialized) return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const channelEpochsAtStart = new Map(aiChatPersistEpochs);
      set({ isLoading: true });
      console.log(
        '[LedgerStore/initialize] Start - Loading settings, transactions, cached FX, AI chat channels',
      );
      try {
        const [settingsRes, txRes, cachedFxRes, chatRes] = await Promise.allSettled([
          ApiService.getCustomSettings(),
          ApiService.getSheetData(false),
          ApiService.getCachedExchangeRates(),
          ApiService.getAiChatChannels(),
        ]);

        const nextSettings =
          settingsRes.status === 'fulfilled' ? settingsRes.value : get().settings;
        const txLoaded = txRes.status === 'fulfilled' && Array.isArray(txRes.value);
        const nextTransactions = txLoaded ? txRes.value : get().transactions;
        const cachedFx =
          cachedFxRes.status === 'fulfilled' && cachedFxRes.value?.rates
            ? cachedFxRes.value
            : null;
        const nextFx: ExchangeRates = cachedFx ?? {
          ...DEFAULT_EXCHANGE_RATES,
          rates: { ...DEFAULT_EXCHANGE_RATES.rates },
        };
        if (cachedFxRes.status === 'rejected') {
          console.warn(
            '[LedgerStore/initialize] Warning - Cached FX load failed, using DEFAULT_EXCHANGE_RATES:',
            cachedFxRes.reason instanceof Error ? cachedFxRes.reason.message : 'unknown',
          );
        }

        const chatLoaded =
          chatRes.status === 'fulfilled' &&
          Boolean(chatRes.value) &&
          typeof chatRes.value === 'object' &&
          !Array.isArray(chatRes.value);
        if (chatRes.status === 'rejected') {
          console.warn(
            '[LedgerStore/initialize] Warning - AI chat channels load failed, continuing:',
            chatRes.reason instanceof Error ? chatRes.reason.message : 'unknown',
          );
        }

        const nextBaseCurrency = (nextSettings.baseCurrency || 'TWD') as CurrencyCode;

        set((state) => {
          let mergedChannels = state.aiChatByChannel;
          if (chatLoaded) {
            mergedChannels = { ...state.aiChatByChannel };
            for (const [chKey, msgs] of Object.entries(chatRes.value)) {
              if ((aiChatPersistEpochs.get(chKey) ?? 0) === (channelEpochsAtStart.get(chKey) ?? 0)) {
                mergedChannels[chKey] = msgs;
              }
            }
            if (!Object.prototype.hasOwnProperty.call(mergedChannels, GENERAL_AI_CHAT_CHANNEL)) {
              mergedChannels[GENERAL_AI_CHAT_CHANNEL] = [];
            }
          }
          return {
            settings: nextSettings,
            transactions: nextTransactions,
            filteredTransactions: filterLedgerTransactions(
              nextTransactions,
              state.filters,
              nextSettings.excludedFlowCategories,
            ),
            exchangeRates: nextFx,
            baseCurrency: nextBaseCurrency,
            aiChatByChannel: mergedChannels,
            aiChatMessages: mergedChannels[GENERAL_AI_CHAT_CHANNEL] ?? [],
            isLoading: false,
            initialized: txLoaded,
          };
        });

        if (!txLoaded) {
          console.warn(
            '[LedgerStore/initialize] Warning - Transactions load failed, keeping initialized=false',
          );
        } else {
          console.log(
            `[LedgerStore/initialize] Done - Tx:${nextTransactions.length}, Base:${nextBaseCurrency}, CachedFX:${Boolean(cachedFx)}, Channels:${chatLoaded ? Object.keys(chatRes.value).length : 0}`,
          );
          // Stale-While-Revalidate: refresh live FX in background without blocking cold start
          void (async () => {
            const myEpoch = ++fxApplyEpoch;
            fxSyncInFlightCount += 1;
            set({ isSyncingFX: true });
            console.log('[LedgerStore/initialize] BackgroundFXStart - Fetching live FX rates');
            try {
              const liveFx = await ApiService.getExchangeRates();
              if (fxApplyEpoch === myEpoch && liveFx?.rates) {
                set({ exchangeRates: liveFx });
                console.log(
                  `[LedgerStore/initialize] BackgroundFXDone - Updated:${liveFx.updated}`,
                );
              }
            } catch (err) {
              console.warn(
                '[LedgerStore/initialize] BackgroundFXFailed - Keeping cached/default FX:',
                err instanceof Error ? err.message : 'unknown',
              );
            } finally {
              fxSyncInFlightCount = Math.max(0, fxSyncInFlightCount - 1);
              if (fxSyncInFlightCount === 0) {
                set({ isSyncingFX: false });
              }
            }
          })();
        }
      } catch (err) {
        console.warn('[LedgerStore/initialize] Error -', err);
        set({ isLoading: false, initialized: false });
      } finally {
        initPromise = null;
      }
    })();

    return initPromise;
  },

  refreshAll: async (forceRefresh = true) => {
    const myFxEpoch = ++fxApplyEpoch;
    set({ isLoading: true });
    console.log(`[LedgerStore/refreshAll] Request - Force:${forceRefresh}`);
    try {
      if (forceRefresh) {
        ApiService.clearCache();
      }
      const [settings, transactions, fxResult] = await Promise.all([
        ApiService.getCustomSettings(),
        ApiService.getSheetData(forceRefresh),
        ApiService.getExchangeRates().catch((err) => {
          console.warn(
            '[LedgerStore/refreshAll] FXFailed - Keeping existing exchangeRates:',
            err instanceof Error ? err.message : 'unknown',
          );
          return null;
        }),
      ]);
      set((state) => ({
        settings,
        transactions,
        filteredTransactions: filterLedgerTransactions(
          transactions,
          state.filters,
          settings.excludedFlowCategories,
        ),
        exchangeRates:
          fxResult?.rates && fxApplyEpoch === myFxEpoch ? fxResult : state.exchangeRates,
        baseCurrency: (settings.baseCurrency || state.baseCurrency) as CurrencyCode,
        isLoading: false,
      }));
      console.log(
        `[LedgerStore/refreshAll] Done - Tx:${transactions.length}, FXUpdated:${Boolean(fxResult?.rates)}`,
      );
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  setAiChatMessages: (next) => {
    get().setAiChatMessagesForChannel(GENERAL_AI_CHAT_CHANNEL, next);
  },

  setAiChatMessagesForChannel: (channelId, next) => {
    const channelKey = resolveAiChatChannelKey(channelId);
    const scheduledEpoch = (aiChatPersistEpochs.get(channelKey) ?? 0) + 1;
    aiChatPersistEpochs.set(channelKey, scheduledEpoch);
    let resolvedCount = 0;

    set((state) => {
      const prevMsgs = state.aiChatByChannel[channelKey] ?? [];
      const resolved = typeof next === 'function' ? next(prevMsgs) : next;
      const safeList = Array.isArray(resolved) ? resolved : [];
      resolvedCount = safeList.length;
      const nextMap: AiChatHistoryMap = {
        ...state.aiChatByChannel,
        [channelKey]: safeList,
      };
      return {
        aiChatByChannel: nextMap,
        ...(channelKey === GENERAL_AI_CHAT_CHANNEL ? { aiChatMessages: safeList } : {}),
      };
    });

    const existingTimer = aiChatSaveTimers.get(channelKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
      aiChatSaveTimers.delete(channelKey);
    }

    console.log(
      `[LedgerStore/setAiChatMessagesForChannel] QueuePersist - Channel:${channelKey}, Count:${resolvedCount}, DebounceMs:${AI_CHAT_SAVE_DEBOUNCE_MS}`,
    );

    const timer = setTimeout(() => {
      aiChatSaveTimers.delete(channelKey);
      if ((aiChatPersistEpochs.get(channelKey) ?? 0) !== scheduledEpoch) return;
      const snapshot = get().aiChatByChannel[channelKey] ?? [];
      void enqueueAiChatStorage(async () => {
        if ((aiChatPersistEpochs.get(channelKey) ?? 0) !== scheduledEpoch) return;
        try {
          const res = await ApiService.saveAiChatChannel(channelKey, snapshot);
          console.log(
            `[LedgerStore/setAiChatMessagesForChannel] Persisted - Channel:${channelKey}, Saved:${res?.count ?? snapshot.length}`,
          );
        } catch (err) {
          console.warn(
            `[LedgerStore/setAiChatMessagesForChannel] PersistFailed - Channel:${channelKey},`,
            err instanceof Error ? err.message : 'unknown',
          );
        }
      });
    }, AI_CHAT_SAVE_DEBOUNCE_MS);
    aiChatSaveTimers.set(channelKey, timer);
  },

  clearAiChat: async () => {
    await get().clearAiChatChannel(GENERAL_AI_CHAT_CHANNEL);
  },

  clearAiChatChannel: async (channelId) => {
    const channelKey = resolveAiChatChannelKey(channelId);
    const nextEpoch = (aiChatPersistEpochs.get(channelKey) ?? 0) + 1;
    aiChatPersistEpochs.set(channelKey, nextEpoch);
    const existingTimer = aiChatSaveTimers.get(channelKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
      aiChatSaveTimers.delete(channelKey);
    }
    set((state) => {
      const nextMap: AiChatHistoryMap = { ...state.aiChatByChannel };
      nextMap[channelKey] = [];
      return {
        aiChatByChannel: nextMap,
        ...(channelKey === GENERAL_AI_CHAT_CHANNEL ? { aiChatMessages: [] } : {}),
      };
    });
    console.log(
      `[LedgerStore/clearAiChatChannel] Request - Channel:${channelKey}, CancelledPendingPersist:true`,
    );
    await enqueueAiChatStorage(async () => {
      await ApiService.clearAiChatChannel(channelKey);
      console.log(`[LedgerStore/clearAiChatChannel] Done - Channel:${channelKey}`);
    });
  },

  setBaseCurrency: async (currency: CurrencyCode) => {
    const nextCurrency = currency.trim().toUpperCase() as CurrencyCode;
    return enqueueSettingsMutation(async () => {
      const prevCurrency = get().baseCurrency;
      const prevSettings = get().settings;
      console.log(`[LedgerStore/setBaseCurrency] Update - Currency:${nextCurrency}`);
      set((state) => ({
        baseCurrency: nextCurrency,
        settings: { ...state.settings, baseCurrency: nextCurrency },
      }));
      try {
        await ApiService.saveCustomSettings({
          ...prevSettings,
          baseCurrency: nextCurrency,
        });
      } catch (err) {
        console.warn(
          '[LedgerStore/setBaseCurrency] Rollback - Save failed, restoring previous currency',
        );
        set({
          baseCurrency: prevCurrency,
          settings: prevSettings,
        });
        throw err;
      }
    });
  },

  setFilter: (patch: Partial<FilterState>) => {
    set((state) => {
      const nextFilters: FilterState = { ...state.filters, ...patch };
      if (patch.date) {
        const [y, m] = patch.date.split('-');
        if (y) nextFilters.year = y;
        if (m) nextFilters.month = m;
      } else if (
        patch.date === undefined &&
        ((patch.year !== undefined && patch.year !== state.filters.year) ||
          (patch.month !== undefined && patch.month !== state.filters.month))
      ) {
        nextFilters.date = '';
      }
      return {
        filters: nextFilters,
        filteredTransactions: filterLedgerTransactions(
          state.transactions,
          nextFilters,
          state.settings.excludedFlowCategories,
        ),
      };
    });
  },

  resetFilters: () => {
    console.log('[LedgerStore/resetFilters] Reset - Clearing all filters');
    set((state) => ({
      filters: { ...DEFAULT_FILTERS },
      filteredTransactions: filterLedgerTransactions(
        state.transactions,
        DEFAULT_FILTERS,
        state.settings.excludedFlowCategories,
      ),
    }));
  },

  addTransaction: async (item: TransactionInput) => {
    console.log(`[LedgerStore/addTransaction] Request - Name:${item.name}, Amt:${item.amount}`);
    const res = await ApiService.addTransaction(item);
    await syncTransactions();
    awardBookkeepStars([item]);
    const state = get();
    const alert = evaluateBudgetAlertsAfterTx({
      transactions: state.transactions,
      addedOrUpdatedTxs: [item],
      budgetConfig: state.settings.budgetConfig,
      baseCurrency: state.baseCurrency,
      exchangeRates: state.exchangeRates,
    });
    if (alert) {
      console.log(
        `[LedgerStore/budgetAlert] Triggered - Category:${alert.category}, Status:${alert.status}, Pct:${alert.percentage.toFixed(1)}%`,
      );
      set({ budgetToast: alert });
    }
    return res;
  },

  batchAddTransactions: async (items: TransactionInput[]) => {
    console.log(`[LedgerStore/batchAddTransactions] Request - Count:${items.length}`);
    const res = await ApiService.batchAddTransactions(items);
    await syncTransactions();
    awardBookkeepStars(items);
    const state = get();
    const alert = evaluateBudgetAlertsAfterTx({
      transactions: state.transactions,
      addedOrUpdatedTxs: items,
      budgetConfig: state.settings.budgetConfig,
      baseCurrency: state.baseCurrency,
      exchangeRates: state.exchangeRates,
    });
    if (alert) {
      console.log(
        `[LedgerStore/budgetAlert] Triggered - Category:${alert.category}, Status:${alert.status}, Pct:${alert.percentage.toFixed(1)}%`,
      );
      set({ budgetToast: alert });
    }
    return res;
  },

  updateTransaction: async (idOrRow: number | string, item: TransactionInput) => {
    console.log(`[LedgerStore/updateTransaction] Request - Target:${idOrRow}`);
    const res = await ApiService.updateTransaction(idOrRow, item);
    await syncTransactions();
    const state = get();
    const alert = evaluateBudgetAlertsAfterTx({
      transactions: state.transactions,
      addedOrUpdatedTxs: [item],
      budgetConfig: state.settings.budgetConfig,
      baseCurrency: state.baseCurrency,
      exchangeRates: state.exchangeRates,
    });
    if (alert) {
      console.log(
        `[LedgerStore/budgetAlert] Triggered - Category:${alert.category}, Status:${alert.status}, Pct:${alert.percentage.toFixed(1)}%`,
      );
      set({ budgetToast: alert });
    }
    return res;
  },

  deleteTransaction: async (idOrRow: number | string) => {
    console.log(`[LedgerStore/deleteTransaction] Request - Target:${idOrRow}`);
    const res = await ApiService.deleteTransaction(idOrRow);
    await syncTransactions();
    return res;
  },

  addAccount: async (accountName: string) => {
    const clean = accountName.trim();
    if (!clean) throw new Error('請輸入帳戶名稱');
    return enqueueSettingsMutation(async () => {
      const current = get().settings;
      if (current.accounts.includes(clean)) {
        throw new Error(`帳戶「${clean}」已存在`);
      }
      const nextAccounts = [...current.accounts, clean];
      console.log(`[LedgerStore/addAccount] Request - Account:${clean}`);
      const res = await ApiService.saveCustomSettings({
        ...current,
        accounts: nextAccounts,
      });
      await syncSettings();
      return res;
    });
  },

  renameAccount: async (oldName: string, newName: string) => {
    const oldClean = oldName.trim();
    const newClean = newName.trim();
    return enqueueSettingsMutation(async () => {
      console.log(`[LedgerStore/renameAccount] Request - ${oldClean} -> ${newClean}`);
      const res = await ApiService.renameAccount(oldClean, newClean);
      await syncSettingsAndTransactions((filters) =>
        filters.account.trim() === oldClean ? { ...filters, account: newClean } : filters,
      );
      return res;
    });
  },

  removeAccountCascade: async (accountName: string) => {
    const cleanTarget = accountName.trim();
    return enqueueSettingsMutation(async () => {
      const current = get().settings;
      if (current.accounts.length <= 1) {
        throw new Error('至少需保留 1 個帳戶');
      }
      console.log(`[LedgerStore/removeAccountCascade] Request - Account:${cleanTarget}`);
      const res = await ApiService.deleteAccountCascade(cleanTarget);
      await syncSettingsAndTransactions((filters) =>
        filters.account.trim() === cleanTarget ? { ...filters, account: 'ALL' } : filters,
      );
      return res;
    });
  },

  addCategory: async (categoryName: string) => {
    const clean = categoryName.trim();
    if (!clean) throw new Error('請輸入分類名稱');
    return enqueueSettingsMutation(async () => {
      const current = get().settings;
      if (current.categories.includes(clean)) {
        throw new Error(`分類「${clean}」已存在`);
      }
      const nextCategories = [...current.categories, clean];
      console.log(`[LedgerStore/addCategory] Request - Category:${clean}`);
      const res = await ApiService.saveCustomSettings({
        ...current,
        categories: nextCategories,
      });
      await syncSettings();
      return res;
    });
  },

  renameCategory: async (oldName: string, newName: string) => {
    const oldClean = oldName.trim();
    const newClean = newName.trim();
    return enqueueSettingsMutation(async () => {
      console.log(`[LedgerStore/renameCategory] Request - ${oldClean} -> ${newClean}`);
      const res = await ApiService.renameCategory(oldClean, newClean);
      await syncSettingsAndTransactions((filters) =>
        filters.category.trim() === oldClean ? { ...filters, category: newClean } : filters,
      );
      return res;
    });
  },

  mergeCategories: async (sourceCategory: string, targetCategory: string) => {
    const sourceClean = sourceCategory.trim();
    const targetClean = targetCategory.trim();
    return enqueueSettingsMutation(async () => {
      console.log(`[LedgerStore/mergeCategories] Request - ${sourceClean} -> ${targetClean}`);
      const res = await ApiService.mergeCategories(sourceClean, targetClean);
      await syncSettingsAndTransactions((filters) =>
        filters.category.trim() === sourceClean ? { ...filters, category: targetClean } : filters,
      );
      return res;
    });
  },

  removeCategoryCascade: async (categoryName: string) => {
    const cleanTarget = categoryName.trim();
    return enqueueSettingsMutation(async () => {
      const current = get().settings;
      if (current.categories.length <= 1) {
        throw new Error('至少需保留 1 個分類');
      }
      console.log(`[LedgerStore/removeCategoryCascade] Request - Category:${cleanTarget}`);
      const res = await ApiService.deleteCategoryCascade(cleanTarget);
      await syncSettingsAndTransactions((filters) =>
        filters.category.trim() === cleanTarget ? { ...filters, category: 'ALL' } : filters,
      );
      return res;
    });
  },

  importTransactions: async (
    items: Omit<Transaction, 'id' | 'rowNumber'>[],
    mode: 'append' | 'overwrite',
  ) => {
    console.log(`[LedgerStore/importTransactions] Request - Mode:${mode}, Count:${items.length}`);
    const res = await ApiService.importTransactions(items, mode);
    await syncSettingsAndTransactions();
    return res;
  },

  dismissBudgetToast: () => {
    set({ budgetToast: null });
  },

  setChiikawaCharacter: async (character: ChiikawaMascotSetting) => {
    return enqueueSettingsMutation(async () => {
      const currentSettings = get().settings;
      const currentCompanion = sanitizeChiikawaCompanion(currentSettings.chiikawaCompanion);
      const nextCompanion = sanitizeChiikawaCompanion({
        ...currentCompanion,
        character,
      });
      const nextSettings: CustomSettings = {
        ...currentSettings,
        chiikawaCompanion: nextCompanion,
      };
      console.log(
        `[LedgerStore/setChiikawaCharacter] Update - Character:${nextCompanion.character}`,
      );
      set({ settings: nextSettings });
      try {
        await ApiService.saveCustomSettings(nextSettings);
        await syncSettings();
      } catch (err) {
        console.warn(
          '[LedgerStore/setChiikawaCharacter] Rollback - Save failed, restoring previous settings:',
          err instanceof Error ? err.message : 'unknown',
        );
        set({ settings: currentSettings });
        throw err;
      }
    });
  },

  feedChiikawaSnack: async (snackId: ChiikawaSnackId) => {
    return enqueueSettingsMutation(async () => {
      const currentSettings = get().settings;
      const currentCompanion = sanitizeChiikawaCompanion(currentSettings.chiikawaCompanion);
      const result = applyFeedSnack(currentCompanion, snackId);
      if (!result.ok) {
        console.log(
          `[LedgerStore/feedChiikawaSnack] Denied - Snack:${snackId}, Reason:${result.reason}, Missing:${result.missingStars ?? 0}`,
        );
        return {
          ok: false,
          reason: result.reason,
          missingStars: result.missingStars,
          expGain: 0,
          starsLeft: currentCompanion.stars,
        };
      }
      const nextSettings: CustomSettings = {
        ...currentSettings,
        chiikawaCompanion: result.next,
      };
      console.log(
        `[LedgerStore/feedChiikawaSnack] Feed - Snack:${snackId}, ExpGain:${result.expGain}, StarsLeft:${result.next.stars}`,
      );
      set({ settings: nextSettings });
      try {
        await ApiService.saveCustomSettings(nextSettings);
        await syncSettings();
        return {
          ok: true,
          expGain: result.expGain,
          starsLeft: result.next.stars,
        };
      } catch (err) {
        console.warn(
          '[LedgerStore/feedChiikawaSnack] Rollback - Save failed, restoring previous companion state:',
          err instanceof Error ? err.message : 'unknown',
        );
        set({ settings: currentSettings });
        throw err;
      }
    });
  },

  recordChiikawaPet: async () => {
    const now = Date.now();
    const currentCompanion = sanitizeChiikawaCompanion(get().settings.chiikawaCompanion);
    if (now - lastPetExpAt < PET_EXP_THROTTLE_MS) {
      console.log(
        `[LedgerStore/recordChiikawaPet] Throttled - ElapsedMs:${now - lastPetExpAt}, Exp:${currentCompanion.intimacyExp}`,
      );
      return { gained: false, intimacyExp: currentCompanion.intimacyExp };
    }
    lastPetExpAt = now;
    return enqueueSettingsMutation(async () => {
      const latestSettings = get().settings;
      const latestCompanion = sanitizeChiikawaCompanion(latestSettings.chiikawaCompanion);
      const nextCompanion = applyPetInteraction(latestCompanion);
      const nextSettings: CustomSettings = {
        ...latestSettings,
        chiikawaCompanion: nextCompanion,
      };
      console.log(
        `[LedgerStore/recordChiikawaPet] Pet - Exp:${latestCompanion.intimacyExp} -> ${nextCompanion.intimacyExp}`,
      );
      set({ settings: nextSettings });
      try {
        await ApiService.saveCustomSettings(nextSettings);
        await syncSettings();
        return { gained: true, intimacyExp: nextCompanion.intimacyExp };
      } catch (err) {
        console.warn(
          '[LedgerStore/recordChiikawaPet] Rollback - Save failed, restoring previous companion state:',
          err instanceof Error ? err.message : 'unknown',
        );
        set({ settings: latestSettings });
        return { gained: false, intimacyExp: latestCompanion.intimacyExp };
      }
    });
  },

  updateBudgetConfig: async (nextConfig: BudgetConfig) => {
    return enqueueSettingsMutation(async () => {
      const current = get().settings;
      const sanitized = sanitizeBudgetConfig(nextConfig, get().baseCurrency);
      const nextSettings: CustomSettings = { ...current };
      if (sanitized) {
        nextSettings.budgetConfig = sanitized;
      } else {
        delete nextSettings.budgetConfig;
      }
      console.log(
        `[LedgerStore/updateBudgetConfig] Request - Currency:${sanitized?.currency ?? 'none'}`,
      );
      const res = await ApiService.saveCustomSettings(nextSettings);
      await syncSettings();
      return res;
    });
  },

  setCategoryBudget: async ({ category, amount, scope, yearMonth }) => {
    const cleanCat = (category || '').trim();
    if (!isBudgetEligibleCategory(cleanCat, get().settings.excludedFlowCategories)) {
      throw new Error(`分類「${cleanCat || '未命名'}」不適用預算設定`);
    }
    return enqueueSettingsMutation(async () => {
      const { settings, baseCurrency, exchangeRates } = get();
      const currentConfig = sanitizeBudgetConfig(settings.budgetConfig, baseCurrency);
      const baseConfig =
        !currentConfig || isBudgetConfigEmpty(currentConfig)
          ? createEmptyBudgetConfig(baseCurrency)
          : currentConfig;

      const nextDefaults = { ...(baseConfig.categoryDefaults ?? {}) };
      const nextOverrides: Record<string, Record<string, number>> = {};
      for (const [ym, map] of Object.entries(baseConfig.monthlyOverrides ?? {})) {
        nextOverrides[ym] = { ...map };
      }

      const targetYm = (yearMonth || getLocalDateStr().slice(0, 7)).trim();
      const numAmt = Number(amount);

      if (!Number.isFinite(numAmt) || numAmt <= 0) {
        if (scope === 'month') {
          if (nextOverrides[targetYm]) {
            delete nextOverrides[targetYm][cleanCat];
            if (Object.keys(nextOverrides[targetYm]).length === 0) {
              delete nextOverrides[targetYm];
            }
          }
        } else {
          delete nextDefaults[cleanCat];
        }
      } else {
        const storedAmt = roundBudgetValue(
          convertCurrency(numAmt, baseCurrency, baseConfig.currency, exchangeRates),
        );
        if (scope === 'month') {
          nextOverrides[targetYm] = {
            ...(nextOverrides[targetYm] ?? {}),
            [cleanCat]: storedAmt,
          };
        } else {
          nextDefaults[cleanCat] = storedAmt;
        }
      }

      const nextConfig = sanitizeBudgetConfig(
        {
          ...baseConfig,
          categoryDefaults: nextDefaults,
          monthlyOverrides: nextOverrides,
        },
        baseCurrency,
      );

      console.log(
        `[LedgerStore/setCategoryBudget] Request - Cat:${cleanCat}, Scope:${scope}, Amt:${numAmt} ${baseCurrency}`,
      );
      const res = await ApiService.saveCustomSettings({
        ...settings,
        budgetConfig: nextConfig,
      });
      await syncSettings();
      return res;
    });
  },

  clearCategoryBudget: async ({ category, scope, yearMonth }) => {
    const cleanCat = (category || '').trim();
    return enqueueSettingsMutation(async () => {
      const { settings, baseCurrency } = get();
      const currentConfig = sanitizeBudgetConfig(settings.budgetConfig, baseCurrency);
      if (!currentConfig) {
        return { success: true, message: '尚無預算設定' };
      }

      const nextDefaults = { ...(currentConfig.categoryDefaults ?? {}) };
      const nextOverrides: Record<string, Record<string, number>> = {};
      for (const [ym, map] of Object.entries(currentConfig.monthlyOverrides ?? {})) {
        nextOverrides[ym] = { ...map };
      }

      const targetYm = (yearMonth || getLocalDateStr().slice(0, 7)).trim();
      if (scope === 'month') {
        if (nextOverrides[targetYm]) {
          delete nextOverrides[targetYm][cleanCat];
          if (Object.keys(nextOverrides[targetYm]).length === 0) {
            delete nextOverrides[targetYm];
          }
        }
      } else {
        delete nextDefaults[cleanCat];
      }

      const nextConfig = sanitizeBudgetConfig(
        {
          ...currentConfig,
          categoryDefaults: nextDefaults,
          monthlyOverrides: nextOverrides,
        },
        baseCurrency,
      );

      console.log(
        `[LedgerStore/clearCategoryBudget] Request - Cat:${cleanCat}, Scope:${scope}, YM:${targetYm}`,
      );
      const res = await ApiService.saveCustomSettings({
        ...settings,
        budgetConfig: nextConfig,
      });
      await syncSettings();
      return res;
    });
  },

  setTotalBudgetCap: async ({ amount, scope, yearMonth }) => {
    return enqueueSettingsMutation(async () => {
      const { settings, baseCurrency, exchangeRates } = get();
      const currentConfig = sanitizeBudgetConfig(settings.budgetConfig, baseCurrency);
      const baseConfig =
        !currentConfig || isBudgetConfigEmpty(currentConfig)
          ? createEmptyBudgetConfig(baseCurrency)
          : currentConfig;

      const targetYm = (yearMonth || getLocalDateStr().slice(0, 7)).trim();
      const nextCapOverrides = { ...(baseConfig.totalCapOverrides ?? {}) };
      let nextCapDefault = baseConfig.totalCapDefault ?? null;

      if (amount === null || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
        if (scope === 'month') {
          delete nextCapOverrides[targetYm];
        } else {
          nextCapDefault = null;
        }
      } else {
        const storedAmt = roundBudgetValue(
          convertCurrency(Number(amount), baseCurrency, baseConfig.currency, exchangeRates),
        );
        if (scope === 'month') {
          nextCapOverrides[targetYm] = storedAmt;
        } else {
          nextCapDefault = storedAmt;
        }
      }

      const nextConfig = sanitizeBudgetConfig(
        {
          ...baseConfig,
          totalCapDefault: nextCapDefault,
          totalCapOverrides: nextCapOverrides,
        },
        baseCurrency,
      );

      console.log(
        `[LedgerStore/setTotalBudgetCap] Request - Scope:${scope}, Amt:${amount} ${baseCurrency}`,
      );
      const res = await ApiService.saveCustomSettings({
        ...settings,
        budgetConfig: nextConfig,
      });
      await syncSettings();
      return res;
    });
  },

  saveBatchBudgets: async ({ totalCapDefault, warningThresholdPercent, categoryDefaults }) => {
    return enqueueSettingsMutation(async () => {
      const { settings, baseCurrency, exchangeRates } = get();
      const currentConfig = sanitizeBudgetConfig(settings.budgetConfig, baseCurrency);
      const keepExistingCurrency =
        currentConfig !== undefined && hasBudgetMonthlyOverrides(currentConfig);
      const targetCurrency = keepExistingCurrency ? currentConfig.currency : baseCurrency;

      const nextDefaults: Record<string, number> = {};
      for (const [rawCat, rawVal] of Object.entries(categoryDefaults ?? {})) {
        const cat = rawCat.trim();
        const num = Number(rawVal);
        if (
          !isBudgetEligibleCategory(cat, settings.excludedFlowCategories) ||
          !Number.isFinite(num) ||
          num <= 0
        ) {
          continue;
        }
        nextDefaults[cat] = roundBudgetValue(
          convertCurrency(num, baseCurrency, targetCurrency, exchangeRates),
        );
      }

      let nextCapDefault: number | null = null;
      if (
        totalCapDefault !== null &&
        totalCapDefault !== undefined &&
        Number.isFinite(Number(totalCapDefault)) &&
        Number(totalCapDefault) > 0
      ) {
        nextCapDefault = roundBudgetValue(
          convertCurrency(Number(totalCapDefault), baseCurrency, targetCurrency, exchangeRates),
        );
      }

      const nextConfig = sanitizeBudgetConfig(
        {
          currency: targetCurrency,
          warningThresholdPercent:
            warningThresholdPercent ??
            currentConfig?.warningThresholdPercent ??
            DEFAULT_BUDGET_WARNING_THRESHOLD,
          totalCapDefault: nextCapDefault,
          totalCapOverrides: keepExistingCurrency ? currentConfig?.totalCapOverrides ?? {} : {},
          categoryDefaults: nextDefaults,
          monthlyOverrides: keepExistingCurrency ? currentConfig?.monthlyOverrides ?? {} : {},
        },
        baseCurrency,
      );

      console.log(
        `[LedgerStore/saveBatchBudgets] Request - Currency:${targetCurrency}, Categories:${Object.keys(nextDefaults).length}, TotalCap:${nextCapDefault}`,
      );
      const res = await ApiService.saveCustomSettings({
        ...settings,
        budgetConfig: nextConfig,
      });
      await syncSettings();
      return res;
    });
  },

  updateSettings: async (patch: Partial<CustomSettings>) => {
    return enqueueSettingsMutation(async () => {
      const merged: CustomSettings = {
        ...get().settings,
        ...patch,
      };
      console.log('[LedgerStore/updateSettings] Request - Updating custom settings');
      const res = await ApiService.saveCustomSettings(merged);
      await syncSettings(true);
      return res;
    });
  },

  settleReimbursement: async (txId: number | string, settleAccount?: string) => {
    const target = String(txId).trim();
    const originalTx = get().transactions.find(
      (tx) => String(tx.id) === target || (tx.id === undefined && String(tx.rowNumber) === target),
    );
    if (!originalTx) {
      throw new Error('找不到該筆代墊紀錄');
    }
    if (originalTx.reimbursementStatus === 'settled') {
      console.log(`[LedgerStore/settleReimbursement] Skip - Already settled txId=${originalTx.id}`);
      return { success: true, id: originalTx.id, message: '該筆代墊款已結清' };
    }

    const updatedOriginal: TransactionInput = {
      date: originalTx.date,
      time: originalTx.time,
      account: originalTx.account,
      name: originalTx.name,
      category: originalTx.category,
      currency: originalTx.currency,
      amount: originalTx.amount,
      note: originalTx.note,
      ...(originalTx.tags?.length ? { tags: [...originalTx.tags] } : {}),
      ...(originalTx.projectId ? { projectId: originalTx.projectId } : {}),
      ...(originalTx.splitGroupId ? { splitGroupId: originalTx.splitGroupId } : {}),
      reimbursementStatus: 'settled',
      ...(originalTx.invoiceNo ? { invoiceNo: originalTx.invoiceNo } : {}),
      ...(originalTx.recurringRuleId ? { recurringRuleId: originalTx.recurringRuleId } : {}),
      ...(originalTx.recurringDueDate ? { recurringDueDate: originalTx.recurringDueDate } : {}),
    };

    const rollbackOriginal: TransactionInput = {
      ...updatedOriginal,
      ...(originalTx.reimbursementStatus
        ? { reimbursementStatus: originalTx.reimbursementStatus }
        : {}),
    };
    if (!originalTx.reimbursementStatus) {
      delete rollbackOriginal.reimbursementStatus;
    }

    const settlementInput = buildReimbursementSettlementInput(originalTx, {
      account: settleAccount,
    });

    console.log(
      `[LedgerStore/settleReimbursement] Start - origId=${originalTx.id}, settleAccount=${settlementInput.account}, amount=${settlementInput.amount}`,
    );

    await ApiService.updateTransaction(originalTx.id, updatedOriginal);
    let addRes: ApiActionResult;
    try {
      addRes = await ApiService.addTransaction(settlementInput);
    } catch (err) {
      console.warn(
        '[LedgerStore/settleReimbursement] Rollback - Settlement add failed, restoring original status',
      );
      await ApiService.updateTransaction(originalTx.id, rollbackOriginal).catch(() => {});
      throw err;
    }

    await syncTransactions();
    console.log(
      `[LedgerStore/settleReimbursement] Done - origId=${originalTx.id}, settlementId=${addRes.id}`,
    );
    return addRes;
  },

  saveProjects: async (projects: ProjectLedger[]) => {
    await enqueueSettingsMutation(async () => {
      const current = get().settings;
      console.log(`[LedgerStore/saveProjects] Request - Count:${projects.length}`);
      await ApiService.saveCustomSettings({
        ...current,
        projects,
      });
      await syncSettings();
    });
  },

  saveRecurringRules: async (rules: RecurringRule[]) => {
    await enqueueSettingsMutation(async () => {
      const current = get().settings;
      console.log(`[LedgerStore/saveRecurringRules] Request - Count:${rules.length}`);
      await ApiService.saveCustomSettings({
        ...current,
        recurringRules: rules,
      });
      await syncSettings();
    });
  },

  processDueRecurringRules: async (todayStr?: string) => {
    return enqueueSettingsMutation(async () => {
      const effectiveToday = todayStr?.trim() || getLocalDateStr();
      const currentSettings = get().settings;
      const rules = currentSettings.recurringRules ?? [];
      const existingPendingDrafts = currentSettings.pendingRecurringDrafts ?? [];
      const existingTransactions = get().transactions;

      if (rules.length === 0) {
        return { autoPosted: 0, drafted: 0 };
      }

      const evaluation = evaluateDueRecurringRules({
        rules,
        existingTransactions,
        existingPendingDrafts,
        todayStr: effectiveToday,
      });

      const rulesChanged = JSON.stringify(evaluation.updatedRules) !== JSON.stringify(rules);
      const hasNewDrafts = evaluation.newPendingDrafts.length > 0;
      const hasAutoPosts = evaluation.autoPostInputs.length > 0;

      if (hasAutoPosts) {
        await ApiService.batchAddTransactions(evaluation.autoPostInputs);
      }
      if (hasNewDrafts || rulesChanged) {
        await ApiService.saveCustomSettings({
          ...currentSettings,
          recurringRules: evaluation.updatedRules,
          pendingRecurringDrafts: [...existingPendingDrafts, ...evaluation.newPendingDrafts],
        });
      }

      if (hasAutoPosts || hasNewDrafts || rulesChanged) {
        await syncSettingsAndTransactions();
      }

      console.log(
        `[LedgerStore/processDueRecurringRules] Done - today=${effectiveToday}, autoPosted=${evaluation.autoPostInputs.length}, drafted=${evaluation.newPendingDrafts.length}`,
      );
      return {
        autoPosted: evaluation.autoPostInputs.length,
        drafted: evaluation.newPendingDrafts.length,
      };
    });
  },

  confirmPendingRecurringDraft: async (draftId: string) => {
    return enqueueSettingsMutation(async () => {
      const currentSettings = get().settings;
      const drafts = currentSettings.pendingRecurringDrafts ?? [];
      const target = drafts.find((d) => d.id === draftId);
      if (!target) {
        console.log(`[LedgerStore/confirmPendingRecurringDraft] NotFound - draftId=${draftId}`);
        return { success: false, message: '找不到該筆待確認週期草稿' };
      }

      console.log(
        `[LedgerStore/confirmPendingRecurringDraft] Start - draftId=${draftId}, ruleId=${target.ruleId}, due=${target.dueDate}`,
      );
      const addRes = await ApiService.addTransaction(target.input);
      const nextDrafts = drafts.filter((d) => d.id !== draftId);
      await ApiService.saveCustomSettings({
        ...currentSettings,
        pendingRecurringDrafts: nextDrafts,
      });
      await syncSettingsAndTransactions();
      console.log(`[LedgerStore/confirmPendingRecurringDraft] Done - draftId=${draftId}, txId=${addRes.id}`);
      return addRes;
    });
  },

  dismissPendingRecurringDraft: async (draftId: string) => {
    await enqueueSettingsMutation(async () => {
      const currentSettings = get().settings;
      const drafts = currentSettings.pendingRecurringDrafts ?? [];
      const nextDrafts = drafts.filter((d) => d.id !== draftId);
      if (nextDrafts.length === drafts.length) {
        return;
      }
      console.log(`[LedgerStore/dismissPendingRecurringDraft] Remove - draftId=${draftId}`);
      await ApiService.saveCustomSettings({
        ...currentSettings,
        pendingRecurringDrafts: nextDrafts,
      });
      await syncSettings();
    });
  },

  syncExchangeRates: async () => {
    const myEpoch = ++fxApplyEpoch;
    fxSyncInFlightCount += 1;
    set({ isSyncingFX: true });
    console.log('[LedgerStore/syncExchangeRates] Start - Fetching live FX rates');
    try {
      const exchangeRates = await ApiService.getExchangeRates();
      if (fxApplyEpoch === myEpoch) {
        set({ exchangeRates });
      }
      console.log(`[LedgerStore/syncExchangeRates] Done - Updated:${exchangeRates.updated}`);
      return exchangeRates;
    } finally {
      fxSyncInFlightCount = Math.max(0, fxSyncInFlightCount - 1);
      if (fxSyncInFlightCount === 0) {
        set({ isSyncingFX: false });
      }
    }
  },

  callAI: async (
    userMessage: string,
    mediaBase64?: string | null,
    mimeType?: string | null,
    options?: { projectId?: string | null },
  ) => {
    const projectLabel = options?.projectId?.trim() || GENERAL_AI_CHAT_CHANNEL;
    console.log(
      `[LedgerStore/callAI] Request - Project:${projectLabel}, MsgLen:${(userMessage || '').length}, HasMedia:${Boolean(mediaBase64)}, Mime:${mimeType ?? 'none'}`,
    );
    return ApiService.callGeminiBookkeeper(userMessage, mediaBase64, mimeType, options);
  },

  resetToSeedData: async () => {
    set({ isLoading: true });
    console.log('[LedgerStore/resetToSeedData] Request - Resetting to default seed data');
    try {
      const res = await ApiService.resetSeedData();
      const [settings, transactions] = await Promise.all([
        ApiService.getCustomSettings(),
        ApiService.getSheetData(true),
      ]);
      set({
        settings,
        transactions,
        filters: { ...DEFAULT_FILTERS },
        filteredTransactions: filterLedgerTransactions(transactions, DEFAULT_FILTERS),
        baseCurrency: (settings.baseCurrency || 'TWD') as CurrencyCode,
        budgetToast: null,
        lastBookkeepCelebration: null,
        isLoading: false,
      });
      return res;
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },
};
});
