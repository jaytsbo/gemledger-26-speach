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
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  Calendar,
  Check,
  Filter,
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
import { TransactionCard } from '@/components/TransactionCard';
import { ChiikawaCharacterSprite } from '@/components/chiikawa/ChiikawaCharacterSprite';
import { CyberNeuralBackground } from '@/components/ui/CyberNeuralBackground';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { SettingsGearButton } from '@/components/ui/SettingsGearButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useScreenActive } from '@/hooks/useScreenActive';
import { useLedgerStore } from '@/store/useLedgerStore';
import { useAppTheme } from '@/theme/ThemeContext';
import { Transaction } from '@/types/ledger';
import {
  DateGroupedSection,
  HomeTimeMode,
  computeKPIStats,
  deriveHomeTimeSelection,
  extractAvailableTimeBuckets,
  groupTransactionsByDate,
} from '@/utils/analytics';
import { getLocalDateOffset } from '@/utils/dateTime';
import { isMascotVisible } from '@/utils/chiikawaCompanion';

type PickerType = 'time' | 'account' | 'category' | null;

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
      (filters.flow ?? 'ALL') !== 'ALL',
    [filters.searchQuery, filters.account, filters.category, filters.flow],
  );

  const displayTransactions = useMemo(() => {
    if (timeMode === 'recent' && !expandToAllPeriod) {
      return filteredTransactions.filter(
        (tx) => tx.date === todayKey || tx.date === yesterdayKey,
      );
    }
    return filteredTransactions;
  }, [filteredTransactions, timeMode, expandToAllPeriod, todayKey, yesterdayKey]);

  const kpiStats = useMemo(
    () => computeKPIStats(displayTransactions, baseCurrency, exchangeRates, transactions),
    [displayTransactions, baseCurrency, exchangeRates, transactions],
  );

  const sections = useMemo(
    () => groupTransactionsByDate(displayTransactions),
    [displayTransactions],
  );

  const {
    years: availableYears,
    months: availableMonths,
    days: availableDays,
  } = useMemo(() => extractAvailableTimeBuckets(transactions), [transactions]);

  const hasActiveFilters = useMemo(() => {
    return (
      timeMode !== 'recent' ||
      filters.account !== 'ALL' ||
      filters.category !== 'ALL' ||
      (filters.flow ?? 'ALL') !== 'ALL' ||
      Boolean(filters.searchQuery.trim())
    );
  }, [timeMode, filters.account, filters.category, filters.flow, filters.searchQuery]);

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
    settings.accounts,
    settings.categories,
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
            <SettingsGearButton />
          </View>
        </View>

        {/* Net Worth Hero Card */}
        <NetWorthHeroCard stats={kpiStats} />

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

        {/* Search Bar */}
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
            value={filters.searchQuery}
            onChangeText={(text) => setFilter({ searchQuery: text })}
            placeholder="搜尋品項、備註、帳戶或金額..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
            returnKeyType="search"
            accessibilityLabel="搜尋交易明細"
          />
          {Boolean(filters.searchQuery) && (
            <Pressable
              onPress={() => setFilter({ searchQuery: '' })}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="清除搜尋"
            >
              <X size={16} color={colors.textMuted} />
            </Pressable>
          )}
        </View>

        {/* Horizontal Filter Pills */}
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

        {/* Timeline Section Title */}
        <View style={styles.timelineTitleRow}>
          <View style={styles.timelineTitleLeft}>
            <Filter size={13} color={isFintech ? colors.primary : colors.accent} />
            <Text
              style={[
                styles.timelineTitle,
                !isCyberpunk && styles.sansFont,
                { color: colors.textSecondary },
              ]}
            >
              交易明細時間軸
            </Text>
          </View>
        </View>
      </View>
    ),
    [
      colors,
      chipPulse,
      isFintech,
      isCyberpunk,
      isChiikawa,
      borderWidth,
      radius,
      kpiStats,
      refreshError,
      filters.searchQuery,
      filters.account,
      filters.category,
      filters.flow,
      setFilter,
      handleOpenTimePicker,
      timeMode,
      timePillLabel,
      hasActiveFilters,
      handleReset,
    ],
  );

  const keyExtractor = useCallback((item: Transaction, index: number) => {
    if (item.id !== undefined && item.id !== null && String(item.id).trim() !== '') {
      return `tx-id-${item.id}`;
    }
    if (item.rowNumber !== undefined && item.rowNumber !== null) {
      return `tx-row-${item.rowNumber}`;
    }
    return `tx-fallback-${item.date}-${item.time}-${index}`;
  }, []);

  const renderSectionHeader = useCallback(
    ({ section }: { section: DateGroupedSection }) => {
      const { title, badge } = formatDateHeader(section.date, todayKey, yesterdayKey);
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
          </View>
        </View>
      );
    },
    [
      todayKey,
      yesterdayKey,
      colors.textSecondary,
      colors.primaryBg,
      colors.primaryGlow,
      colors.primary,
      isFintech,
      isCyberpunk,
    ],
  );

  const renderItem = useCallback(
    ({ item }: { item: Transaction }) => (
      <View style={styles.txItemWrapper}>
        <TransactionCard
          transaction={item}
          baseCurrency={baseCurrency}
          exchangeRates={exchangeRates}
        />
      </View>
    ),
    [baseCurrency, exchangeRates],
  );

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <CyberNeuralBackground />
      <SectionList<Transaction, DateGroupedSection>
        style={styles.transparentBg}
        sections={sections}
        keyExtractor={keyExtractor}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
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
    paddingRight: 8,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 11,
    paddingVertical: 7,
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
    marginTop: 2,
    marginBottom: 2,
  },
  timelineTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timelineTitle: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionDateText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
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
