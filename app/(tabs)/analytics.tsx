import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Check,
  FolderKanban,
  Hash,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react-native';
import { DonutChart } from '../../src/components/DonutChart';
import { LedgerIcon } from '../../src/components/LedgerIcon';
import { TrendBarChart } from '../../src/components/TrendBarChart';
import { AnimatedMoneyText } from '../../src/components/ui/AnimatedMoneyText';
import { CyberNeuralBackground } from '../../src/components/ui/CyberNeuralBackground';
import { EmptyStateCard } from '../../src/components/ui/EmptyStateCard';
import { HudReticle, MONO_FONT } from '../../src/components/ui/HudReticle';
import { SettingsGearButton } from '../../src/components/ui/SettingsGearButton';
import { SpringPressable } from '../../src/components/ui/SpringPressable';
import { useScreenActive } from '../../src/hooks/useScreenActive';
import { useLedgerStore } from '../../src/store/useLedgerStore';
import {
  HUD_RADIUS,
  HUD_RADIUS_LG,
  getAccountMeta,
  getCategoryMeta,
} from '../../src/theme/colors';
import { useAppTheme } from '../../src/theme/ThemeContext';
import {
  AnalyticsTimeMode,
  BreakdownDimension,
  FlowType,
  buildAnalyticsDrilldownFilter,
  computeFlowBreakdown,
  computeKPIStats,
  computeTrendStats,
  extractAvailableTimeBuckets,
  filterTransactions,
} from '../../src/utils/analytics';
import { formatMoney } from '../../src/utils/currency';
import { getLocalDateOffset } from '../../src/utils/dateTime';
import {
  computeProjectBreakdown,
  computeTagBreakdown,
} from '../../src/utils/reimbursement';

const DOUBLE_TAP_DELAY_MS = 300;

type SelectedBreakdown = {
  flow: FlowType;
  dimension: BreakdownDimension;
  key: string;
} | null;

const BREAKDOWN_TITLES: Record<FlowType, Record<BreakdownDimension, string>> = {
  expense: {
    category: '支出結構 · 分類',
    account: '支出結構 · 帳戶',
  },
  income: {
    category: '收入結構 · 分類',
    account: '收入結構 · 帳戶',
  },
};

const TIME_TABS: { key: AnalyticsTimeMode; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'year', label: '年' },
  { key: 'month', label: '月' },
  { key: 'day', label: '日' },
];

