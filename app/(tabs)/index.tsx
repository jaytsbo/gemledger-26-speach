import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Href, useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  Calendar,
  Check,
  Filter,
  FolderKanban,
  HandCoins,
  Landmark,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NetWorthHeroCard } from '@/components/NetWorthHeroCard';
import { OverviewProjectsStrip } from '@/components/overview/OverviewProjectsStrip';
import { OverviewStatusChips } from '@/components/overview/OverviewStatusChips';
import { SplitGroupCard } from '@/components/SplitGroupCard';
import { GroupedCardPosition, TransactionCard } from '@/components/TransactionCard';
import { ChiikawaCharacterSprite } from '@/components/chiikawa/ChiikawaCharacterSprite';
import { CyberNeuralBackground } from '@/components/ui/CyberNeuralBackground';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { SettingsGearButton } from '@/components/ui/SettingsGearButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useScreenActive } from '@/hooks/useScreenActive';
import { syncSafeToSpendWidget } from '@/services/widgetBridge';
import { useLedgerStore } from '@/store/useLedgerStore';
import { useAppTheme } from '@/theme/ThemeContext';
import { Transaction } from '@/types/ledger';
import {
  HomeTimeMode,
  computeKPIStats,
  deriveHomeTimeSelection,
  extractAvailableTimeBuckets,
  groupTransactionsByDate,
  isExcludedFlowTransaction,
} from '@/utils/analytics';
import {
  DisplayDateSection,
  groupTransactionsForDisplay,
  LedgerDisplayRow,
} from '@/utils/splitGroupDisplay';
import { computeMonthlyBudgetSummary } from '@/utils/budget';
import { convertCurrency, formatMoney } from '@/utils/currency';
import { getLocalDateOffset } from '@/utils/dateTime';
import { isMascotVisible } from '@/utils/chiikawaCompanion';
import { computeProjectBreakdown } from '@/utils/reimbursement';
import { computeSafeToSpendView } from '@/utils/safeToSpend';

type PickerType = 'time' | 'account' | 'category' | 'project' | null;

const TIME_TABS: { key: HomeTimeMode; label: string }[] = [
  { key: 'recent', label: '近兩日' },
  { key: 'year', label: '年' },
  { key: 'month', label: '月' },
  { key: 'day', label: '日' },
];

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function formatDateHeader(
  dateStr: string,
  todayStr: string,
  yesterdayStr: string,
): { title: string; badge?: string } {
  let badge: string | undefined;
  if (dateStr === todayStr) badge = '今天';
  else if (dateStr === yesterdayStr) badge = '昨天';

  const parts = dateStr.split('-').map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    const wd = WEEKDAYS[dt.getDay()];
    return { title: `${dateStr} (${wd})`, badge };
  }
  return { title: dateStr, badge };
}

export default function HomeScreen() {
  const router = useRouter();
  const {
    colors,
    isDark,
    isFintech,
    isCyberpunk,
    isChiikawa,
    showHudReticle,
    borderWidth,
    radius,
  } = useAppTheme();

  const transactions = useLedgerStore((s) => s.transactions);
  const filteredTransactions = useLedgerStore((s) => s.filteredTransactions);
  const settings = useLedgerStore((s) => s.settings);
  const companion = settings.chiikawaCompanion;
  const exchangeRates = useLedgerStore((s) => s.exchangeRates);
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const filters = useLedgerStore((s) => s.filters);
  const isLoading = useLedgerStore((s) => s.isLoading);
  const initialized = useLedgerStore((s) => s.initialized);
  const setFilter = useLedgerStore((s) => s.setFilter);
  const resetFilters = useLedgerStore((s) => s.resetFilters);
  const refreshAll = useLedgerStore((s) => s.refreshAll);

  const [activePicker, setActivePicker] = useState<PickerType>(null);
  const [timeMode, setTimeMode] = useState<HomeTimeMode>('recent');
  const [selectedTimeValue, setSelectedTimeValue] = useState<string>('RECENT');
  const [pickerTimeTab, setPickerTimeTab] = useState<HomeTimeMode>('recent');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [todayKey, setTodayKey] = useState(() => getLocalDateOffset(0));
  const [yesterdayKey, setYesterdayKey] = useState(() => getLocalDateOffset(-1));
  const [searchExpanded, setSearchExpanded] = useState(() =>
    Boolean(filters.searchQuery.trim()),
  );
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const searchInputRef = useRef<TextInput | null>(null);
  const isActive = useScreenActive();
  const [reduceMotion, setReduceMotion] = useState(false);
  const chipPulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(enabled);
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (!isActive || !isCyberpunk || reduceMotion) {
      chipPulse.stopAnimation();
      chipPulse.setValue(1);
      return;
    }
    const useNative = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(chipPulse, {
          toValue: 0.75,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(chipPulse, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [chipPulse, isActive, isCyberpunk, reduceMotion]);

  useFocusEffect(
    useCallback(() => {
      const nextToday = getLocalDateOffset(0);
      const nextYesterday = getLocalDateOffset(-1);
      setTodayKey((prev) => (prev !== nextToday ? nextToday : prev));
      setYesterdayKey((prev) => (prev !== nextYesterday ? nextYesterday : prev));
    }, []),
  );

  useEffect(() => {
    const derived = deriveHomeTimeSelection(filters);
    if (derived.timeMode !== timeMode || derived.selectedTimeValue !== selectedTimeValue) {
      console.log(
        `[HomeScreen/filterSync] Sync - Mode:${derived.timeMode}, Value:${derived.selectedTimeValue}`,
      );
      setTimeMode(derived.timeMode);
      setSelectedTimeValue(derived.selectedTimeValue);
    }
  }, [filters, timeMode, selectedTimeValue]);

  const expandToAllPeriod = useMemo(
    () =>
      Boolean(filters.searchQuery.trim()) ||
      filters.account !== 'ALL' ||
      filters.category !== 'ALL' ||
      (filters.flow ?? 'ALL') !== 'ALL' ||
      Boolean(filters.tag) ||
      Boolean(filters.projectId && filters.projectId !== 'ALL') ||
      Boolean(filters.reimbursementOnly),
    [
      filters.searchQuery,
      filters.account,
      filters.category,
      filters.flow,
      filters.tag,
      filters.projectId,
      filters.reimbursementOnly,
    ],
  );

  const displayTransactions = useMemo(() => {
    if (timeMode === 'recent' && !expandToAllPeriod) {
      return filteredTransactions.filter(
        (tx) => tx.date === todayKey || tx.date === yesterdayKey,
      );
    }
    return filteredTransactions;
  }, [filteredTransactions, timeMode, expandToAllPeriod, todayKey, yesterdayKey]);

  useEffect(() => {
    if (filters.searchQuery.trim().length > 0) {
      setSearchExpanded(true);
    }
  }, [filters.searchQuery]);

  const hasSearchQuery = filters.searchQuery.trim().length > 0;
  const isSearchVisible = searchExpanded || hasSearchQuery;

  const handleToggleSearch = useCallback(() => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setSearchExpanded((prev) => {
      const next = !prev;
      console.log(`[HomeScreen/toggleSearch] Action - Expanded:${next}`);
      if (next) {
        setTimeout(() => {
          searchInputRef.current?.focus();
        }, 60);
      }
      return next;
    });
  }, []);

  const kpiStats = useMemo(
    () =>
      computeKPIStats(
        displayTransactions,
        baseCurrency,
        exchangeRates,
        transactions,
        settings.excludedFlowCategories,
      ),
    [displayTransactions, baseCurrency, exchangeRates, transactions, settings.excludedFlowCategories],
  );

  const currentYearMonth = todayKey.slice(0, 7);
  const currentMonthBudgetSummary = useMemo(
    () =>
      computeMonthlyBudgetSummary({
        transactions,
        categories: settings.categories,
        budgetConfig: settings.budgetConfig,
        yearMonth: currentYearMonth,
        baseCurrency,
        exchangeRates,
        todayStr: todayKey,
        excludedFlowCategories: settings.excludedFlowCategories,
      }),
    [
      transactions,
      settings.categories,
      settings.budgetConfig,
      settings.excludedFlowCategories,
      currentYearMonth,
      baseCurrency,
      exchangeRates,
      todayKey,
    ],
  );

  const safeToSpendView = useMemo(
    () => computeSafeToSpendView(currentMonthBudgetSummary),
    [currentMonthBudgetSummary],
  );

  useEffect(() => {
    if (!initialized) return;
    syncSafeToSpendWidget({
      dailyAllowance: safeToSpendView.dailyAllowance,
      remainingBudget: safeToSpendView.remainingBudget,
      daysRemaining: safeToSpendView.daysRemaining,
      currency: safeToSpendView.currency,
      hasBudget: safeToSpendView.hasBudget,
      updatedAt: new Date().toISOString(),
    });
  }, [
    initialized,
    safeToSpendView.dailyAllowance,
    safeToSpendView.remainingBudget,
    safeToSpendView.daysRemaining,
    safeToSpendView.currency,
    safeToSpendView.hasBudget,
  ]);

  const handleOpenBudgetSetup = useCallback(() => {
    console.log('[HomeScreen/openBudget] Navigate - /(tabs)/budget');
    router.push('/(tabs)/budget' as Href);
  }, [router]);

  const handleOpenRecurring = useCallback(() => {
    console.log('[HomeScreen/openRecurring] Navigate - /recurring');
    router.push('/recurring' as Href);
  }, [router]);

  const handleManageProjects = useCallback(() => {
    console.log('[HomeScreen/manageProjects] Navigate - /settings');
    router.push('/settings' as Href);
  }, [router]);

  const handleToggleReimbFilter = useCallback(() => {
    const next = !filters.reimbursementOnly;
    console.log(`[HomeScreen/statusChipReimb] Toggle - Active:${next}`);
    setFilter({ reimbursementOnly: next });
  }, [filters.reimbursementOnly, setFilter]);

  const handleSelectProjectFromStrip = useCallback(
    (projectId: string) => {
      const nextId = filters.projectId === projectId ? undefined : projectId;
      console.log(
        `[HomeScreen/projectStripFilter] Toggle - ProjectId:${nextId ?? 'ALL'}`,
      );
      setFilter({ projectId: nextId });
    },
    [filters.projectId, setFilter],
  );

  const handleQuickAddProject = useCallback(
    (projectId: string) => {
      console.log(
        `[HomeScreen/projectStripQuickAdd] Navigate - /quick-add?mode=ai&projectId=${projectId}`,
      );
      router.push({
        pathname: '/quick-add',
        params: { mode: 'ai', projectId },
      });
    },
    [router],
  );

  const displaySections = useMemo(
    () =>
      groupTransactionsForDisplay(
        groupTransactionsByDate(displayTransactions),
        baseCurrency,
        exchangeRates,
      ),
    [displayTransactions, baseCurrency, exchangeRates],
  );

  const isWeb = Platform.OS === 'web';
  const totalDisplayCells = useMemo(
    () => displaySections.reduce((sum, s) => sum + s.data.length + 2, 0),
    [displaySections],
  );

  const {
    years: availableYears,
    months: availableMonths,
    days: availableDays,
  } = useMemo(() => extractAvailableTimeBuckets(transactions), [transactions]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (timeMode !== 'recent') count += 1;
    if (filters.account !== 'ALL') count += 1;
    if (filters.category !== 'ALL') count += 1;
    if ((filters.flow ?? 'ALL') !== 'ALL') count += 1;
    if (filters.searchQuery.trim()) count += 1;
    if (filters.tag) count += 1;
    if (filters.projectId && filters.projectId !== 'ALL') count += 1;
    if (filters.reimbursementOnly) count += 1;
    return count;
  }, [
    timeMode,
    filters.account,
    filters.category,
    filters.flow,
    filters.searchQuery,
    filters.tag,
    filters.projectId,
    filters.reimbursementOnly,
  ]);

  const hasActiveFilters = activeFilterCount > 0;

  const pendingReimbursementCount = useMemo(
    () =>
      displayTransactions.reduce(
        (sum, tx) => (tx.reimbursementStatus === 'pending' ? sum + 1 : sum),
        0,
      ),
    [displayTransactions],
  );

  // Global status chips computed across ALL transactions (not truncated to recent 2 days)
  const pendingReimbStats = useMemo(() => {
    let count = 0;
    let totalBase = 0;
    for (const tx of transactions) {
      if (tx.reimbursementStatus === 'pending') {
        count += 1;
        totalBase += Math.abs(
          convertCurrency(tx.amount, tx.currency || 'TWD', baseCurrency, exchangeRates),
        );
      }
    }
    return { count, totalBase: Math.round(totalBase * 100) / 100 };
  }, [transactions, baseCurrency, exchangeRates]);

  const pendingRecurringCount = settings.pendingRecurringDrafts?.length ?? 0;

  const projectsList = useMemo(() => settings.projects ?? [], [settings.projects]);
  const projectBreakdownStats = useMemo(
    () =>
      computeProjectBreakdown(
        transactions,
        projectsList,
        baseCurrency,
        exchangeRates,
        settings.excludedFlowCategories,
      ),
    [
      transactions,
      projectsList,
      baseCurrency,
      exchangeRates,
      settings.excludedFlowCategories,
    ],
  );
  const activeProjectName = useMemo(() => {
    if (!filters.projectId || filters.projectId === 'ALL') return '';
    return projectsList.find((p) => p.id === filters.projectId)?.name ?? filters.projectId;
  }, [filters.projectId, projectsList]);

  const timePillLabel = useMemo(() => {
    if (timeMode === 'recent') {
      return expandToAllPeriod ? '時間: 全部期間' : '時間: 近兩日';
    }
    return `時間: ${selectedTimeValue}`;
  }, [timeMode, selectedTimeValue, expandToAllPeriod]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshError(null);
    const nextToday = getLocalDateOffset(0);
    const nextYesterday = getLocalDateOffset(-1);
    setTodayKey(nextToday);
    setYesterdayKey(nextYesterday);
    console.log('[HomeScreen/refresh] Request - Pull-to-refresh');
    try {
      await refreshAll(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '重新整理失敗，請稍後再試';
      console.warn('[HomeScreen/refresh] Error -', msg);
      setRefreshError(msg);
    } finally {
      setRefreshing(false);
    }
  };

  const handleReset = useCallback(() => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    console.log('[HomeScreen/reset] Action - Resetting timeMode and store filters');
    setTimeMode('recent');
    setSelectedTimeValue('RECENT');
    resetFilters();
  }, [resetFilters]);

  const handleOpenTimePicker = useCallback(() => {
    setPickerTimeTab(timeMode);
    setActivePicker('time');
  }, [timeMode]);

  const handleSelectPickerOption = (value: string) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    if (activePicker === 'time') {
      console.log(`[HomeScreen/selectTime] Update - Mode:${pickerTimeTab}, Value:${value}`);
      setTimeMode(pickerTimeTab);
      setSelectedTimeValue(value);
      if (pickerTimeTab === 'recent') {
        setFilter({ year: 'ALL', month: 'ALL', date: '' });
      } else if (pickerTimeTab === 'year') {
        setFilter({ year: value, month: 'ALL', date: '' });
      } else if (pickerTimeTab === 'month') {
        const [year, month] = value.split('-');
        setFilter({ year: year || 'ALL', month: month || 'ALL', date: '' });
      } else if (pickerTimeTab === 'day') {
        setFilter({ date: value });
      }
    } else if (activePicker === 'account') {
      setFilter({ account: value });
    } else if (activePicker === 'category') {
      setFilter({ category: value });
    } else if (activePicker === 'project') {
      setFilter({ projectId: value === 'ALL' ? undefined : value });
    }
    setActivePicker(null);
  };

  const pickerConfig = useMemo(() => {
    if (activePicker === 'time') {
      if (pickerTimeTab === 'recent') {
        return {
          title: '篩選時間',
          selected: timeMode === 'recent' ? 'RECENT' : '',
          options: [{ value: 'RECENT', label: '近兩日（今天與昨天）' }],
        };
      }
      if (pickerTimeTab === 'year') {
        return {
          title: '篩選時間',
          selected: timeMode === 'year' ? selectedTimeValue : '',
          options: availableYears.map((y) => ({ value: y, label: `${y} 年` })),
        };
      }
      if (pickerTimeTab === 'month') {
        return {
          title: '篩選時間',
          selected: timeMode === 'month' ? selectedTimeValue : '',
          options: availableMonths.map((ym) => ({ value: ym, label: ym })),
        };
      }
      return {
        title: '篩選時間',
        selected: timeMode === 'day' ? selectedTimeValue : '',
        options: availableDays.map((d) => {
          const tag = d === todayKey ? ' (今天)' : d === yesterdayKey ? ' (昨天)' : '';
          return { value: d, label: `${d}${tag}` };
        }),
      };
    }
    if (activePicker === 'account') {
      return {
        title: '篩選帳戶',
        selected: filters.account,
        options: [
          { value: 'ALL', label: '全部帳戶' },
          ...settings.accounts.map((acc) => ({ value: acc, label: acc })),
        ],
      };
    }
    if (activePicker === 'category') {
      return {
        title: '篩選分類',
        selected: filters.category,
        options: [
          { value: 'ALL', label: '全部分類' },
          ...settings.categories.map((cat) => ({ value: cat, label: cat })),
        ],
      };
    }
    if (activePicker === 'project') {
      return {
        title: '篩選專案',
        selected: filters.projectId || 'ALL',
        options: [
          { value: 'ALL', label: '全部專案' },
          ...projectsList.map((proj) => ({ value: proj.id, label: proj.name })),
        ],
      };
    }
    return null;
  }, [
    activePicker,
    pickerTimeTab,
    timeMode,
    selectedTimeValue,
    availableYears,
    availableMonths,
    availableDays,
    todayKey,
    yesterdayKey,
    filters.account,
    filters.category,
    filters.projectId,
    settings.accounts,
    settings.categories,
    projectsList,
  ]);

  const listHeader = useMemo(
    () => (
      <View style={styles.headerContent}>
        {/* Top App Bar */}
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <View
              style={[
                styles.titleAccent,
                {
                  backgroundColor: colors.primary,
                  shadowColor: colors.primary,
                  shadowOpacity: isCyberpunk ? 0.7 : 0,
                  borderRadius: isChiikawa ? 3 : 2,
                },
              ]}
            />
            <Text style={[styles.brandTitle, { color: colors.text }]}>GemLedger</Text>
            {isChiikawa ? (
              <View
                style={[
                  styles.versionChip,
                  {
                    backgroundColor: colors.accentBg,
                    borderColor: colors.accentGlow,
                    borderRadius: 999,
                  },
                ]}
              >
                <Sparkles size={10} color={colors.accent} />
                <Text
                  style={[
                    styles.versionChipText,
                    styles.sansFont,
                    { color: colors.accent },
                  ]}
                >
                  暖心
                </Text>
              </View>
            ) : isCyberpunk ? (
              <Animated.View
                style={[
                  styles.versionChip,
                  {
                    backgroundColor: colors.accentBg,
                    borderColor: colors.accent,
                    borderRadius: 4,
                    opacity: chipPulse,
                  },
                ]}
              >
                <Sparkles size={10} color={colors.accent} />
                <Text style={[styles.versionChipText, { color: colors.accent }]}>
                  AI 26
                </Text>
              </Animated.View>
            ) : (
              <View
                style={[
                  styles.versionChip,
                  {
                    backgroundColor: colors.primaryBg,
                    borderColor: colors.primaryGlow,
                    borderRadius: 999,
                  },
                ]}
              >
                <Sparkles size={10} color={colors.primary} />
                <Text
                  style={[
                    styles.versionChipText,
                    styles.sansFont,
                    { color: colors.primary },
                  ]}
                >
                  AI 26
                </Text>
              </View>
            )}
          </View>

          <View style={styles.topBarActions}>
            <SpringPressable
              onPress={handleToggleSearch}
              hitSlop={4}
              pressedScale={0.93}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel="搜尋交易"
              accessibilityState={{ expanded: isSearchVisible }}
              style={[
                styles.headerIconBtn,
                {
                  backgroundColor:
                    isSearchVisible || hasSearchQuery ? colors.primaryBg : colors.surface,
                  borderColor:
                    isSearchVisible || hasSearchQuery ? colors.primary : colors.cardBorder,
                  borderRadius: radius.md,
                  borderWidth,
                },
              ]}
            >
              <Search
                size={17}
                color={
                  isSearchVisible || hasSearchQuery ? colors.primary : colors.textSecondary
                }
              />
            </SpringPressable>
            <SettingsGearButton />
          </View>
        </View>

        {/* Net Worth Hero Card (3-col KPI + Sole Pending Reimbursement Lip) */}
        <NetWorthHeroCard
          stats={kpiStats}
          safeToSpend={safeToSpendView}
          onPressSetupBudget={handleOpenBudgetSetup}
          pendingReimbCount={pendingReimbStats.count}
          pendingReimbTotal={pendingReimbStats.totalBase}
          isReimbFilterActive={Boolean(filters.reimbursementOnly)}
          onToggleReimbFilter={handleToggleReimbFilter}
        />

        {refreshError ? (
          <View
            style={[
              styles.refreshErrorBanner,
              {
                backgroundColor: colors.expenseBg,
                borderColor: colors.expense,
                borderRadius: radius.md,
                borderWidth,
              },
            ]}
          >
            <AlertTriangle size={15} color={colors.expense} />
            <Text
              style={[
                styles.refreshErrorText,
                !isCyberpunk && styles.sansFont,
                { color: colors.expense },
              ]}
            >
              {refreshError}
            </Text>
            <Pressable
              onPress={() => setRefreshError(null)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="關閉錯誤訊息"
            >
              <X size={15} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {/* Collapsible Search Bar */}
        {isSearchVisible ? (
          <View
            style={[
              styles.searchContainer,
              {
                backgroundColor: colors.inputBg,
                borderColor: filters.searchQuery ? colors.primary : colors.cardBorder,
                borderRadius: radius.card,
                borderWidth,
              },
            ]}
          >
            <Search
              size={16}
              color={filters.searchQuery ? colors.primary : colors.textMuted}
            />
            <TextInput
              ref={searchInputRef}
              value={filters.searchQuery}
              onChangeText={(text) => setFilter({ searchQuery: text })}
              placeholder="搜尋品項、備註、帳戶或金額..."
              placeholderTextColor={colors.textMuted}
              style={[styles.searchInput, { color: colors.text }]}
              returnKeyType="search"
              accessibilityLabel="搜尋交易明細"
            />
            <Pressable
              onPress={() => {
                if (filters.searchQuery) {
                  setFilter({ searchQuery: '' });
                } else {
                  setSearchExpanded(false);
                }
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={filters.searchQuery ? '清除搜尋' : '收合搜尋欄'}
            >
              <X size={16} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {/* Dynamic Contextual Status Chips (recurring drafts only; reimbursement now lives in Hero lip) */}
        <OverviewStatusChips
          pendingReimbCount={0}
          pendingReimbTotal={0}
          pendingRecurringCount={pendingRecurringCount}
          baseCurrency={baseCurrency}
          isReimbFilterActive={Boolean(filters.reimbursementOnly)}
          onToggleReimbFilter={handleToggleReimbFilter}
          onOpenRecurring={handleOpenRecurring}
        />

        {/* Active Projects Strip with 1-tap AI Project Chat entry */}
        <OverviewProjectsStrip
          projects={projectsList}
          projectStats={projectBreakdownStats}
          baseCurrency={baseCurrency}
          activeProjectId={
            filters.projectId && filters.projectId !== 'ALL'
              ? filters.projectId
              : undefined
          }
          onSelectProject={handleSelectProjectFromStrip}
          onQuickAddProject={handleQuickAddProject}
          onManageProjects={handleManageProjects}
        />

        {/* Timeline Section Title with collapsible Filter toggle (all themes) */}
        <View style={styles.timelineTitleRow}>
          <View style={styles.timelineTitleLeft}>
            <Filter
              size={isFintech ? 14 : 13}
              color={isFintech ? colors.textMuted : colors.accent}
            />
            {isFintech ? (
              <>
                <Text style={[styles.timelineTitle, styles.sansFont, { color: colors.text }]}>
                  交易明細
                </Text>
                <Text style={[styles.timelineTxCount, { color: colors.textMuted }]}>
                  {`${displayTransactions.length} 筆`}
                </Text>
              </>
            ) : (
              <>
                <Text
                  style={[
                    styles.timelineTitle,
                    !isCyberpunk && styles.sansFont,
                    { color: colors.textSecondary },
                  ]}
                >
                  交易明細時間軸
                </Text>
                <Text
                  style={[
                    styles.timelineTxCount,
                    isCyberpunk && { fontFamily: MONO_FONT },
                    { color: colors.textMuted },
                  ]}
                >
                  {`${displayTransactions.length} 筆`}
                </Text>
              </>
            )}
          </View>

          <SpringPressable
            onPress={() => setFiltersExpanded((prev) => !prev)}
            hitSlop={4}
            pressedScale={0.95}
            haptic="selection"
            accessibilityRole="button"
            accessibilityState={{ expanded: filtersExpanded || hasActiveFilters }}
            accessibilityLabel="展開或收合篩選條件"
            style={[
              styles.fintechFilterToggle,
              {
                backgroundColor:
                  filtersExpanded || hasActiveFilters
                    ? colors.primaryBg
                    : isFintech
                      ? colors.card
                      : colors.surface,
                borderColor:
                  filtersExpanded || hasActiveFilters ? colors.primary : colors.cardBorder,
                borderRadius: isCyberpunk ? radius.sm : 999,
                borderWidth,
              },
            ]}
          >
            <Filter
              size={13}
              color={
                filtersExpanded || hasActiveFilters ? colors.primary : colors.textSecondary
              }
            />
            <Text
              style={[
                styles.filterPillText,
                !isCyberpunk && styles.sansFont,
                {
                  color:
                    filtersExpanded || hasActiveFilters
                      ? colors.primary
                      : colors.textSecondary,
                },
              ]}
            >
              {activeFilterCount > 0 ? `篩選 (${activeFilterCount})` : '篩選'}
            </Text>
          </SpringPressable>
        </View>

        {/* Horizontal Filter Pills (collapsed by default on all themes unless expanded or active) */}
        {filtersExpanded || hasActiveFilters ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterPillsRow}
          >
          <SpringPressable
            onPress={handleOpenTimePicker}
            pressedScale={0.95}
            haptic="selection"
            accessibilityRole="button"
            accessibilityLabel={timePillLabel}
            style={[
              styles.filterPill,
              {
                backgroundColor:
                  timeMode !== 'recent' ? colors.primaryBg : colors.surface,
                borderColor:
                  timeMode !== 'recent' ? colors.primary : colors.cardBorder,
                borderRadius: isCyberpunk ? radius.sm : 999,
                borderWidth,
              },
            ]}
          >
            <Calendar
              size={12}
              color={timeMode !== 'recent' ? colors.primary : colors.textSecondary}
            />
            <Text
              style={[
                styles.filterPillText,
                !isCyberpunk && styles.sansFont,
                {
                  color: timeMode !== 'recent' ? colors.primary : colors.textSecondary,
                },
              ]}
            >
              {timePillLabel}
            </Text>
          </SpringPressable>

          <SpringPressable
            onPress={() => setActivePicker('account')}
            pressedScale={0.95}
            haptic="selection"
            accessibilityRole="button"
            accessibilityLabel={filters.account === 'ALL' ? '篩選帳戶' : `帳戶 ${filters.account}`}
            style={[
              styles.filterPill,
              {
                backgroundColor:
                  filters.account !== 'ALL' ? colors.primaryBg : colors.surface,
                borderColor:
                  filters.account !== 'ALL' ? colors.primary : colors.cardBorder,
                borderRadius: isCyberpunk ? radius.sm : 999,
                borderWidth,
              },
            ]}
          >
            <Landmark
              size={12}
              color={filters.account !== 'ALL' ? colors.primary : colors.textSecondary}
            />
            <Text
              style={[
                styles.filterPillText,
                !isCyberpunk && styles.sansFont,
                {
                  color: filters.account !== 'ALL' ? colors.primary : colors.textSecondary,
                },
              ]}
            >
              {filters.account === 'ALL'
                ? '帳戶: 全部'
                : `${filters.account}`}
            </Text>
          </SpringPressable>

          <SpringPressable
            onPress={() => setActivePicker('category')}
            pressedScale={0.95}
            haptic="selection"
            accessibilityRole="button"
            accessibilityLabel={
              filters.category === 'ALL' ? '篩選分類' : `分類 ${filters.category}`
            }
            style={[
              styles.filterPill,
              {
                backgroundColor:
                  filters.category !== 'ALL' ? colors.primaryBg : colors.surface,
                borderColor:
                  filters.category !== 'ALL' ? colors.primary : colors.cardBorder,
                borderRadius: isCyberpunk ? radius.sm : 999,
                borderWidth,
              },
            ]}
          >
            <Tag
              size={12}
              color={filters.category !== 'ALL' ? colors.primary : colors.textSecondary}
            />
            <Text
              style={[
                styles.filterPillText,
                !isCyberpunk && styles.sansFont,
                {
                  color: filters.category !== 'ALL' ? colors.primary : colors.textSecondary,
                },
              ]}
            >
              {filters.category === 'ALL'
                ? '分類: 全部'
                : `${filters.category}`}
            </Text>
          </SpringPressable>

          <SpringPressable
            onPress={() => {
              const next = !filters.reimbursementOnly;
              console.log(`[HomeScreen/reimbursementFilter] Toggle - Active:${next}`);
              setFilter({ reimbursementOnly: next });
            }}
            pressedScale={0.95}
            haptic="selection"
            accessibilityRole="button"
            accessibilityState={{ selected: Boolean(filters.reimbursementOnly) }}
            accessibilityLabel="篩選待收回代墊款"
            style={[
              styles.filterPill,
              {
                backgroundColor: filters.reimbursementOnly
                  ? colors.warningBg
                  : colors.surface,
                borderColor: filters.reimbursementOnly
                  ? colors.warning
                  : colors.cardBorder,
                borderRadius: isCyberpunk ? radius.sm : 999,
                borderWidth,
              },
            ]}
          >
            <HandCoins
              size={12}
              color={filters.reimbursementOnly ? colors.warning : colors.textSecondary}
            />
            <Text
              style={[
                styles.filterPillText,
                !isCyberpunk && styles.sansFont,
                {
                  color: filters.reimbursementOnly
                    ? colors.warning
                    : colors.textSecondary,
                },
              ]}
            >
              待收回代墊
            </Text>
            {pendingReimbursementCount > 0 && !filters.reimbursementOnly ? (
              <View
                style={[
                  styles.filterPendingDot,
                  { backgroundColor: colors.warning },
                ]}
              />
            ) : null}
          </SpringPressable>

          {projectsList.length > 0 && (
            <SpringPressable
              onPress={() => setActivePicker('project')}
              pressedScale={0.95}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel={
                activeProjectName ? `專案 ${activeProjectName}` : '篩選專案'
              }
              style={[
                styles.filterPill,
                {
                  backgroundColor: activeProjectName ? colors.primaryBg : colors.surface,
                  borderColor: activeProjectName ? colors.primary : colors.cardBorder,
                  borderRadius: isCyberpunk ? radius.sm : 999,
                  borderWidth,
                },
              ]}
            >
              <FolderKanban
                size={12}
                color={activeProjectName ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.filterPillText,
                  !isCyberpunk && styles.sansFont,
                  {
                    color: activeProjectName ? colors.primary : colors.textSecondary,
                  },
                ]}
              >
                {activeProjectName ? activeProjectName : '專案: 全部'}
              </Text>
            </SpringPressable>
          )}

          {Boolean(filters.tag) && (
            <SpringPressable
              onPress={() => {
                console.log('[HomeScreen/clearTag] Reset - Clearing tag filter');
                setFilter({ tag: undefined });
              }}
              pressedScale={0.95}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel={`清除標籤 ${filters.tag} 篩選`}
              style={[
                styles.filterPill,
                {
                  backgroundColor: colors.primaryBg,
                  borderColor: colors.primary,
                  borderRadius: isCyberpunk ? radius.sm : 999,
                  borderWidth,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterPillText,
                  !isCyberpunk && styles.sansFont,
                  { color: colors.primary },
                ]}
              >
                #{filters.tag}
              </Text>
              <X size={12} color={colors.primary} />
            </SpringPressable>
          )}

          {(filters.flow === 'expense' || filters.flow === 'income') && (
            <SpringPressable
              onPress={() => {
                console.log('[HomeScreen/clearFlow] Reset - Clearing flow filter');
                setFilter({ flow: 'ALL' });
              }}
              pressedScale={0.95}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel={`清除${filters.flow === 'expense' ? '僅支出' : '僅收入'}篩選`}
              style={[
                styles.filterPill,
                {
                  backgroundColor:
                    filters.flow === 'expense' ? colors.expenseBg : colors.incomeBg,
                  borderColor:
                    filters.flow === 'expense' ? colors.expense : colors.income,
                  borderRadius: isCyberpunk ? radius.sm : 999,
                  borderWidth,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterPillText,
                  !isCyberpunk && styles.sansFont,
                  {
                    color:
                      filters.flow === 'expense' ? colors.expense : colors.income,
                  },
                ]}
              >
                {filters.flow === 'expense' ? '僅支出' : '僅收入'}
              </Text>
              <X
                size={12}
                color={filters.flow === 'expense' ? colors.expense : colors.income}
              />
            </SpringPressable>
          )}

          {hasActiveFilters && (
            <SpringPressable
              onPress={handleReset}
              pressedScale={0.95}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel="重置篩選"
              style={[
                styles.filterPill,
                {
                  backgroundColor: colors.expenseBg,
                  borderColor: colors.expense,
                  borderRadius: isCyberpunk ? radius.sm : 999,
                  borderWidth,
                },
              ]}
            >
              <RotateCcw size={12} color={colors.expense} />
              <Text
                style={[
                  styles.filterPillText,
                  !isCyberpunk && styles.sansFont,
                  { color: colors.expense },
                ]}
              >
                重置篩選
              </Text>
            </SpringPressable>
          )}
          </ScrollView>
        ) : null}
      </View>
    ),
    [
      colors,
      chipPulse,
      isDark,
      isFintech,
      isCyberpunk,
      isChiikawa,
      borderWidth,
      radius,
      kpiStats,
      safeToSpendView,
      handleOpenBudgetSetup,
      isSearchVisible,
      hasSearchQuery,
      handleToggleSearch,
      refreshError,
      filters.searchQuery,
      filters.account,
      filters.category,
      filters.flow,
      filters.tag,
      filters.reimbursementOnly,
      projectsList.length,
      activeProjectName,
      setFilter,
      handleOpenTimePicker,
      timeMode,
      timePillLabel,
      hasActiveFilters,
      activeFilterCount,
      pendingReimbursementCount,
      pendingReimbStats.count,
      pendingReimbStats.totalBase,
      pendingRecurringCount,
      projectsList,
      projectBreakdownStats,
      filters.projectId,
      filtersExpanded,
      baseCurrency,
      handleToggleReimbFilter,
      handleOpenRecurring,
      handleSelectProjectFromStrip,
      handleQuickAddProject,
      handleManageProjects,
      displayTransactions.length,
      handleReset,
    ],
  );

  const keyExtractor = useCallback((item: LedgerDisplayRow) => item.key, []);

  const renderSectionHeader = useCallback(
    ({ section }: { section: DisplayDateSection }) => {
      const { title, badge } = formatDateHeader(section.date, todayKey, yesterdayKey);
      let dailyExpense = 0;
      let dailyIncome = 0;
      let sectionPendingCount = 0;

      const collectTx = (tx: Transaction) => {
        if (tx.reimbursementStatus === 'pending') {
          sectionPendingCount += 1;
        }
        // Reimbursement Exclusion Invariant: skip excluded categories & reimbursement records
        if (isExcludedFlowTransaction(tx, settings.excludedFlowCategories)) return;
        const converted = convertCurrency(
          tx.amount,
          tx.currency || 'TWD',
          baseCurrency,
          exchangeRates,
        );
        if (converted < 0) dailyExpense += Math.abs(converted);
        else if (converted > 0) dailyIncome += converted;
      };

      for (const row of section.data) {
        if (row.kind === 'splitGroup') {
          for (const subTx of row.items) collectTx(subTx);
        } else {
          collectTx(row.transaction);
        }
      }

      const showDailySummary = dailyExpense > 0 || dailyIncome > 0;

      return (
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLeft}>
            <Text
              style={[
                styles.sectionDateText,
                !isCyberpunk && styles.sansFont,
                { color: colors.textSecondary },
              ]}
            >
              {title}
            </Text>
            {Boolean(badge) && (
              <View
                style={[
                  styles.dayBadge,
                  {
                    backgroundColor: colors.primaryBg,
                    borderColor: isFintech ? 'transparent' : colors.primaryGlow,
                    borderRadius: isCyberpunk ? 4 : 999,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayBadgeText,
                    !isCyberpunk && styles.sansFont,
                    { color: colors.primary },
                  ]}
                >
                  {badge}
                </Text>
              </View>
            )}
            {sectionPendingCount > 0 ? (
              <View
                style={[
                  styles.sectionPendingBadge,
                  {
                    backgroundColor: colors.warningBg,
                    borderColor: isDark
                      ? 'rgba(251, 191, 36, 0.35)'
                      : 'rgba(180, 83, 9, 0.25)',
                    borderRadius: isCyberpunk ? 4 : 999,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sectionPendingBadgeText,
                    isCyberpunk && { fontFamily: MONO_FONT },
                    { color: colors.warning },
                  ]}
                >
                  {`代墊中 ${sectionPendingCount}`}
                </Text>
              </View>
            ) : null}
          </View>

          {showDailySummary ? (
            <View style={styles.sectionDailyTotals}>
              {dailyIncome > 0 ? (
                <Text
                  style={[
                    styles.sectionDailyText,
                    isCyberpunk && { fontFamily: MONO_FONT },
                    { color: colors.income },
                  ]}
                  numberOfLines={1}
                >
                  {`+${formatMoney(dailyIncome, baseCurrency)}`}
                </Text>
              ) : null}
              {dailyExpense > 0 ? (
                <Text
                  style={[
                    styles.sectionDailyText,
                    isCyberpunk && { fontFamily: MONO_FONT },
                    { color: colors.textMuted },
                  ]}
                  numberOfLines={1}
                >
                  {`-${formatMoney(dailyExpense, baseCurrency)}`}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      );
    },
    [
      todayKey,
      yesterdayKey,
      baseCurrency,
      exchangeRates,
      settings.excludedFlowCategories,
      colors.textSecondary,
      colors.textMuted,
      colors.income,
      colors.warning,
      colors.warningBg,
      colors.primaryBg,
      colors.primaryGlow,
      colors.primary,
      isDark,
      isFintech,
      isCyberpunk,
    ],
  );

  const renderItem = useCallback(
    ({
      item,
      index,
      section,
    }: {
      item: LedgerDisplayRow;
      index: number;
      section: DisplayDateSection;
    }) => {
      const hasPendingReimb =
        item.kind === 'splitGroup'
          ? item.items.some((tx) => tx.reimbursementStatus === 'pending')
          : item.transaction.reimbursementStatus === 'pending';

      const totalRows = section.data.length;
      const groupedPosition: GroupedCardPosition =
        totalRows <= 1
          ? 'single'
          : index === 0
            ? 'first'
            : index === totalRows - 1
              ? 'last'
              : 'middle';

      const rowBottomGapStyle =
        groupedPosition === 'first' || groupedPosition === 'middle'
          ? styles.txItemGroupedNoGap
          : styles.txItemWrapper;

      const cardNode =
        item.kind === 'splitGroup' ? (
          <SplitGroupCard
            group={item}
            baseCurrency={baseCurrency}
            exchangeRates={exchangeRates}
            groupedPosition={groupedPosition}
          />
        ) : (
          <TransactionCard
            transaction={item.transaction}
            baseCurrency={baseCurrency}
            exchangeRates={exchangeRates}
            groupedPosition={groupedPosition}
          />
        );

      if (hasPendingReimb) {
        const isFirstLike = groupedPosition === 'single' || groupedPosition === 'first';
        const isLastLike = groupedPosition === 'single' || groupedPosition === 'last';
        return (
          <View
            style={[
              rowBottomGapStyle,
              styles.fintechPendingTxWrapper,
              {
                borderLeftColor: colors.warning,
                backgroundColor: isDark
                  ? 'rgba(251, 191, 36, 0.055)'
                  : 'rgba(180, 83, 9, 0.035)',
                borderTopRightRadius: isFirstLike ? radius.card : 0,
                borderBottomRightRadius: isLastLike ? radius.card : 0,
                borderTopLeftRadius: isFirstLike ? 6 : 0,
                borderBottomLeftRadius: isLastLike ? 6 : 0,
              },
            ]}
          >
            {item.kind === 'splitGroup' ? (
              <View style={styles.fintechPendingSplitEyebrow}>
                <View
                  style={[
                    styles.pendingSummaryDot,
                    { backgroundColor: colors.warning },
                  ]}
                />
                <Text
                  style={[
                    styles.fintechPendingSplitText,
                    isCyberpunk && { fontFamily: MONO_FONT },
                    { color: colors.warning },
                  ]}
                >
                  含代墊中明細
                </Text>
              </View>
            ) : null}
            {cardNode}
          </View>
        );
      }

      return <View style={rowBottomGapStyle}>{cardNode}</View>;
    },
    [baseCurrency, exchangeRates, isCyberpunk, isDark, colors.warning, radius.card],
  );

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <CyberNeuralBackground />
      <SectionList<LedgerDisplayRow, DisplayDateSection>
        style={[styles.transparentBg, styles.sectionList]}
        sections={displaySections}
        keyExtractor={keyExtractor}
        initialNumToRender={isWeb ? Math.max(totalDisplayCells, 60) : 12}
        maxToRenderPerBatch={isWeb ? 60 : 10}
        windowSize={isWeb ? 21 : 7}
        removeClippedSubviews={false}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.listContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
        renderSectionHeader={renderSectionHeader}
        renderItem={renderItem}
        ListEmptyComponent={
          isLoading && !initialized ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>
                載入帳務資料中...
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.emptyCard,
                {
                  backgroundColor: colors.card,
                  borderRadius: radius.card,
                  borderWidth,
                  borderColor: isCyberpunk ? colors.accent : colors.cardBorder,
                  ...(!isCyberpunk
                    ? {
                        shadowColor: colors.shadow,
                        shadowOffset: { width: 0, height: isFintech ? 3 : 6 },
                        shadowOpacity: isDark
                          ? isFintech
                            ? 0.22
                            : 0.28
                          : isFintech
                            ? 0.05
                            : 0.08,
                        shadowRadius: isFintech ? 10 : 14,
                        elevation: isFintech ? 2 : 3,
                      }
                    : null),
                },
              ]}
            >
              {showHudReticle ? <HudReticle variant="accent" /> : null}
              {isChiikawa && isMascotVisible(companion?.character) ? (
                <ChiikawaCharacterSprite
                  character={companion.character}
                  mood="idle"
                  size={68}
                />
              ) : null}
              <Text
                style={[
                  styles.emptyTitle,
                  !isCyberpunk && styles.sansFont,
                  { color: colors.text },
                ]}
              >
                {hasActiveFilters ? '查無符合條件的交易' : '尚無記帳資料'}
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>
                {hasActiveFilters
                  ? '試著調整關鍵字或重置篩選條件。'
                  : '點擊下方「+」按鈕快速記一筆或使用 AI 智慧記帳！'}
              </Text>
              {hasActiveFilters ? (
                <Pressable
                  onPress={handleReset}
                  accessibilityRole="button"
                  accessibilityLabel="清除所有篩選"
                  style={[
                    styles.emptyActionBtn,
                    {
                      backgroundColor: colors.primary,
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <RotateCcw size={14} color={colors.onPrimary} />
                  <Text
                    style={[
                      styles.emptyActionText,
                      !isCyberpunk && styles.sansFont,
                      { color: colors.onPrimary },
                    ]}
                  >
                    清除所有篩選
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => router.push('/quick-add')}
                  accessibilityRole="button"
                  accessibilityLabel="立即記一筆"
                  style={[
                    styles.emptyActionBtn,
                    {
                      backgroundColor: colors.primary,
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <Plus size={14} color={colors.onPrimary} />
                  <Text
                    style={[
                      styles.emptyActionText,
                      !isCyberpunk && styles.sansFont,
                      { color: colors.onPrimary },
                    ]}
                  >
                    立即記一筆
                  </Text>
                </Pressable>
              )}
            </View>
          )
        }
      />

      {/* Filter Selection Modal */}
      <Modal
        visible={activePicker !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setActivePicker(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setActivePicker(null)}
        >
          <Pressable
            style={[
              styles.pickerSheet,
              {
                backgroundColor: colors.modalBg,
                borderColor: isCyberpunk ? colors.primaryGlow : colors.cardBorder,
                borderTopLeftRadius: radius.card,
                borderTopRightRadius: radius.card,
                borderWidth,
                borderBottomWidth: 0,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            {showHudReticle ? <HudReticle variant="primary" /> : null}
            <View style={styles.pickerHeader}>
              <Text
                style={[
                  styles.pickerTitle,
                  !isCyberpunk && styles.sansFont,
                  { color: colors.text },
                ]}
              >
                {pickerConfig?.title || '選擇篩選'}
              </Text>
              <Pressable
                onPress={() => setActivePicker(null)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="關閉篩選選單"
                style={[
                  styles.pickerCloseBtn,
                  {
                    backgroundColor: colors.chipBg,
                    borderColor: colors.cardBorder,
                    borderRadius: isCyberpunk ? radius.sm : 999,
                  },
                ]}
              >
                <X size={16} color={colors.textSecondary} />
              </Pressable>
            </View>

            {activePicker === 'time' && (
              <View
                style={[
                  styles.segmentedTabsRow,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.cardBorder,
                    borderRadius: radius.md,
                    borderWidth,
                  },
                ]}
              >
                {TIME_TABS.map((tab) => {
                  const isActive = pickerTimeTab === tab.key;
                  return (
                    <Pressable
                      key={tab.key}
                      onPress={() => setPickerTimeTab(tab.key)}
                      accessibilityRole="button"
                      accessibilityLabel={`切換至${tab.label}`}
                      accessibilityState={{ selected: isActive }}
                      style={[
                        styles.segmentedTab,
                        { borderRadius: radius.sm },
                        isActive && {
                          backgroundColor: colors.primaryBg,
                          borderColor: colors.primary,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentedTabText,
                          !isCyberpunk && styles.sansFont,
                          {
                            color: isActive ? colors.primary : colors.textSecondary,
                          },
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <ScrollView
              style={styles.pickerScroll}
              showsVerticalScrollIndicator={false}
            >
              {pickerConfig?.options.length === 0 ? (
                <Text
                  style={[
                    styles.pickerEmptyText,
                    !isCyberpunk && styles.sansFont,
                    { color: colors.textMuted },
                  ]}
                >
                  目前沒有可選擇的資料
                </Text>
              ) : (
                pickerConfig?.options.map((opt) => {
                  const isSelected = opt.value === pickerConfig.selected;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => handleSelectPickerOption(opt.value)}
                      accessibilityRole="button"
                      accessibilityLabel={opt.label}
                      accessibilityState={{ selected: isSelected }}
                      style={({ pressed }) => [
                        styles.pickerOption,
                        {
                          backgroundColor: isSelected
                            ? colors.primaryBg
                            : colors.surfaceElevated,
                          borderColor: isSelected ? colors.primary : colors.cardBorder,
                          borderRadius: radius.md,
                          borderWidth,
                        },
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pickerOptionText,
                          !isCyberpunk && styles.sansFont,
                          { color: isSelected ? colors.primary : colors.text },
                        ]}
                      >
                        {opt.label}
                      </Text>
                      {isSelected && (
                        <Check size={16} color={colors.primary} strokeWidth={2.5} />
                      )}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  transparentBg: {
    backgroundColor: 'transparent',
  },
  sectionList: {
    flex: 1,
  },
  listContainer: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingBottom: 116,
  },
  headerContent: {
    paddingTop: 8,
    gap: 14,
  },
  refreshErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  refreshErrorText: {
    flex: 1,
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  titleAccent: {
    width: 4,
    height: 22,
    borderRadius: 2,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 8,
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  versionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  versionChipText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: Platform.OS === 'ios' ? 11 : 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  filterPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
    paddingRight: 16,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterPendingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginLeft: 1,
  },
  filterPillText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  timelineTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
    marginBottom: 2,
    paddingHorizontal: 2,
  },
  timelineTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
  },
  timelineTitleRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timelineTitle: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  timelineCountBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  timelineCountBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  pendingSummaryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  pendingSummaryDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  pendingSummaryText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  timelineTxCount: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 14,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
  },
  sectionDateText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  sectionPendingBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    borderWidth: 1,
  },
  sectionPendingBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  sectionDailyTotals: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  sectionDailyText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dayBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  dayBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '800',
  },
  txItemWrapper: {
    marginBottom: 8,
  },
  txItemGroupedNoGap: {
    marginBottom: 0,
  },
  fintechFilterToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    minHeight: 32,
  },
  fintechPendingTxWrapper: {
    borderLeftWidth: 3,
    borderTopLeftRadius: 6,
    borderBottomLeftRadius: 6,
    paddingLeft: 8,
    paddingRight: 2,
    paddingVertical: 2,
  },
  fintechPendingSplitEyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 4,
    paddingTop: 2,
    paddingBottom: 4,
  },
  fintechPendingSplitText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    gap: 12,
  },
  emptyCard: {
    position: 'relative',
    marginTop: 20,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '800',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 8,
  },
  emptyActionText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.68)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    position: 'relative',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    borderBottomWidth: 0,
    padding: 20,
    maxHeight: '70%',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  pickerTitle: {
    fontFamily: MONO_FONT,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  pickerCloseBtn: {
    width: 36,
    height: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    gap: 4,
    marginBottom: 14,
  },
  segmentedTab: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segmentedTabText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  pickerScroll: {
    maxHeight: 360,
  },
  pickerEmptyText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 24,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  pickerOptionText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  sansFont: {
    fontFamily: undefined,
  },
});