export default function AnalyticsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark, isFintech, isCyberpunk, isChiikawa, preset, radius } = useAppTheme();
  const { width: windowWidth } = useWindowDimensions();
  const containerWidth = Math.max(windowWidth - 32, 280);
  const chartSlideWidth = Math.max(containerWidth - 32, 248);

  const transactions = useLedgerStore((s) => s.transactions);
  const settings = useLedgerStore((s) => s.settings);
  const exchangeRates = useLedgerStore((s) => s.exchangeRates);
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const setFilter = useLedgerStore((s) => s.setFilter);
  const resetToSeedData = useLedgerStore((s) => s.resetToSeedData);

  const [todayStr, setTodayStr] = useState(() => getLocalDateOffset(0));
  const [yesterdayStr, setYesterdayStr] = useState(() => getLocalDateOffset(-1));

  useFocusEffect(
    useCallback(() => {
      const nextToday = getLocalDateOffset(0);
      const nextYesterday = getLocalDateOffset(-1);
      setTodayStr((prev) => (prev !== nextToday ? nextToday : prev));
      setYesterdayStr((prev) => (prev !== nextYesterday ? nextYesterday : prev));
    }, []),
  );

  const currentYear = todayStr.slice(0, 4);
  const currentMonth = todayStr.slice(5, 7);
  const currentYearMonth = todayStr.slice(0, 7);

  const [timeMode, setTimeMode] = useState<AnalyticsTimeMode>('month');
  const [selectedTimeValue, setSelectedTimeValue] = useState<string>(() => getLocalDateOffset(0).slice(0, 7));
  const [timeModalOpen, setTimeModalOpen] = useState(false);
  const [pickerTimeTab, setPickerTimeTab] = useState<AnalyticsTimeMode>('month');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');

  const allProjects = useMemo(() => settings.projects ?? [], [settings.projects]);
  const activeProject = useMemo(
    () =>
      selectedProjectId === 'ALL'
        ? undefined
        : allProjects.find((p) => p.id === selectedProjectId),
    [allProjects, selectedProjectId],
  );

  useEffect(() => {
    if (
      selectedProjectId !== 'ALL' &&
      !allProjects.some((p) => p.id === selectedProjectId)
    ) {
      setSelectedProjectId('ALL');
    }
  }, [allProjects, selectedProjectId]);

  const [flow, setFlow] = useState<FlowType>('expense');
  const [dimension, setDimension] = useState<BreakdownDimension>('category');
  const [selectedSlice, setSelectedSlice] = useState<SelectedBreakdown>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isSeeding, setIsSeeding] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);
  const isSeedingRef = useRef(false);
  const carouselRef = useRef<ScrollView>(null);
  const scrollSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef<{ dimension: BreakdownDimension; key: string; time: number } | null>(null);

  useEffect(() => {
    return () => {
      if (scrollSettleTimerRef.current) {
        clearTimeout(scrollSettleTimerRef.current);
      }
    };
  }, []);

  const {
    years: availableYears,
    months: availableMonths,
    days: availableDays,
  } = useMemo(
    () =>
      extractAvailableTimeBuckets(transactions, {
        year: currentYear,
        month: currentYearMonth,
        day: todayStr,
      }),
    [transactions, currentYear, currentYearMonth, todayStr],
  );

  const trendGranularity: 'day' | 'month' =
    timeMode === 'month' || timeMode === 'day' ? 'day' : 'month';

  const scopedTransactions = useMemo(() => {
    let timeScoped: typeof transactions;
    if (timeMode === 'all') {
      timeScoped = transactions;
    } else if (timeMode === 'year') {
      timeScoped = filterTransactions(transactions, {
        year: selectedTimeValue,
        month: 'ALL',
        date: '',
        account: 'ALL',
        category: 'ALL',
        currency: 'ALL',
        searchQuery: '',
      });
    } else if (timeMode === 'month') {
      const [y, m] = selectedTimeValue.split('-');
      timeScoped = filterTransactions(transactions, {
        year: y || currentYear,
        month: m || currentMonth,
        date: '',
        account: 'ALL',
        category: 'ALL',
        currency: 'ALL',
        searchQuery: '',
      });
    } else {
      timeScoped = filterTransactions(transactions, {
        year: 'ALL',
        month: 'ALL',
        date: selectedTimeValue,
        account: 'ALL',
        category: 'ALL',
        currency: 'ALL',
        searchQuery: '',
      });
    }
    if (selectedProjectId !== 'ALL') {
      return timeScoped.filter((tx) => tx.projectId === selectedProjectId);
    }
    return timeScoped;
  }, [transactions, timeMode, selectedTimeValue, currentYear, currentMonth, selectedProjectId]);

  const kpi = useMemo(
    () =>
      computeKPIStats(
        scopedTransactions,
        baseCurrency,
        exchangeRates,
        undefined,
        settings.excludedFlowCategories,
      ),
    [scopedTransactions, baseCurrency, exchangeRates, settings.excludedFlowCategories],
  );

  const savingsRate = useMemo(() => {
    if (!Number.isFinite(kpi.realIncome) || kpi.realIncome <= 0) {
      return null;
    }
    const rate = ((kpi.realIncome - kpi.realExpense) / kpi.realIncome) * 100;
    const normalized = Number.isFinite(rate) ? rate : null;
    console.log(
      `[AnalyticsScreen/savingsRate] Compute - Income:${kpi.realIncome}, Expense:${kpi.realExpense}, Rate:${normalized !== null ? `${normalized.toFixed(1)}%` : 'N/A'}`,
    );
    return normalized;
  }, [kpi.realIncome, kpi.realExpense]);

  const rawBreakdownStats = useMemo(
    () =>
      computeFlowBreakdown(
        scopedTransactions,
        flow,
        dimension,
        baseCurrency,
        exchangeRates,
        settings.excludedFlowCategories,
      ),
    [
      scopedTransactions,
      flow,
      dimension,
      baseCurrency,
      exchangeRates,
      settings.excludedFlowCategories,
    ],
  );

  const breakdownStats = useMemo(() => {
    if (dimension !== 'category' || !isChiikawa) {
      return rawBreakdownStats;
    }
    return rawBreakdownStats.map((item) => ({
      ...item,
      color: getCategoryMeta(item.key, preset).color,
    }));
  }, [rawBreakdownStats, dimension, isChiikawa, preset]);

  const tagBreakdownStats = useMemo(
    () =>
      computeTagBreakdown(
        scopedTransactions,
        baseCurrency,
        exchangeRates,
        settings.excludedFlowCategories,
      ),
    [scopedTransactions, baseCurrency, exchangeRates, settings.excludedFlowCategories],
  );

  const projectBreakdownStats = useMemo(() => {
    const projects = settings.projects ?? [];
    if (projects.length === 0) return [];
    return computeProjectBreakdown(
      scopedTransactions,
      projects,
      baseCurrency,
      exchangeRates,
      settings.excludedFlowCategories,
    ).filter((p) => p.count > 0);
  }, [
    scopedTransactions,
    settings.projects,
    settings.excludedFlowCategories,
    baseCurrency,
    exchangeRates,
  ]);

  const showTagProjectCard =
    tagBreakdownStats.length > 0 || projectBreakdownStats.length > 0;

  const handleDrilldownTag = useCallback(
    (tag: string) => {
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }
      console.log(`[AnalyticsScreen/tagDrilldown] Navigate - Tag:#${tag}`);
      setFilter({
        year: 'ALL',
        month: 'ALL',
        date: '',
        account: 'ALL',
        category: 'ALL',
        currency: 'ALL',
        searchQuery: '',
        flow: 'ALL',
        tag,
        projectId: undefined,
        reimbursementOnly: false,
      });
      router.push('/(tabs)');
    },
    [router, setFilter],
  );

  const handleDrilldownProject = useCallback(
    (projectId: string) => {
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }
      console.log(`[AnalyticsScreen/projectDrilldown] Navigate - Project:${projectId}`);
      setFilter({
        year: 'ALL',
        month: 'ALL',
        date: '',
        account: 'ALL',
        category: 'ALL',
        currency: 'ALL',
        searchQuery: '',
        flow: 'ALL',
        tag: undefined,
        projectId,
        reimbursementOnly: false,
      });
      router.push('/(tabs)');
    },
    [router, setFilter],
  );

  const isScreenActive = useScreenActive();
  const orbOpacityAnim = useRef(new Animated.Value(0.35)).current;
  const rankingBarAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isScreenActive || !isCyberpunk) {
      orbOpacityAnim.stopAnimation();
      orbOpacityAnim.setValue(0.35);
      return;
    }
    const useNative = Platform.OS !== 'web';
    orbOpacityAnim.setValue(0.35);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(orbOpacityAnim, {
          toValue: 0.85,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(orbOpacityAnim, {
          toValue: 0.35,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [isScreenActive, isCyberpunk, orbOpacityAnim]);

  useEffect(() => {
    const useNative = Platform.OS !== 'web';
    rankingBarAnim.setValue(0);
    const barTiming = Animated.timing(rankingBarAnim, {
      toValue: 1,
      duration: 450,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: useNative,
    });
    barTiming.start();
    return () => {
      barTiming.stop();
    };
  }, [breakdownStats, flow, dimension, rankingBarAnim]);

  useEffect(() => {
    if (!selectedSlice) return;
    if (
      selectedSlice.flow !== flow ||
      selectedSlice.dimension !== dimension ||
      !breakdownStats.some((item) => item.key === selectedSlice.key)
    ) {
      console.log(
        `[AnalyticsScreen/sliceSync] Reset - Stale selection cleared:${selectedSlice.flow}/${selectedSlice.dimension}/${selectedSlice.key}`,
      );
      setSelectedSlice(null);
    }
  }, [breakdownStats, selectedSlice, flow, dimension]);

  const activeSelectedKey =
    selectedSlice &&
    selectedSlice.flow === flow &&
    selectedSlice.dimension === dimension
      ? selectedSlice.key
      : null;

  const trendStats = useMemo(() => {
    const filtered = selectedSlice
      ? scopedTransactions.filter((tx) => {
          const txKey =
            selectedSlice.dimension === 'category'
              ? (tx.category || '').trim() || '未分類'
              : (tx.account || '').trim() || '現金';
          return txKey === selectedSlice.key;
        })
      : scopedTransactions;
    console.log(
      `[AnalyticsScreen/trendStats] Compute - Filter:${selectedSlice ? `${selectedSlice.dimension}:${selectedSlice.key}` : 'ALL'}, Count:${filtered.length}`,
    );
    return computeTrendStats(
      filtered,
      baseCurrency,
      exchangeRates,
      trendGranularity,
      settings.excludedFlowCategories,
    );
  }, [
    scopedTransactions,
    selectedSlice,
    baseCurrency,
    exchangeRates,
    trendGranularity,
    settings.excludedFlowCategories,
  ]);

  const timePillLabel = useMemo(() => {
    if (timeMode === 'all') return '全部期間';
    if (timeMode === 'year') return `年 · ${selectedTimeValue}`;
    if (timeMode === 'month') return `月 · ${selectedTimeValue}`;
    const shortDay =
      selectedTimeValue.length >= 10 ? selectedTimeValue.slice(5) : selectedTimeValue;
    return `日 · ${shortDay}`;
  }, [timeMode, selectedTimeValue]);

  const pickerOptions = useMemo(() => {
    if (pickerTimeTab === 'all') {
      return {
        selected: timeMode === 'all' ? 'ALL' : '',
        options: [{ value: 'ALL', label: '全部歷史紀錄' }],
      };
    }
    if (pickerTimeTab === 'year') {
      return {
        selected: timeMode === 'year' ? selectedTimeValue : '',
        options: availableYears.map((y) => ({ value: y, label: `${y} 年` })),
      };
    }
    if (pickerTimeTab === 'month') {
      return {
        selected: timeMode === 'month' ? selectedTimeValue : '',
        options: availableMonths.map((ym) => ({
          value: ym,
          label: ym === currentYearMonth ? `${ym} (本月)` : ym,
        })),
      };
    }
    return {
      selected: timeMode === 'day' ? selectedTimeValue : '',
      options: availableDays.map((d) => {
        const tag = d === todayStr ? ' (今天)' : d === yesterdayStr ? ' (昨天)' : '';
        return { value: d, label: `${d}${tag}` };
      }),
    };
  }, [
    pickerTimeTab,
    timeMode,
    selectedTimeValue,
    availableYears,
    availableMonths,
    availableDays,
    currentYearMonth,
    todayStr,
    yesterdayStr,
  ]);

  const handleOpenTimeModal = () => {
    console.log(`[AnalyticsScreen/openTimeModal] Open - CurrentMode:${timeMode}, Value:${selectedTimeValue}`);
    setPickerTimeTab(timeMode);
    setTimeModalOpen(true);
  };

  const handleSelectTimeOption = (value: string) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    console.log(`[AnalyticsScreen/selectTime] Update - Mode:${pickerTimeTab}, Value:${value}`);
    lastTapRef.current = null;
    setTimeMode(pickerTimeTab);
    setSelectedTimeValue(value);
    setSelectedSlice(null);
    setTimeModalOpen(false);
  };

  const handleChangeFlow = useCallback((nextFlow: FlowType) => {
    console.log(`[AnalyticsScreen/switchFlow] Update - Flow:${nextFlow}`);
    lastTapRef.current = null;
    setFlow(nextFlow);
    setSelectedSlice(null);
  }, []);

  const handleChangeDimension = useCallback((nextDim: BreakdownDimension) => {
    console.log(`[AnalyticsScreen/switchDimension] Update - Dimension:${nextDim}`);
    lastTapRef.current = null;
    setDimension(nextDim);
    setSelectedSlice(null);
  }, []);

  const handleToggleSlice = useCallback(
    (key: string | null) => {
      console.log(
        `[AnalyticsScreen/selectSlice] Toggle - Flow:${flow}, Dim:${dimension}, Key:${key ?? 'RESET'}`,
      );
      if (!key) {
        setSelectedSlice(null);
        return;
      }
      setSelectedSlice({ flow, dimension, key });
    },
    [flow, dimension],
  );

  const handlePressRankingRow = useCallback(
    (key: string, isSelected: boolean) => {
      const now = Date.now();
      const prevTap = lastTapRef.current;
      if (
        prevTap &&
        prevTap.dimension === dimension &&
        prevTap.key === key &&
        now - prevTap.time <= DOUBLE_TAP_DELAY_MS
      ) {
        lastTapRef.current = null;
        if (Platform.OS !== 'web') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
        const nextFilter = buildAnalyticsDrilldownFilter({
          timeMode,
          selectedTimeValue,
          flow,
          dimension,
          key,
        });
        const drilldownFilter =
          selectedProjectId !== 'ALL'
            ? { ...nextFilter, projectId: selectedProjectId }
            : nextFilter;
        console.log(
          `[AnalyticsScreen/drilldown] DoubleTap - Flow:${flow}, Dim:${dimension}, Key:${key}, Project:${selectedProjectId}, Time:${timeMode}:${selectedTimeValue}`,
        );
        setFilter(drilldownFilter);
        router.navigate('/(tabs)');
        return;
      }
      lastTapRef.current = { dimension, key, time: now };
      handleToggleSlice(isSelected ? null : key);
    },
    [
      dimension,
      timeMode,
      selectedTimeValue,
      selectedProjectId,
      flow,
      setFilter,
      router,
      handleToggleSlice,
    ],
  );

  const handleJumpToSlide = (slideIndex: number) => {
    console.log(`[AnalyticsScreen/carousel] Jump - Slide:${slideIndex}, Width:${chartSlideWidth}`);
    carouselRef.current?.scrollTo({ x: slideIndex * chartSlideWidth, animated: true });
    setActiveSlide(slideIndex);
  };

  const handleLoadSeedData = useCallback(async () => {
    if (isSeedingRef.current) return;
    isSeedingRef.current = true;
    setIsSeeding(true);
    setSeedError(null);
    console.log('[AnalyticsScreen/loadSeed] Start - Loading sample seed data');
    try {
      await resetToSeedData();
      console.log('[AnalyticsScreen/loadSeed] Done - Sample seed data loaded');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '載入範例資料失敗，請稍後再試';
      console.warn('[AnalyticsScreen/loadSeed] Error -', msg);
      setSeedError(msg);
    } finally {
      isSeedingRef.current = false;
      setIsSeeding(false);
    }
  }, [resetToSeedData]);

  const handleSelectProject = useCallback((nextProjectId: string) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    console.log(`[AnalyticsScreen/selectProject] Update - Project:${nextProjectId}`);
    lastTapRef.current = null;
    setSelectedProjectId(nextProjectId);
    setSelectedSlice(null);
  }, []);

  const handleResetPeriodFilter = useCallback(() => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    console.log(
      `[AnalyticsScreen/resetPeriod] Reset - From:${timeMode}/${selectedTimeValue}/proj=${selectedProjectId} -> all`,
    );
    lastTapRef.current = null;
    setTimeMode('all');
    setSelectedTimeValue('ALL');
    setSelectedProjectId('ALL');
    setSelectedSlice(null);
  }, [timeMode, selectedTimeValue, selectedProjectId]);

  const textFontStyle = isFintech ? undefined : styles.monoFont;
  const fintechRowBg = isDark ? colors.inputBg : colors.surfaceElevated;
  const savingsRateColor =
    savingsRate !== null && savingsRate >= 0 ? colors.income : colors.expense;
  const savingsRateBg =
    savingsRate !== null && savingsRate >= 0 ? colors.incomeBg : colors.expenseBg;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <CyberNeuralBackground />
      <ScrollView
        style={styles.transparentBg}
        contentContainerStyle={[
          styles.scrollContent,
          isFintech && styles.scrollContentCompact,
          {
            paddingTop: Math.max(insets.top + 12, 20),
            paddingBottom: Math.max(insets.bottom + 104, 120),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerTitleWrap}>
            <View
              style={[
                styles.titleAccent,
                {
                  backgroundColor: colors.primary,
                  shadowColor: colors.primary,
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: isCyberpunk ? (isDark ? 0.65 : 0.3) : 0,
                  shadowRadius: 8,
                  borderRadius: isChiikawa ? 3 : 2,
                },
              ]}
            />
            <Text style={[styles.pageTitle, textFontStyle, { color: colors.text }]}>
              統計分析
            </Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={handleOpenTimeModal}
              style={[
                styles.timeFilterPill,
                {
                  backgroundColor:
                    timeMode !== 'all' ? colors.primaryBg : colors.surfaceElevated,
                  borderColor:
                    timeMode !== 'all' ? colors.primary : colors.cardBorder,
                  borderRadius: isChiikawa ? 999 : isFintech ? radius.md : HUD_RADIUS,
                  borderWidth: isChiikawa ? 1.5 : 1,
                },
              ]}
            >
              <Calendar
                size={14}
                color={timeMode !== 'all' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.timeFilterPillText,
                  textFontStyle,
                  {
                    color: timeMode !== 'all' ? colors.primary : colors.textSecondary,
                  },
                ]}
              >
                {timePillLabel}
              </Text>
            </Pressable>
            <SettingsGearButton />
          </View>
        </View>

        {/* Project Scope Pill Bar */}
        {allProjects.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.projectScopeRow}
          >
            <SpringPressable
              onPress={() => handleSelectProject('ALL')}
              pressedScale={0.95}
              haptic="selection"
              accessibilityRole="button"
              accessibilityState={{ selected: selectedProjectId === 'ALL' }}
              accessibilityLabel="查看全部帳務分析"
              style={[
                styles.projectScopePill,
                {
                  backgroundColor:
                    selectedProjectId === 'ALL' ? colors.primaryBg : colors.card,
                  borderColor:
                    selectedProjectId === 'ALL' ? colors.primary : colors.cardBorder,
                  borderRadius: isCyberpunk ? HUD_RADIUS : 999,
                  borderWidth: isChiikawa ? 1.5 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.projectScopeText,
                  textFontStyle,
                  {
                    color:
                      selectedProjectId === 'ALL'
                        ? colors.primary
                        : colors.textSecondary,
                  },
                ]}
              >
                全部帳務
              </Text>
            </SpringPressable>

            {allProjects.map((proj) => {
              const isActive = selectedProjectId === proj.id;
              const projColor = proj.color || colors.primary;
              return (
                <SpringPressable
                  key={proj.id}
                  onPress={() => handleSelectProject(proj.id)}
                  pressedScale={0.95}
                  haptic="selection"
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  accessibilityLabel={`查看 ${proj.name} 專案分析`}
                  style={[
                    styles.projectScopePill,
                    {
                      backgroundColor: isActive ? `${projColor}1F` : colors.card,
                      borderColor: isActive ? projColor : colors.cardBorder,
                      borderRadius: isCyberpunk ? HUD_RADIUS : 999,
                      borderWidth: isChiikawa ? 1.5 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.projectScopeDot,
                      { backgroundColor: projColor },
                    ]}
                  />
                  <Text
                    style={[
                      styles.projectScopeText,
                      textFontStyle,
                      {
                        color: isActive ? projColor : colors.textSecondary,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {proj.archived ? `${proj.name} (已封存)` : proj.name}
                  </Text>
                </SpringPressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Active Project Budget Summary Banner */}
        {activeProject ? (() => {
          const projColor = activeProject.color || colors.primary;
          const projSpent = Math.abs(kpi.realExpense);
          const projLimit =
            typeof activeProject.budgetLimit === 'number' && activeProject.budgetLimit > 0
              ? activeProject.budgetLimit
              : 0;
          const projPct = projLimit > 0 ? Math.min(100, Math.round((projSpent / projLimit) * 100)) : 0;
          const projOver = projLimit > 0 && projSpent > projLimit;
          return (
            <View
              style={[
                styles.projectBanner,
                {
                  backgroundColor: isDark ? `${projColor}1A` : `${projColor}12`,
                  borderColor: projOver ? colors.expense : `${projColor}66`,
                  borderRadius: isChiikawa ? radius.lg : radius.md,
                  borderWidth: isChiikawa ? 1.5 : 1,
                },
              ]}
            >
              <View style={styles.projectBannerTop}>
                <View style={styles.projectBannerTitleRow}>
                  <View
                    style={[
                      styles.projectScopeDot,
                      { backgroundColor: projOver ? colors.expense : projColor },
                    ]}
                  />
                  <Text
                    style={[
                      styles.projectBannerTitle,
                      textFontStyle,
                      { color: colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {`${activeProject.name} 專案分析`}
                  </Text>
                </View>
                <Pressable
                  onPress={() => handleSelectProject('ALL')}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="切換回全部帳務"
                  style={[
                    styles.projectBannerReset,
                    {
                      backgroundColor: isDark
                        ? 'rgba(255,255,255,0.08)'
                        : colors.surfaceElevated,
                      borderRadius: isCyberpunk ? 4 : 999,
                    },
                  ]}
                >
                  <X size={11} color={colors.textSecondary} />
                  <Text
                    style={[
                      styles.projectBannerResetText,
                      textFontStyle,
                      { color: colors.textSecondary },
                    ]}
                  >
                    全部
                  </Text>
                </Pressable>
              </View>

              {projLimit > 0 ? (
                <>
                  <View
                    style={[
                      styles.projectBannerTrack,
                      {
                        backgroundColor: isDark
                          ? 'rgba(255,255,255,0.10)'
                          : colors.divider,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.projectBannerFill,
                        {
                          width: `${projPct}%`,
                          backgroundColor: projOver ? colors.expense : projColor,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.projectBannerMetaRow}>
                    <Text
                      style={[
                        styles.projectBannerMeta,
                        textFontStyle,
                        { color: projOver ? colors.expense : colors.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {`已花 ${formatMoney(projSpent, baseCurrency)} / 預算 ${formatMoney(projLimit, baseCurrency)} · ${scopedTransactions.length} 筆`}
                    </Text>
                    <Text
                      style={[
                        styles.projectBannerPct,
                        textFontStyle,
                        { color: projOver ? colors.expense : projColor },
                      ]}
                    >
                      {`${projPct}%`}
                    </Text>
                  </View>
                </>
              ) : (
                <Text
                  style={[
                    styles.projectBannerMeta,
                    textFontStyle,
                    { color: colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {`已花 ${formatMoney(projSpent, baseCurrency)} · 收入 ${formatMoney(kpi.realIncome, baseCurrency)} · ${scopedTransactions.length} 筆`}
                </Text>
              )}
            </View>
          );
        })() : null}

        {scopedTransactions.length === 0 ? (
          <View style={styles.emptyWrap}>
            <EmptyStateCard
              icon={<BarChart3 size={26} color={colors.primary} strokeWidth={2.1} />}
              title={
                transactions.length === 0
                  ? '尚無任何收支紀錄'
                  : activeProject
                    ? `${activeProject.name} 尚無交易紀錄`
                    : `${timePillLabel} 尚無交易紀錄`
              }
              description={
                transactions.length === 0
                  ? '記下第一筆收入或支出後，即可在此檢視淨現金流、分類結構圓餅圖與收支趨勢圖。'
                  : activeProject
                    ? `在「${timePillLabel}」期間內，此專案還沒有符合條件的收支紀錄。你可以快速補記，或重設篩選查看全部資料。`
                    : '目前選擇的時間區間沒有符合條件的收支資料，你可以快速補記一筆，或重設期間篩選查看全部歷史分析。'
              }
              primaryAction={{
                label: '快速記一筆',
                onPress: () => {
                  console.log('[AnalyticsScreen/emptyCta] Navigate - /quick-add');
                  router.push('/quick-add');
                },
                accessibilityLabel: '前往快速記一筆新增交易',
              }}
              secondaryAction={
                transactions.length === 0
                  ? {
                      label: '載入範例資料試用',
                      onPress: handleLoadSeedData,
                      loading: isSeeding,
                      accessibilityLabel: '載入範例資料試用',
                    }
                  : {
                      label: '重設期間篩選',
                      onPress: handleResetPeriodFilter,
                      accessibilityLabel: '重設期間篩選以查看全部期間交易',
                    }
              }
            />
            {seedError && transactions.length === 0 ? (
              <Text style={[styles.emptyErrorText, { color: colors.expense }]}>
                {seedError}
              </Text>
            ) : null}
          </View>
        ) : (
          <>
        {/* Net Cashflow + Income/Expense Summary Card */}
        <View
          style={[
            styles.card,
            isFintech && styles.cardCompact,
            {
              backgroundColor: colors.card,
              borderRadius: radius.card,
              borderWidth: isChiikawa ? 1.5 : 1,
              borderColor: isFintech
                ? colors.cardBorder
                : isChiikawa
                  ? colors.cardBorder
                  : (isDark ? 'rgba(0, 240, 255, 0.48)' : colors.primary),
              shadowColor: isFintech || isChiikawa ? colors.shadow : colors.primary,
              shadowOffset: { width: 0, height: isFintech ? 2 : isChiikawa ? 6 : 0 },
              shadowOpacity: isFintech
                ? (isDark ? 0.24 : 0.06)
                : isChiikawa
                  ? (isDark ? 0.28 : 0.09)
                  : (isDark ? 0.28 : 0.1),
              shadowRadius: isFintech ? 8 : isChiikawa ? 14 : 16,
              elevation: isFintech ? 2 : isChiikawa ? 3 : 5,
            },
          ]}
        >
          {/* Clipped Subtle Gradient Wash (plus Cyber Orb & Accent Strip on Cyberpunk only) */}
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.cardBgClip,
              { borderRadius: radius.card },
            ]}
            pointerEvents="none"
          >
            <Svg width="100%" height="100%" preserveAspectRatio="none">
              <Defs>
                {isFintech ? (
                  <LinearGradient id="analyticsFintechHeroWash" x1="0%" y1="0%" x2="100%" y2="100%">
                    <Stop offset="0%" stopColor={colors.heroGradientStart} stopOpacity={isDark ? 0.58 : 0.04} />
                    <Stop offset="55%" stopColor={colors.heroGradientMid} stopOpacity={isDark ? 0.34 : 0.02} />
                    <Stop offset="100%" stopColor={colors.heroGradientEnd} stopOpacity={isDark ? 0.52 : 0.07} />
                  </LinearGradient>
                ) : (
                  <LinearGradient id="analyticsCyanVioletWash" x1="0%" y1="0%" x2="100%" y2="100%">
                    <Stop offset="0%" stopColor={colors.primary} stopOpacity={isChiikawa ? 0.07 : (isDark ? 0.14 : 0.08)} />
                    <Stop offset="58%" stopColor={colors.accent} stopOpacity={isChiikawa ? 0.04 : (isDark ? 0.08 : 0.04)} />
                    <Stop offset="100%" stopColor={colors.accent} stopOpacity={0} />
                  </LinearGradient>
                )}
              </Defs>
              <Rect
                x="0"
                y="0"
                width="100%"
                height="100%"
                fill={isFintech ? 'url(#analyticsFintechHeroWash)' : 'url(#analyticsCyanVioletWash)'}
              />
            </Svg>
            {isCyberpunk ? (
              <Animated.View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { opacity: orbOpacityAnim }]}
              >
                <Svg width="100%" height="100%" preserveAspectRatio="none">
                  <Defs>
                    <RadialGradient id="analyticsCyanOrb" cx="50%" cy="50%" r="50%">
                      <Stop offset="0%" stopColor={colors.primary} stopOpacity={isDark ? 0.24 : 0.14} />
                      <Stop offset="100%" stopColor={colors.primary} stopOpacity={0} />
                    </RadialGradient>
                  </Defs>
                  <Circle cx="88%" cy="22%" r="105" fill="url(#analyticsCyanOrb)" />
                </Svg>
              </Animated.View>
            ) : null}
            {isCyberpunk ? (
              <View style={[styles.topAccentStrip, { backgroundColor: colors.primary }]} />
            ) : null}
          </View>

          {isCyberpunk ? <HudReticle variant="primary" /> : null}

          <View style={[styles.cashflowMetaRow, isFintech && styles.cashflowMetaRowCompact]}>
            <Text
              numberOfLines={1}
              style={[styles.cashflowNoteText, textFontStyle, { color: colors.textMuted }]}
            >
              期間淨現金流 · 不含代墊與轉帳
            </Text>
            {savingsRate !== null ? (
              <View
                accessibilityLabel={`儲蓄率 ${savingsRate.toFixed(1)}%`}
                style={[
                  styles.savingsRateBadge,
                  {
                    backgroundColor: savingsRateBg,
                    borderColor: `${savingsRateColor}${isFintech ? '38' : '55'}`,
                    borderRadius: isChiikawa ? 999 : isFintech ? radius.sm : 6,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.savingsRateText,
                    textFontStyle,
                    { color: savingsRateColor },
                  ]}
                >
                  儲蓄率 {savingsRate.toFixed(1)}%
                </Text>
              </View>
            ) : null}
          </View>

          <View style={[styles.cashflowHeader, isFintech && styles.cashflowHeaderCompact]}>
            <View style={styles.cashflowValueBlock}>
              <Wallet
                size={18}
                color={colors.primary}
                accessibilityLabel="期間淨現金流"
              />
              <AnimatedMoneyText
                value={kpi.netCashflow}
                currency={baseCurrency}
                showSign
                style={[
                  styles.netCashflowValue,
                  textFontStyle,
                  {
                    color: kpi.netCashflow >= 0 ? colors.income : colors.expense,
                  },
                ]}
              />
            </View>
            <View
              style={[
                styles.cashflowIconBadge,
                {
                  backgroundColor:
                    kpi.netCashflow >= 0 ? colors.incomeBg : colors.expenseBg,
                  borderColor:
                    kpi.netCashflow >= 0
                      ? `${colors.income}${isFintech ? '38' : '55'}`
                      : `${colors.expense}${isFintech ? '38' : '55'}`,
                  borderRadius: isChiikawa ? 14 : isFintech ? radius.md : HUD_RADIUS,
                },
              ]}
            >
              {kpi.netCashflow >= 0 ? (
                <TrendingUp size={18} color={colors.income} />
              ) : (
                <TrendingDown size={18} color={colors.expense} />
              )}
            </View>
          </View>

          <View style={styles.kpiSplitRow}>
            <View
              style={[
                styles.kpiPill,
                isFintech && styles.kpiPillCompact,
                {
                  backgroundColor: colors.incomeBg,
                  borderColor: `${colors.income}${isFintech ? '33' : '45'}`,
                  borderRadius: isChiikawa || isFintech ? radius.md : HUD_RADIUS,
                },
              ]}
            >
              <ArrowUpRight
                size={16}
                color={colors.income}
                accessibilityLabel="實質總收入"
              />
              <AnimatedMoneyText
                value={kpi.realIncome}
                currency={baseCurrency}
                prefix="+"
                style={[styles.kpiPillValue, textFontStyle, { color: colors.income }]}
              />
            </View>
            <View
              style={[
                styles.kpiPill,
                isFintech && styles.kpiPillCompact,
                {
                  backgroundColor: colors.expenseBg,
                  borderColor: `${colors.expense}${isFintech ? '33' : '45'}`,
                  borderRadius: isChiikawa || isFintech ? radius.md : HUD_RADIUS,
                },
              ]}
            >
              <ArrowDownRight
                size={16}
                color={colors.expense}
                accessibilityLabel="實質總支出"
              />
              <AnimatedMoneyText
                value={kpi.realExpense}
                currency={baseCurrency}
                prefix="-"
                style={[styles.kpiPillValue, textFontStyle, { color: colors.expense }]}
              />
            </View>
          </View>
        </View>

        {/* Unified Lower Card: Fixed Controls + Embedded Chart Carousel + Fixed Breakdown Ranking */}
        <View
          style={[
            styles.card,
            isFintech && styles.cardCompact,
            {
              backgroundColor: colors.card,
              borderRadius: radius.card,
              borderWidth: isChiikawa ? 1.5 : 1,
              borderColor: isFintech
                ? colors.cardBorder
                : isChiikawa
                  ? colors.cardBorder
                  : (isDark ? 'rgba(139, 92, 246, 0.50)' : colors.accent),
              shadowColor: isFintech || isChiikawa ? colors.shadow : colors.accent,
              shadowOffset: { width: 0, height: isFintech ? 2 : isChiikawa ? 6 : 0 },
              shadowOpacity: isFintech
                ? (isDark ? 0.22 : 0.05)
                : isChiikawa
                  ? (isDark ? 0.28 : 0.09)
                  : (isDark ? 0.28 : 0.1),
              shadowRadius: isFintech ? 8 : isChiikawa ? 14 : 16,
              elevation: isFintech ? 2 : isChiikawa ? 3 : 4,
            },
          ]}
        >
          {/* Clipped Radial Glow (Cyberpunk & Chiikawa only) */}
          {!isFintech ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                styles.cardBgClip,
                { borderRadius: radius.card },
              ]}
              pointerEvents="none"
            >
              <Svg width="100%" height="100%" preserveAspectRatio="none">
                <Defs>
                  <RadialGradient id="analyticsBreakdownVioletGlow" cx="50%" cy="50%" r="50%">
                    <Stop
                      offset="0%"
                      stopColor={isChiikawa ? colors.accent : '#8B5CF6'}
                      stopOpacity={isChiikawa ? 0.08 : 0.15}
                    />
                    <Stop
                      offset="100%"
                      stopColor={isChiikawa ? colors.accent : '#8B5CF6'}
                      stopOpacity={0}
                    />
                  </RadialGradient>
                </Defs>
                <Circle cx="90%" cy="14%" r="125" fill="url(#analyticsBreakdownVioletGlow)" />
              </Svg>
              {isCyberpunk ? (
                <View style={[styles.topAccentStrip, { backgroundColor: colors.accent }]} />
              ) : null}
            </View>
          ) : null}

          {isCyberpunk ? <HudReticle variant="accent" /> : null}

          {/* Fixed Header Row */}
          <View style={[styles.sectionHeader, isFintech && styles.sectionHeaderCompact]}>
            <Text style={[styles.cardTitle, textFontStyle, { color: colors.text }]}>
              {activeSlide === 0
                ? `${activeProject ? `${activeProject.name} · ` : ''}${flow === 'expense' ? '支出結構排行' : '收入結構排行'}`
                : `${activeProject ? `${activeProject.name} · ` : ''}收支趨勢 · ${timeMode === 'day' ? '當日' : trendGranularity === 'day' ? '按日' : '按月'}`}
            </Text>
            <View style={styles.sectionHeaderRight}>
              {activeSelectedKey ? (
                <SpringPressable
                  onPress={() => handleToggleSlice(null)}
                  pressedScale={0.95}
                  haptic="selection"
                  style={[
                    styles.clearChip,
                    {
                      backgroundColor: colors.primaryBg,
                      borderColor: isFintech ? `${colors.primary}55` : colors.primary,
                      borderRadius: isChiikawa ? 999 : isFintech ? radius.sm : HUD_RADIUS,
                    },
                  ]}
                >
                  <Text style={[styles.clearChipText, textFontStyle, { color: colors.primary }]}>
                    重設焦點
                  </Text>
                </SpringPressable>
              ) : null}

              <View
                accessibilityRole="tablist"
                accessibilityLabel="收支類型切換"
                style={[
                  styles.flowSegTrack,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.cardBorder,
                    borderRadius: isChiikawa ? 999 : isCyberpunk ? HUD_RADIUS : 10,
                    borderWidth: isChiikawa ? 1.5 : 1,
                  },
                ]}
              >
                {(['expense', 'income'] as const).map((nextFlow) => {
                  const active = flow === nextFlow;
                  return (
                    <SpringPressable
                      key={nextFlow}
                      onPress={() => handleChangeFlow(nextFlow)}
                      pressedScale={0.95}
                      haptic="selection"
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.flowSegBtn,
                        {
                          borderRadius: isChiikawa ? 999 : isCyberpunk ? 6 : 8,
                          backgroundColor: active ? colors.surfaceElevated : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.flowSegText,
                          textFontStyle,
                          {
                            color: active ? colors.text : colors.textMuted,
                            fontWeight: active ? '700' : '600',
                          },
                        ]}
                      >
                        {nextFlow === 'expense' ? '支出' : '收入'}
                      </Text>
                    </SpringPressable>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Dimension Pills Row: 按分類 / 按帳戶 */}
          <View
            accessibilityRole="tablist"
            accessibilityLabel="統計維度切換"
            style={styles.dimTabsRow}
          >
            {([
              { value: 'category', label: '按分類' },
              { value: 'account', label: '按帳戶' },
            ] as const).map((opt) => {
              const active = dimension === opt.value;
              return (
                <SpringPressable
                  key={opt.value}
                  onPress={() => handleChangeDimension(opt.value)}
                  pressedScale={0.97}
                  haptic="selection"
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.dimTabBtn,
                    {
                      backgroundColor: active ? colors.primaryBg : colors.surface,
                      borderColor: active
                        ? (isFintech ? `${colors.primary}66` : colors.primary)
                        : colors.cardBorder,
                      borderRadius: isChiikawa ? 999 : isCyberpunk ? HUD_RADIUS : 10,
                      borderWidth: isChiikawa ? 1.5 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dimTabText,
                      textFontStyle,
                      {
                        color: active ? colors.primary : colors.textMuted,
                        fontWeight: active ? '700' : '600',
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </SpringPressable>
              );
            })}
          </View>

          {/* Embedded Horizontal Chart Carousel (Slide 0: DonutChart, Slide 1: TrendBarChart) */}
          <ScrollView
            ref={carouselRef}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            style={[styles.chartCarousel, { width: chartSlideWidth }]}
            scrollEventThrottle={Platform.OS === 'web' ? 32 : undefined}
            onScroll={
              Platform.OS === 'web'
                ? (e) => {
                    const offsetX = e.nativeEvent.contentOffset.x;
                    if (scrollSettleTimerRef.current) clearTimeout(scrollSettleTimerRef.current);
                    scrollSettleTimerRef.current = setTimeout(() => {
                      if (chartSlideWidth <= 0) return;
                      const page = Math.max(0, Math.min(1, Math.round(offsetX / chartSlideWidth)));
                      setActiveSlide((prev) => {
                        if (prev !== page) {
                          console.log(`[AnalyticsScreen/carousel] ScrollSync - Slide:${page}`);
                        }
                        return page;
                      });
                    }, 90);
                  }
                : undefined
            }
            onMomentumScrollEnd={(e) => {
              if (scrollSettleTimerRef.current) {
                clearTimeout(scrollSettleTimerRef.current);
                scrollSettleTimerRef.current = null;
              }
              const page = Math.max(
                0,
                Math.min(1, Math.round(e.nativeEvent.contentOffset.x / chartSlideWidth)),
              );
              if (page !== activeSlide) {
                console.log(`[AnalyticsScreen/carousel] Swipe - Slide:${page}`);
                setActiveSlide(page);
              }
            }}
          >
            {/* Slide 0: Donut Chart */}
            <View
              style={[
                styles.donutWrap,
                isFintech && styles.donutWrapCompact,
                { width: chartSlideWidth },
              ]}
            >
              <DonutChart
                data={breakdownStats}
                totalAmount={flow === 'expense' ? kpi.realExpense : kpi.realIncome}
                baseCurrency={baseCurrency}
                centerLabel={flow === 'expense' ? '總支出' : '總收入'}
                unitLabel={dimension === 'category' ? '項分類' : '個帳戶'}
                emptyLabel={flow === 'expense' ? '尚無支出' : '尚無收入'}
                selectedAmountColor={flow === 'expense' ? colors.expense : colors.income}
                selectedKey={activeSelectedKey}
                onSelectKey={handleToggleSlice}
              />
            </View>

            {/* Slide 1: Trend Bar Chart (Embedded) */}
            <View style={[styles.trendSlideWrap, { width: chartSlideWidth }]}>
              <TrendBarChart
                embedded
                chartWidth={chartSlideWidth}
                data={trendStats}
                granularity={trendGranularity}
                baseCurrency={baseCurrency}
                isSingleDay={timeMode === 'day'}
              />
            </View>
          </ScrollView>

          {/* Fixed Sync Hint + Pagination Dots Row */}
          <View style={[styles.syncDotsRow, isFintech && styles.syncDotsRowCompact]}>
            <Text
              numberOfLines={1}
              style={[
                styles.syncHintText,
                textFontStyle,
                { color: selectedSlice ? colors.primary : colors.textSecondary },
              ]}
            >
              {selectedSlice
                ? `焦點：${selectedSlice.key}（雙擊查看明細）`
                : '左右滑動切換圖表 · 雙擊下方項目查看明細'}
            </Text>
            <View style={styles.paginationDotsRow}>
              {[0, 1].map((idx) => {
                const active = activeSlide === idx;
                return (
                  <Pressable
                    key={idx}
                    onPress={() => handleJumpToSlide(idx)}
                    hitSlop={8}
                    accessibilityLabel={idx === 0 ? '切換至結構圓餅圖' : '切換至收支趨勢圖'}
                    style={[
                      styles.paginationDot,
                      {
                        width: active ? 22 : 8,
                        backgroundColor: active ? colors.primary : colors.cardBorder,
                      },
                    ]}
                  />
                );
              })}
            </View>
          </View>

          {/* Divider */}
          <View
            style={[
              styles.cardDivider,
              isFintech && styles.cardDividerCompact,
              {
                backgroundColor: isFintech ? colors.divider : colors.cardBorder,
                opacity: isFintech ? 1 : 0.7,
              },
            ]}
          />

          {/* Fixed Breakdown Ranking List (Unified Single Card) */}
          {breakdownStats.length === 0 ? (
            <View style={styles.emptyCategoryBox}>
              <Text style={[styles.emptyCategoryText, textFontStyle, { color: colors.textMuted }]}>
                {`此期間內尚無實質${flow === 'expense' ? '支出' : '收入'}${dimension === 'category' ? '分類' : '帳戶'}資料`}
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.unifiedRankingCard,
                isFintech && styles.rankingListCompact,
                {
                  backgroundColor: isFintech ? fintechRowBg : colors.surface,
                  borderColor: colors.cardBorder,
                  borderRadius: isChiikawa ? radius.lg : radius.md,
                  borderWidth: isChiikawa ? 1.5 : 1,
                },
              ]}
            >
              {breakdownStats.map((item, idx) => {
                const isSelected = activeSelectedKey === item.key;
                const isDimmed = Boolean(activeSelectedKey) && !isSelected;
                const isLastRow = idx === breakdownStats.length - 1;
                const badgeBg =
                  dimension === 'category'
                    ? getCategoryMeta(item.key, preset).bgColor
                    : getAccountMeta(item.key).bgColor;
                const resolvedAccountIcon =
                  dimension === 'account'
                    ? settings.accountIcons?.[item.key] || item.icon
                    : item.icon;

                return (
                  <SpringPressable
                    key={`${dimension}-${item.key}`}
                    pressedScale={0.992}
                    haptic="selection"
                    onPress={() => handlePressRankingRow(item.key, isSelected)}
                    accessibilityHint="單擊切換圖表焦點，連按兩下跳轉至主畫面查看明細"
                    style={[
                      styles.rankingRow,
                      isFintech && styles.rankingRowCompact,
                      !isLastRow && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.divider,
                      },
                      isSelected && {
                        backgroundColor: colors.surfaceElevated,
                        borderLeftWidth: 3,
                        borderLeftColor: item.color,
                        paddingLeft: 9,
                      },
                      isDimmed && styles.rankingRowDimmed,
                    ]}
                  >
                    <View style={styles.rankingTop}>
                      <View style={styles.rankingLeft}>
                        <Text style={[styles.rankIndex, textFontStyle, { color: colors.textMuted }]}>
                          {String(idx + 1).padStart(2, '0')}
                        </Text>
                        <View
                          style={[
                            styles.catIconBadge,
                            {
                              backgroundColor: badgeBg,
                              borderColor: `${item.color}${isFintech ? '33' : '45'}`,
                              borderRadius: isChiikawa ? 12 : isFintech ? radius.sm : HUD_RADIUS,
                            },
                          ]}
                        >
                          <LedgerIcon
                            name={dimension === 'category' ? item.icon : resolvedAccountIcon}
                            size={16}
                            color={item.color}
                          />
                        </View>
                        <View style={styles.rankingNameCol}>
                          <Text
                            numberOfLines={1}
                            style={[styles.catName, { color: colors.text }]}
                          >
                            {item.key}
                          </Text>
                          <Text style={[styles.catCount, textFontStyle, { color: colors.textMuted }]}>
                            {item.count} 筆交易
                          </Text>
                        </View>
                      </View>

                      <View style={styles.rankingRight}>
                        <Text style={[styles.catAmount, textFontStyle, { color: colors.text }]}>
                          {formatMoney(item.amount, baseCurrency)}
                        </Text>
                        <View
                          style={[
                            styles.pctPill,
                            {
                              backgroundColor: `${item.color}1F`,
                              borderColor: `${item.color}${isFintech ? '38' : '55'}`,
                              borderRadius: isChiikawa ? 999 : isFintech ? 6 : 4,
                            },
                          ]}
                        >
                          <Text style={[styles.pctText, textFontStyle, { color: item.color }]}>
                            {item.percentage.toFixed(1)}%
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.catBarTrack,
                        {
                          backgroundColor: isFintech ? colors.divider : colors.surfaceElevated,
                          borderRadius: isChiikawa || isFintech ? 999 : 2,
                        },
                      ]}
                    >
                      <Animated.View
                        style={[
                          styles.catBarFill,
                          {
                            width: `${Math.min(100, Math.max(2, item.percentage))}%`,
                            backgroundColor: item.color,
                            borderRadius: isChiikawa || isFintech ? 999 : 2,
                            transformOrigin: 'left center',
                            transform: [{ scaleX: rankingBarAnim }],
                          },
                        ]}
                      />
                    </View>
                  </SpringPressable>
                );
              })}
            </View>
          )}
        </View>

        {/* Conditional #Tags & Projects Breakdown Card */}
        {showTagProjectCard ? (
          <View
            style={[
              styles.card,
              isFintech && styles.cardCompact,
              {
                backgroundColor: colors.card,
                borderRadius: radius.card,
                borderWidth: isChiikawa ? 1.5 : 1,
                borderColor: colors.cardBorder,
                shadowColor: isFintech || isChiikawa ? colors.shadow : colors.primary,
                shadowOffset: { width: 0, height: isFintech ? 2 : isChiikawa ? 5 : 2 },
                shadowOpacity: isFintech
                  ? (isDark ? 0.22 : 0.05)
                  : isChiikawa
                    ? (isDark ? 0.25 : 0.08)
                    : isDark
                      ? 0.2
                      : 0.06,
                shadowRadius: isFintech ? 8 : isChiikawa ? 12 : 10,
                elevation: 2,
              },
            ]}
          >
            {isCyberpunk ? <HudReticle variant="primary" /> : null}
            <View style={[styles.sectionHeader, isFintech && styles.sectionHeaderCompact]}>
              <Text style={[styles.cardTitle, textFontStyle, { color: colors.text }]}>
                #標籤與專案支出
              </Text>
              <Text style={[styles.tpHintText, textFontStyle, { color: colors.textMuted }]}>
                點擊查看明細
              </Text>
            </View>

            {tagBreakdownStats.length > 0 ? (
              <View style={styles.tpSection}>
                <View style={styles.tpSubHeader}>
                  <Hash size={13} color={colors.primary} />
                  <Text style={[styles.tpSubTitle, textFontStyle, { color: colors.textSecondary }]}>
                    標籤支出
                  </Text>
                </View>
                <View style={[styles.rankingList, isFintech && styles.rankingListCompact]}>
                  {tagBreakdownStats.map((item) => (
                    <SpringPressable
                      key={`tag-${item.tag}`}
                      pressedScale={0.98}
                      haptic="selection"
                      onPress={() => handleDrilldownTag(item.tag)}
                      accessibilityRole="button"
                      accessibilityLabel={`查看標籤 ${item.tag} 的明細`}
                      style={[
                        styles.rankingRow,
                        isFintech && styles.rankingRowCompact,
                        {
                          backgroundColor: isFintech ? fintechRowBg : colors.surface,
                          borderColor: colors.cardBorder,
                          borderRadius: isChiikawa || isFintech ? radius.md : HUD_RADIUS,
                          borderWidth: isChiikawa ? 1.5 : 1,
                        },
                      ]}
                    >
                      <View style={styles.rankingTop}>
                        <View style={styles.rankingLeft}>
                          <View
                            style={[
                              styles.catIconBadge,
                              {
                                backgroundColor: colors.primaryBg,
                                borderColor: isFintech ? `${colors.primary}38` : colors.primaryGlow,
                                borderRadius: isChiikawa ? 12 : isFintech ? radius.sm : HUD_RADIUS,
                              },
                            ]}
                          >
                            <Hash size={15} color={colors.primary} />
                          </View>
                          <View style={styles.rankingNameCol}>
                            <Text
                              numberOfLines={1}
                              style={[styles.catName, { color: colors.text }]}
                            >
                              #{item.tag}
                            </Text>
                            <Text style={[styles.catCount, textFontStyle, { color: colors.textMuted }]}>
                              {item.count} 筆交易
                            </Text>
                          </View>
                        </View>
                        <View style={styles.rankingRight}>
                          <Text style={[styles.catAmount, textFontStyle, { color: colors.text }]}>
                            {formatMoney(item.amount, baseCurrency)}
                          </Text>
                          <View
                            style={[
                              styles.pctPill,
                              {
                                backgroundColor: colors.primaryBg,
                                borderColor: isFintech ? `${colors.primary}38` : colors.primaryGlow,
                                borderRadius: isChiikawa ? 999 : isFintech ? 6 : 4,
                              },
                            ]}
                          >
                            <Text style={[styles.pctText, textFontStyle, { color: colors.primary }]}>
                              {item.percentage.toFixed(1)}%
                            </Text>
                          </View>
                        </View>
                      </View>
                      <View
                        style={[
                          styles.catBarTrack,
                          {
                            backgroundColor: isFintech ? colors.divider : colors.surfaceElevated,
                            borderRadius: isChiikawa || isFintech ? 999 : 2,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.catBarFill,
                            {
                              width: `${Math.min(100, Math.max(2, item.percentage))}%`,
                              backgroundColor: colors.primary,
                              borderRadius: isChiikawa || isFintech ? 999 : 2,
                            },
                          ]}
                        />
                      </View>
                    </SpringPressable>
                  ))}
                </View>
              </View>
            ) : null}

            {projectBreakdownStats.length > 0 ? (
              <View
                style={[
                  styles.tpSection,
                  tagBreakdownStats.length > 0 && { marginTop: 14 },
                ]}
              >
                <View style={styles.tpSubHeader}>
                  <FolderKanban size={13} color={colors.accent} />
                  <Text style={[styles.tpSubTitle, textFontStyle, { color: colors.textSecondary }]}>
                    專案支出
                  </Text>
                </View>
                <View style={[styles.rankingList, isFintech && styles.rankingListCompact]}>
                  {projectBreakdownStats.map((proj) => {
                    const projColor = proj.color || colors.primary;
                    const ratio =
                      proj.budgetLimit && proj.budgetLimit > 0
                        ? Math.min(100, (proj.spent / proj.budgetLimit) * 100)
                        : null;
                    return (
                      <SpringPressable
                        key={`proj-${proj.projectId}`}
                        pressedScale={0.98}
                        haptic="selection"
                        onPress={() => handleDrilldownProject(proj.projectId)}
                        accessibilityRole="button"
                        accessibilityLabel={`查看專案 ${proj.name} 的明細`}
                        style={[
                          styles.rankingRow,
                          isFintech && styles.rankingRowCompact,
                          {
                            backgroundColor: isFintech ? fintechRowBg : colors.surface,
                            borderColor: colors.cardBorder,
                            borderRadius: isChiikawa || isFintech ? radius.md : HUD_RADIUS,
                            borderWidth: isChiikawa ? 1.5 : 1,
                          },
                        ]}
                      >
                        <View style={styles.rankingTop}>
                          <View style={styles.rankingLeft}>
                            <View
                              style={[
                                styles.catIconBadge,
                                {
                                  backgroundColor: `${projColor}1F`,
                                  borderColor: `${projColor}${isFintech ? '38' : '55'}`,
                                  borderRadius: isChiikawa ? 12 : isFintech ? radius.sm : HUD_RADIUS,
                                },
                              ]}
                            >
                              <FolderKanban size={15} color={projColor} />
                            </View>
                            <View style={styles.rankingNameCol}>
                              <Text
                                numberOfLines={1}
                                style={[styles.catName, { color: colors.text }]}
                              >
                                {proj.name}
                              </Text>
                              <Text style={[styles.catCount, textFontStyle, { color: colors.textMuted }]}>
                                {proj.count} 筆交易
                                {proj.budgetLimit
                                  ? ` · 預算 ${formatMoney(proj.budgetLimit, baseCurrency)}`
                                  : ''}
                              </Text>
                            </View>
                          </View>
                          <View style={styles.rankingRight}>
                            <Text style={[styles.catAmount, textFontStyle, { color: colors.text }]}>
                              {formatMoney(proj.spent, baseCurrency)}
                            </Text>
                            {ratio !== null ? (
                              <View
                                style={[
                                  styles.pctPill,
                                  {
                                    backgroundColor: `${projColor}1F`,
                                    borderColor: `${projColor}${isFintech ? '38' : '55'}`,
                                    borderRadius: isChiikawa ? 999 : isFintech ? 6 : 4,
                                  },
                                ]}
                              >
                                <Text style={[styles.pctText, textFontStyle, { color: projColor }]}>
                                  {ratio.toFixed(0)}%
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        </View>
                        {ratio !== null ? (
                          <View
                            style={[
                              styles.catBarTrack,
                              {
                                backgroundColor: isFintech ? colors.divider : colors.surfaceElevated,
                                borderRadius: isChiikawa || isFintech ? 999 : 2,
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.catBarFill,
                                {
                                  width: `${Math.min(100, Math.max(2, ratio))}%`,
                                  backgroundColor: projColor,
                                  borderRadius: isChiikawa || isFintech ? 999 : 2,
                                },
                              ]}
                            />
                          </View>
                        ) : null}
                      </SpringPressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
          </>
        )}
      </ScrollView>

      {/* Time Filter Modal */}
      <Modal
        visible={timeModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setTimeModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setTimeModalOpen(false)}
        >
          <Pressable
            style={[
              styles.pickerSheet,
              {
                backgroundColor: colors.modalBg,
                borderColor: isCyberpunk ? colors.primary : colors.cardBorder,
                borderTopLeftRadius: isCyberpunk ? HUD_RADIUS_LG : radius.card,
                borderTopRightRadius: isCyberpunk ? HUD_RADIUS_LG : radius.card,
                borderWidth: isChiikawa ? 1.5 : 1,
                borderBottomWidth: 0,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            {isCyberpunk ? <HudReticle variant="primary" /> : null}

            <View style={styles.pickerHeader}>
              <Text style={[styles.pickerTitle, textFontStyle, { color: colors.text }]}>
                篩選時間
              </Text>
              <Pressable
                onPress={() => setTimeModalOpen(false)}
                style={[
                  styles.pickerCloseBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.cardBorder,
                    borderRadius: isChiikawa ? 999 : isFintech ? radius.sm : HUD_RADIUS,
                  },
                ]}
              >
                <X size={16} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View
              style={[
                styles.segmentedTabsRow,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.cardBorder,
                  borderRadius: isChiikawa || isFintech ? radius.md : HUD_RADIUS,
                },
              ]}
            >
              {TIME_TABS.map((tab) => {
                const isActive = pickerTimeTab === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => setPickerTimeTab(tab.key)}
                    style={[
                      styles.segmentedTab,
                      (isChiikawa || isFintech) && { borderRadius: radius.sm },
                      isActive && {
                        backgroundColor: colors.primaryBg,
                        borderColor: colors.primary,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentedTabText,
                        textFontStyle,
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

            <ScrollView
              style={styles.pickerScroll}
              showsVerticalScrollIndicator={false}
            >
              {pickerOptions.options.length === 0 ? (
                <Text style={[styles.pickerEmptyText, textFontStyle, { color: colors.textMuted }]}>
                  目前沒有可選擇的時間區間
                </Text>
              ) : (
                pickerOptions.options.map((opt) => {
                  const isSelected = opt.value === pickerOptions.selected;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => handleSelectTimeOption(opt.value)}
                      style={({ pressed }) => [
                        styles.pickerOption,
                        {
                          backgroundColor: isSelected
                            ? colors.primaryBg
                            : colors.surfaceElevated,
                          borderColor: isSelected ? colors.primary : colors.cardBorder,
                          borderRadius: isChiikawa || isFintech ? radius.md : HUD_RADIUS,
                        },
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pickerOptionText,
                          textFontStyle,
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  transparentBg: {
    backgroundColor: 'transparent',
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 14,
  },
  scrollContentCompact: {
    gap: 12,
  },
  monoFont: {
    fontFamily: MONO_FONT,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  titleAccent: {
    width: 4,
    height: 22,
    borderRadius: 2,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  timeFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
  },
  timeFilterPillText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  emptyWrap: {
    gap: 8,
  },
  emptyErrorText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  card: {
    position: 'relative',
    borderRadius: HUD_RADIUS_LG,
    borderWidth: 1,
    padding: 16,
  },
  cardCompact: {
    padding: 14,
  },
  cardBgClip: {
    borderRadius: HUD_RADIUS_LG,
    overflow: 'hidden',
  },
  topAccentStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
  },
  cashflowMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  cashflowMetaRowCompact: {
    marginBottom: 6,
  },
  cashflowNoteText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  savingsRateBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    flexShrink: 0,
  },
  savingsRateText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  cashflowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  cashflowHeaderCompact: {
    marginBottom: 10,
  },
  cashflowValueBlock: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 10,
  },
  netCashflowValue: {
    fontSize: 26,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  cashflowIconBadge: {
    width: 38,
    height: 38,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiSplitRow: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    padding: 11,
    gap: 8,
  },
  kpiPillCompact: {
    paddingVertical: 9,
    paddingHorizontal: 11,
  },
  kpiPillValue: {
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionHeaderCompact: {
    marginBottom: 8,
  },
  sectionHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  carouselJumpBtn: {
    width: 30,
    height: 30,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartCarousel: {
    alignSelf: 'center',
  },
  paginationDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  paginationDot: {
    height: 4,
    borderRadius: 2,
  },
  clearChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
  },
  clearChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  donutWrap: {
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutWrapCompact: {
    paddingVertical: 2,
  },
  trendSlideWrap: {
    paddingVertical: 4,
    justifyContent: 'center',
  },
  dualControlsWrap: {
    gap: 8,
    marginBottom: 8,
  },
  dualControlsWrapCompact: {
    gap: 6,
    marginBottom: 4,
  },
  dualControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  controlHalf: {
    flex: 1,
  },
  syncDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 6,
  },
  syncDotsRowCompact: {
    marginTop: 2,
  },
  syncHintText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
  },
  cardDivider: {
    height: 1,
    marginTop: 10,
    opacity: 0.7,
  },
  cardDividerCompact: {
    marginTop: 8,
  },
  rankingNameCol: {
    flex: 1,
    minWidth: 0,
  },
  emptyCategoryBox: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  emptyCategoryText: {
    fontSize: 12,
    fontWeight: '600',
  },
  unifiedRankingCard: {
    marginTop: 12,
    overflow: 'hidden',
  },
  rankingList: {
    marginTop: 12,
    gap: 8,
  },
  rankingListCompact: {
    marginTop: 10,
  },
  rankingRow: {
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  rankingRowCompact: {
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  rankingRowDimmed: {
    opacity: 0.52,
  },
  rankingTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  rankingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  rankIndex: {
    width: 20,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  catIconBadge: {
    width: 32,
    height: 32,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catName: {
    fontSize: 14,
    fontWeight: '700',
  },
  catCount: {
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  rankingRight: {
    alignItems: 'flex-end',
    gap: 4,
    marginLeft: 8,
    flexShrink: 0,
  },
  catAmount: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  pctPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  pctText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  catBarTrack: {
    height: 5,
    borderRadius: 2,
    overflow: 'hidden',
  },
  catBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  tpHintText: {
    fontSize: 11,
    fontWeight: '600',
  },
  tpSection: {
    gap: 4,
  },
  tpSubHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  tpSubTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    position: 'relative',
    borderTopLeftRadius: HUD_RADIUS_LG,
    borderTopRightRadius: HUD_RADIUS_LG,
    borderWidth: 1,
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
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  pickerCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    padding: 3,
    gap: 4,
    marginBottom: 14,
  },
  segmentedTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segmentedTabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  pickerScroll: {
    maxHeight: 360,
  },
  pickerEmptyText: {
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 24,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    marginBottom: 8,
  },
  pickerOptionText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  projectScopeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 2,
    paddingRight: 8,
  },
  projectScopePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
  },
  projectScopeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    flexShrink: 0,
  },
  projectScopeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  projectBanner: {
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 7,
  },
  projectBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  projectBannerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  projectBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
    flexShrink: 1,
  },
  projectBannerReset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 0,
  },
  projectBannerResetText: {
    fontSize: 11,
    fontWeight: '700',
  },
  projectBannerTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  projectBannerFill: {
    height: '100%',
    borderRadius: 999,
  },
  projectBannerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  projectBannerMeta: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  projectBannerPct: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  flowSegTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 2,
    gap: 2,
  },
  flowSegBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flowSegText: {
    fontSize: 11,
  },
  dimTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    marginBottom: 4,
  },
  dimTabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
  },
  dimTabText: {
    fontSize: 12,
  },
});
