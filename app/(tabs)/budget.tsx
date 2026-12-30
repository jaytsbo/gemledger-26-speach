import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  ActivityIndicator,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Line, LinearGradient, Pattern, Rect, Stop } from 'react-native-svg';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Save,
  SlidersHorizontal,
  Target,
  Trash2,
  X,
} from 'lucide-react-native';
import { LedgerIcon } from '@/components/LedgerIcon';
import { ChiikawaCharacterSprite } from '@/components/chiikawa/ChiikawaCharacterSprite';
import { BatchBudgetSetupModal } from '@/components/budget/BatchBudgetSetupModal';
import { BudgetHeroCard } from '@/components/budget/BudgetHeroCard';
import { CategoryBudgetCard } from '@/components/budget/CategoryBudgetCard';
import { CategoryBudgetEditSheet } from '@/components/budget/CategoryBudgetEditSheet';
import { SettingsModalFrame } from '@/components/settings/SettingsModalFrame';
import { CyberNeuralBackground } from '@/components/ui/CyberNeuralBackground';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { SettingsGearButton } from '@/components/ui/SettingsGearButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { SpringSegmentedControl } from '@/components/ui/SpringSegmentedControl';
import { useLedgerStore } from '@/store/useLedgerStore';
import {
  getCategoryMeta,
  HUD_RADIUS,
  HUD_RADIUS_LG,
  ThemeColors,
} from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { BudgetStatus } from '@/types/ledger';
import {
  computeMonthlyBudgetSummary,
  getEffectiveTotalCap,
  UnbudgetedCategoryItem,
} from '@/utils/budget';
import { convertCurrency, formatMoney, getCurrencySymbol } from '@/utils/currency';
import { getLocalDateStr } from '@/utils/dateTime';
import { isMascotVisible } from '@/utils/chiikawaCompanion';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'TWD']);

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return getLocalDateStr().slice(0, 7);
  }
  const dt = new Date(year, month - 1 + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function getStatusColor(status: BudgetStatus, colors: ThemeColors): string {
  if (status === 'over') return colors.expense;
  if (status === 'warning') return colors.warning;
  return colors.income;
}

function formatInputAmount(amount: number, currency: string): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  if (ZERO_DECIMAL_CURRENCIES.has(currency.trim().toUpperCase())) {
    return String(Math.round(amount));
  }
  return String(Math.round(amount * 100) / 100);
}

function sanitizeNumericInput(raw: string, allowDecimals: boolean): string {
  const cleaned = raw.replace(allowDecimals ? /[^0-9.]/g : /[^0-9]/g, '');
  if (!allowDecimals) return cleaned;
  const firstDot = cleaned.indexOf('.');
  if (firstDot === -1) return cleaned;
  const intPart = cleaned.slice(0, firstDot + 1);
  const decPart = cleaned.slice(firstDot + 1).replace(/\./g, '').slice(0, 2);
  return `${intPart}${decPart}`;
}

export default function BudgetScreen() {
  const insets = useSafeAreaInsets();
  const { colors, isDark, isChiikawa, preset, radius } = useAppTheme();

  const transactions = useLedgerStore((s) => s.transactions);
  const settings = useLedgerStore((s) => s.settings);
  const companion = settings.chiikawaCompanion;
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const exchangeRates = useLedgerStore((s) => s.exchangeRates);
  const refreshAll = useLedgerStore((s) => s.refreshAll);
  const setTotalBudgetCap = useLedgerStore((s) => s.setTotalBudgetCap);

  const [todayStr, setTodayStr] = useState(() => getLocalDateStr());
  const currentYearMonth = todayStr.slice(0, 7);

  useFocusEffect(
    useCallback(() => {
      const nextToday = getLocalDateStr();
      setTodayStr((prev) => (prev !== nextToday ? nextToday : prev));
    }, []),
  );

  const [yearMonth, setYearMonth] = useState(() => getLocalDateStr().slice(0, 7));
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Modals & Sheets
  const [monthPickerVisible, setMonthPickerVisible] = useState(false);
  const [batchModalVisible, setBatchModalVisible] = useState(false);
  const [unbudgetedPickerVisible, setUnbudgetedPickerVisible] = useState(false);
  const [editTarget, setEditTarget] = useState<{
    category: string;
    spent: number;
  } | null>(null);
  const [totalCapModalVisible, setTotalCapModalVisible] = useState(false);

  const summary = useMemo(
    () =>
      computeMonthlyBudgetSummary({
        transactions,
        categories: settings.categories,
        budgetConfig: settings.budgetConfig,
        yearMonth,
        baseCurrency,
        exchangeRates,
        todayStr,
      }),
    [
      transactions,
      settings.categories,
      settings.budgetConfig,
      yearMonth,
      baseCurrency,
      exchangeRates,
      todayStr,
    ],
  );

  // Clear stale accordion selection if category disappears
  useEffect(() => {
    if (
      expandedCategory &&
      !summary.budgetedCategories.some((item) => item.category === expandedCategory)
    ) {
      setExpandedCategory(null);
    }
  }, [expandedCategory, summary.budgetedCategories]);

  // Available months for Month Picker Modal
  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    for (let offset = -11; offset <= 2; offset += 1) {
      set.add(shiftYearMonth(currentYearMonth, offset));
    }
    set.add(yearMonth);
    for (const tx of transactions) {
      const ym = (tx.date || '').trim().slice(0, 7);
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) {
        set.add(ym);
      }
    }
    const cfg = settings.budgetConfig;
    if (cfg?.monthlyOverrides) {
      for (const ym of Object.keys(cfg.monthlyOverrides)) {
        if (/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) set.add(ym);
      }
    }
    if (cfg?.totalCapOverrides) {
      for (const ym of Object.keys(cfg.totalCapOverrides)) {
        if (/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) set.add(ym);
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [currentYearMonth, yearMonth, transactions, settings.budgetConfig]);

  const handleStepMonth = (delta: number) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    const nextYm = shiftYearMonth(yearMonth, delta);
    console.log(`[BudgetScreen/monthStep] Change - ${yearMonth} -> ${nextYm}`);
    setYearMonth(nextYm);
  };

  const handleSelectMonth = (ym: string) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    console.log(`[BudgetScreen/monthPick] Select - ${ym}`);
    setYearMonth(ym);
    setMonthPickerVisible(false);
  };

  const handleToggleCategory = (category: string) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedCategory((prev) => {
      const next = prev === category ? null : category;
      console.log(`[BudgetScreen/accordion] Toggle - Category:${next ?? 'COLLAPSED'}`);
      return next;
    });
  };

  const handleOpenAddCategoryBudget = () => {
    if (summary.unbudgetedCategories.length === 0) {
      console.log('[BudgetScreen/addCategoryBudget] AllAllocated - Opening BatchBudgetSetupModal');
      setBatchModalVisible(true);
      return;
    }
    console.log(
      `[BudgetScreen/addCategoryBudget] Picker - Options:${summary.unbudgetedCategories.length}`,
    );
    setUnbudgetedPickerVisible(true);
  };

  const handlePickUnbudgetedCategory = (item: UnbudgetedCategoryItem) => {
    setUnbudgetedPickerVisible(false);
    setEditTarget({ category: item.category, spent: item.spent });
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    console.log('[BudgetScreen/refresh] Request - Refreshing ledger data');
    try {
      await refreshAll(true);
    } catch (err) {
      console.warn('[BudgetScreen/refresh] Error -', err);
    } finally {
      setRefreshing(false);
    }
  };

  const monthDotColor = summary.hasAnyBudget
    ? getStatusColor(summary.totalStatus, colors)
    : colors.primary;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <CyberNeuralBackground />

      <ScrollView
        style={styles.transparentBg}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 12, 20),
            paddingBottom: Math.max(insets.bottom + 104, 120),
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Top Header: Clean left vertical accent bar + 月度預算 title ONLY + right Batch & SettingsGear */}
        <View style={styles.headerRow}>
          <View style={styles.headerTitleWrap}>
            <View
              style={[
                styles.titleAccent,
                {
                  backgroundColor: colors.primary,
                  shadowColor: colors.primary,
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: isChiikawa ? 0 : (isDark ? 0.65 : 0.3),
                  shadowRadius: 8,
                  borderRadius: isChiikawa ? 3 : 2,
                },
              ]}
            />
            <Text style={[styles.pageTitle, { color: colors.text }]}>月度預算</Text>
          </View>

          <View style={styles.headerRightRow}>
            <SpringPressable
              onPress={() => setBatchModalVisible(true)}
              pressedScale={0.95}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel="批次設定月度預算"
              style={[
                styles.batchBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.cardBorder,
                  borderRadius: isChiikawa ? 999 : HUD_RADIUS,
                  borderWidth: isChiikawa ? 1.5 : 1,
                },
              ]}
            >
              <SlidersHorizontal size={13} color={colors.primary} strokeWidth={2.2} />
              <Text style={[styles.batchBtnText, { color: colors.text }]}>批次設定</Text>
            </SpringPressable>

            <SettingsGearButton />
          </View>
        </View>

        {/* Slim Month Bar: <  [6px glowing dot] YYYY-MM  > */}
        <View
          style={[
            styles.monthBar,
            {
              backgroundColor: colors.surface,
              borderColor: colors.cardBorder,
              borderRadius: isChiikawa ? radius.card : HUD_RADIUS,
              borderWidth: isChiikawa ? 1.5 : 1,
            },
          ]}
        >
          <SpringPressable
            onPress={() => handleStepMonth(-1)}
            pressedScale={0.9}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="上一個月"
            style={[
              styles.monthArrowBtn,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: isChiikawa ? 999 : 6,
              },
            ]}
          >
            <ChevronLeft size={16} color={colors.textSecondary} />
          </SpringPressable>

          <Pressable
            onPress={() => setMonthPickerVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={`選擇月份，目前為 ${yearMonth}`}
            style={({ pressed }) => [styles.monthCenterBtn, pressed && styles.pressed]}
          >
            <View
              style={[
                styles.monthGlowDot,
                {
                  backgroundColor: monthDotColor,
                  shadowColor: monthDotColor,
                  shadowOpacity: isChiikawa ? 0 : 0.95,
                  elevation: isChiikawa ? 0 : 3,
                },
              ]}
            />
            <Text style={[styles.monthText, { color: colors.text }]}>{yearMonth}</Text>
          </Pressable>

          <SpringPressable
            onPress={() => handleStepMonth(1)}
            pressedScale={0.9}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="下一個月"
            style={[
              styles.monthArrowBtn,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: isChiikawa ? 999 : 6,
              },
            ]}
          >
            <ChevronRight size={16} color={colors.textSecondary} />
          </SpringPressable>
        </View>

        {/* Hero Card OR Empty State */}
        {!summary.hasAnyBudget ? (
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: isChiikawa ? colors.card : undefined,
                borderRadius: radius.card,
                borderWidth: isChiikawa ? 1.5 : 1,
                borderColor: isChiikawa
                  ? colors.cardBorder
                  : isDark
                    ? 'rgba(0, 240, 255, 0.45)'
                    : colors.primary,
                shadowColor: isChiikawa ? colors.shadow : colors.primary,
                shadowOpacity: isChiikawa ? (isDark ? 0.28 : 0.08) : 0.28,
                elevation: isChiikawa ? 3 : 6,
              },
            ]}
          >
            {!isChiikawa ? (
              <>
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                  <Svg width="100%" height="100%" preserveAspectRatio="none">
                    <Defs>
                      <LinearGradient id="budgetEmptyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <Stop offset="0%" stopColor={colors.heroGradientStart} stopOpacity="0.82" />
                        <Stop offset="55%" stopColor={colors.heroGradientMid} stopOpacity="0.82" />
                        <Stop offset="100%" stopColor={colors.heroGradientEnd} stopOpacity="0.88" />
                      </LinearGradient>
                      <Pattern
                        id="budgetEmptyGrid"
                        width="20"
                        height="20"
                        patternUnits="userSpaceOnUse"
                      >
                        <Line
                          x1="20"
                          y1="0"
                          x2="20"
                          y2="20"
                          stroke={colors.gridLine}
                          strokeWidth="1"
                        />
                        <Line
                          x1="0"
                          y1="20"
                          x2="20"
                          y2="20"
                          stroke={colors.gridLine}
                          strokeWidth="1"
                        />
                      </Pattern>
                    </Defs>
                    <Rect x="0" y="0" width="100%" height="100%" fill="url(#budgetEmptyGrad)" />
                    <Rect x="0" y="0" width="100%" height="100%" fill="url(#budgetEmptyGrid)" />
                  </Svg>
                </View>
                <HudReticle variant="primary" color={colors.primary} />
              </>
            ) : null}

            {isChiikawa && isMascotVisible(companion?.character) ? (
              <ChiikawaCharacterSprite
                character={companion.character}
                mood="idle"
                size={68}
              />
            ) : (
              <View
                style={[
                  styles.emptyIconWrap,
                  isChiikawa
                    ? {
                        backgroundColor: colors.primaryBg,
                        borderColor: colors.primaryGlow,
                        borderRadius: 999,
                      }
                    : {
                        backgroundColor: 'rgba(0, 240, 255, 0.12)',
                        borderColor: 'rgba(0, 240, 255, 0.42)',
                      },
                ]}
              >
                <Target
                  size={26}
                  color={isChiikawa ? colors.primary : '#00F0FF'}
                  strokeWidth={2.1}
                />
              </View>
            )}

            <Text
              style={[
                styles.emptyTitle,
                { color: isChiikawa ? colors.text : '#F0F9FF' },
              ]}
            >
              尚未設定月度預算
            </Text>
            <Text
              style={[
                styles.emptySubtitle,
                { color: isChiikawa ? colors.textSecondary : '#94A3B8' },
              ]}
            >
              為各消費分類建立每月上限，即時掌握花費節奏與日均可用額度
            </Text>

            <SpringPressable
              onPress={() => setBatchModalVisible(true)}
              pressedScale={0.96}
              haptic="light"
              accessibilityRole="button"
              accessibilityLabel="立即設定月度預算"
              style={[
                styles.emptyCtaBtn,
                {
                  backgroundColor: isChiikawa ? colors.primary : '#00F0FF',
                  borderRadius: isChiikawa ? radius.md : HUD_RADIUS,
                },
              ]}
            >
              <Text
                style={[
                  styles.emptyCtaText,
                  { color: isChiikawa ? colors.onPrimary : '#050811' },
                ]}
              >
                立即設定月度預算
              </Text>
            </SpringPressable>
          </View>
        ) : (
          <>
            <BudgetHeroCard
              summary={summary}
              onEditTotalCap={() => setTotalCapModalVisible(true)}
            />

            {/* Single-Card Accordion Category Budget List */}
            {summary.budgetedCategories.length > 0 ? (
              <View style={styles.categoryList}>
                {summary.budgetedCategories.map((item) => (
                  <CategoryBudgetCard
                    key={item.category}
                    item={item}
                    currency={summary.currency}
                    pace={summary.pace}
                    expanded={expandedCategory === item.category}
                    onToggleExpand={() => handleToggleCategory(item.category)}
                    onEdit={() =>
                      setEditTarget({ category: item.category, spent: item.spent })
                    }
                  />
                ))}
              </View>
            ) : null}

            {/* One Dashed Ghost Button Below Category Cards */}
            <SpringPressable
              onPress={handleOpenAddCategoryBudget}
              pressedScale={0.97}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel="新增類別預算"
              style={[
                styles.ghostAddBtn,
                {
                  borderColor: isChiikawa
                    ? colors.cardBorder
                    : isDark
                      ? 'rgba(0, 240, 255, 0.36)'
                      : colors.border,
                  backgroundColor: isChiikawa
                    ? colors.surface
                    : isDark
                      ? 'rgba(10, 15, 30, 0.42)'
                      : colors.surface,
                  borderRadius: isChiikawa ? radius.card : HUD_RADIUS,
                },
              ]}
            >
              <Text style={[styles.ghostAddText, { color: colors.primary }]}>
                ＋ 新增類別預算
              </Text>
            </SpringPressable>
          </>
        )}
      </ScrollView>

      {/* Month Picker Modal */}
      <Modal
        visible={monthPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setMonthPickerVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setMonthPickerVisible(false)}
        >
          <Pressable
            style={[
              styles.pickerSheet,
              {
                backgroundColor: colors.modalBg,
                borderColor: isChiikawa ? colors.cardBorder : colors.primary,
                borderTopLeftRadius: isChiikawa ? radius.card : HUD_RADIUS_LG,
                borderTopRightRadius: isChiikawa ? radius.card : HUD_RADIUS_LG,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <HudReticle variant="primary" />
            <View style={styles.pickerHeader}>
              <Text style={[styles.pickerTitle, { color: colors.text }]}>選擇月份</Text>
              <Pressable
                onPress={() => setMonthPickerVisible(false)}
                style={[
                  styles.pickerCloseBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.cardBorder,
                    borderRadius: isChiikawa ? 999 : HUD_RADIUS,
                  },
                ]}
              >
                <X size={16} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.pickerScroll}
              showsVerticalScrollIndicator={false}
            >
              {monthOptions.map((ym) => {
                const isSelected = ym === yearMonth;
                const label = ym === currentYearMonth ? `${ym}（本月）` : ym;
                return (
                  <Pressable
                    key={ym}
                    onPress={() => handleSelectMonth(ym)}
                    style={({ pressed }) => [
                      styles.pickerOption,
                      {
                        backgroundColor: isSelected
                          ? colors.primaryBg
                          : colors.surfaceElevated,
                        borderColor: isSelected ? colors.primary : colors.cardBorder,
                        borderRadius: isChiikawa ? radius.md : HUD_RADIUS,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.pickerOptionText,
                        { color: isSelected ? colors.primary : colors.text },
                      ]}
                    >
                      {label}
                    </Text>
                    {isSelected ? (
                      <Check size={16} color={colors.primary} strokeWidth={2.5} />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Unbudgeted Category Picker Modal */}
      <Modal
        visible={unbudgetedPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setUnbudgetedPickerVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setUnbudgetedPickerVisible(false)}
        >
          <Pressable
            style={[
              styles.pickerSheet,
              {
                backgroundColor: colors.modalBg,
                borderColor: isChiikawa ? colors.cardBorder : colors.primary,
                borderTopLeftRadius: isChiikawa ? radius.card : HUD_RADIUS_LG,
                borderTopRightRadius: isChiikawa ? radius.card : HUD_RADIUS_LG,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <HudReticle variant="primary" />
            <View style={styles.pickerHeader}>
              <Text style={[styles.pickerTitle, { color: colors.text }]}>
                選擇要設定預算的類別
              </Text>
              <Pressable
                onPress={() => setUnbudgetedPickerVisible(false)}
                style={[
                  styles.pickerCloseBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.cardBorder,
                    borderRadius: isChiikawa ? 999 : HUD_RADIUS,
                  },
                ]}
              >
                <X size={16} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.pickerScroll}
              showsVerticalScrollIndicator={false}
            >
              {summary.unbudgetedCategories.map((item) => {
                const meta = getCategoryMeta(item.category, preset);
                const catColor = isChiikawa ? meta.color : item.color;
                return (
                  <Pressable
                    key={item.category}
                    onPress={() => handlePickUnbudgetedCategory(item)}
                    style={({ pressed }) => [
                      styles.pickerOption,
                      {
                        backgroundColor: colors.surfaceElevated,
                        borderColor: colors.cardBorder,
                        borderRadius: isChiikawa ? radius.md : HUD_RADIUS,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.unbudgetedRowLeft}>
                      <View
                        style={[
                          styles.unbudgetedIconBox,
                          {
                            backgroundColor: meta.bgColor,
                            borderColor: `${catColor}45`,
                            borderRadius: isChiikawa ? 10 : 6,
                          },
                        ]}
                      >
                        <LedgerIcon name={item.icon} size={15} color={catColor} />
                      </View>
                      <Text style={[styles.pickerOptionText, { color: colors.text }]}>
                        {item.category}
                      </Text>
                    </View>
                    {item.spent > 0 ? (
                      <Text style={[styles.unbudgetedSpentHint, { color: colors.textMuted }]}>
                        本月已花 {formatMoney(item.spent, summary.currency)}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Total Budget Cap Edit Modal */}
      <TotalCapEditModal
        visible={totalCapModalVisible}
        yearMonth={yearMonth}
        allocatedTotal={summary.allocatedTotal}
        onClose={() => setTotalCapModalVisible(false)}
        onSave={setTotalBudgetCap}
      />

      {/* Category Budget Edit Sheet */}
      <CategoryBudgetEditSheet
        visible={Boolean(editTarget)}
        category={editTarget?.category ?? null}
        yearMonth={yearMonth}
        currentSpent={editTarget?.spent ?? 0}
        onClose={() => setEditTarget(null)}
      />

      {/* Batch Budget Setup Modal */}
      <BatchBudgetSetupModal
        visible={batchModalVisible}
        onClose={() => setBatchModalVisible(false)}
      />
    </View>
  );
}

interface TotalCapEditModalProps {
  visible: boolean;
  yearMonth: string;
  allocatedTotal: number;
  onClose: () => void;
  onSave: (params: {
    amount: number | null;
    scope: 'default' | 'month';
    yearMonth?: string;
  }) => Promise<unknown>;
}

function TotalCapEditModal({
  visible,
  yearMonth,
  allocatedTotal,
  onClose,
  onSave,
}: TotalCapEditModalProps) {
  const { colors, isChiikawa, radius } = useAppTheme();
  const settings = useLedgerStore((s) => s.settings);
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const exchangeRates = useLedgerStore((s) => s.exchangeRates);

  const budgetConfig = settings.budgetConfig;
  const budgetCurrency = budgetConfig?.currency ?? baseCurrency;
  const allowDecimals = !ZERO_DECIMAL_CURRENCIES.has(baseCurrency.trim().toUpperCase());

  const effectiveCap = useMemo(
    () => getEffectiveTotalCap(budgetConfig, yearMonth),
    [budgetConfig, yearMonth],
  );

  const defaultCapInBase = useMemo(() => {
    if (effectiveCap.defaultLimit === null) return null;
    return convertCurrency(
      effectiveCap.defaultLimit,
      budgetCurrency,
      baseCurrency,
      exchangeRates,
    );
  }, [effectiveCap.defaultLimit, budgetCurrency, baseCurrency, exchangeRates]);

  const effectiveCapInBase = useMemo(() => {
    if (effectiveCap.limit === null) return null;
    return convertCurrency(
      effectiveCap.limit,
      budgetCurrency,
      baseCurrency,
      exchangeRates,
    );
  }, [effectiveCap.limit, budgetCurrency, baseCurrency, exchangeRates]);

  const [scope, setScope] = useState<'default' | 'month'>('default');
  const [capText, setCapText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isBusyRef = useRef(false);
  const hasEditedRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      setErrorMsg(null);
      isBusyRef.current = false;
      setIsBusy(false);
      hasEditedRef.current = false;
      return;
    }
    const initialScope: 'default' | 'month' = effectiveCap.isOverride ? 'month' : 'default';
    setScope(initialScope);
    const initialVal = initialScope === 'month' ? effectiveCapInBase : defaultCapInBase;
    setCapText(initialVal !== null ? formatInputAmount(initialVal, baseCurrency) : '');
    setErrorMsg(null);
    hasEditedRef.current = false;
  }, [visible, effectiveCap.isOverride, effectiveCapInBase, defaultCapInBase, baseCurrency]);

  const handleScopeChange = (nextScope: 'default' | 'month') => {
    setScope(nextScope);
    setErrorMsg(null);
    if (!hasEditedRef.current) {
      const targetVal = nextScope === 'month' ? effectiveCapInBase : defaultCapInBase;
      setCapText(targetVal !== null ? formatInputAmount(targetVal, baseCurrency) : '');
    }
  };

  const handleSubmit = async () => {
    if (isBusyRef.current) return;
    const trimmed = capText.trim();
    let parsed: number | null = null;
    if (trimmed.length > 0) {
      const num = Number(trimmed);
      if (!Number.isFinite(num) || num <= 0) {
        setErrorMsg('請輸入大於 0 的總上限，或清除以改用類別加總');
        return;
      }
      parsed = num;
    }
    isBusyRef.current = true;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      console.log(
        `[BudgetScreen/TotalCapModal] Save - Scope:${scope}, YM:${yearMonth}, Cap:${parsed ?? 'AUTO'}`,
      );
      await onSave({ amount: parsed, scope, yearMonth });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存總上限失敗');
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleClearCap = async () => {
    if (isBusyRef.current) return;
    isBusyRef.current = true;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      console.log(`[BudgetScreen/TotalCapModal] Clear - Scope:${scope}, YM:${yearMonth}`);
      await onSave({ amount: null, scope, yearMonth });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '清除總上限失敗');
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const scopeOptions = useMemo(
    () => [
      { value: 'default' as const, label: '每月預設上限', activeColor: colors.primary },
      { value: 'month' as const, label: `僅限 ${yearMonth}`, activeColor: colors.accent },
    ],
    [colors.primary, colors.accent, yearMonth],
  );

  const canClear =
    (scope === 'month' && effectiveCap.isOverride) ||
    (scope === 'default' && effectiveCap.defaultLimit !== null);

  return (
    <SettingsModalFrame
      visible={visible}
      title="調整月度總上限"
      subtitle={`基準幣別 ${baseCurrency}`}
      onClose={onClose}
      accentVariant={scope === 'month' ? 'accent' : 'primary'}
    >
      <View
        style={[
          styles.capHintBox,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: colors.border,
            borderRadius: isChiikawa ? radius.md : HUD_RADIUS,
          },
        ]}
      >
        <Text style={[styles.capHintLabel, { color: colors.textMuted }]}>
          目前各類別預算加總
        </Text>
        <Text style={[styles.capHintVal, { color: colors.text }]}>
          {formatMoney(allocatedTotal, baseCurrency)}
        </Text>
      </View>

      <SpringSegmentedControl
        options={scopeOptions}
        value={scope}
        onChange={handleScopeChange}
        size="sm"
        accessibilityLabel="總上限套用範圍"
      />

      <View
        style={[
          styles.capInputBox,
          {
            backgroundColor: colors.inputBg,
            borderColor: errorMsg ? colors.expense : scope === 'month' ? colors.accent : colors.primary,
            borderRadius: isChiikawa ? radius.md : HUD_RADIUS,
          },
        ]}
      >
        <Text style={[styles.capCurrencyPrefix, { color: colors.textMuted }]}>
          {getCurrencySymbol(baseCurrency)}
        </Text>
        <TextInput
          value={capText}
          onChangeText={(txt) => {
            hasEditedRef.current = true;
            setErrorMsg(null);
            setCapText(sanitizeNumericInput(txt, allowDecimals));
          }}
          placeholder="留空 = 自動使用類別加總"
          placeholderTextColor={colors.textMuted}
          keyboardType={allowDecimals ? 'decimal-pad' : 'number-pad'}
          style={[styles.capTextInput, { color: colors.text }]}
        />
      </View>

      {errorMsg ? (
        <Text style={[styles.capErrorText, { color: colors.expense }]}>{errorMsg}</Text>
      ) : null}

      <View style={styles.capActionsRow}>
        {canClear ? (
          <SpringPressable
            onPress={handleClearCap}
            disabled={isBusy}
            pressedScale={0.96}
            haptic="light"
            style={[
              styles.capClearBtn,
              {
                backgroundColor: colors.expenseBg,
                borderColor: `${colors.expense}60`,
                borderRadius: isChiikawa ? radius.md : HUD_RADIUS,
              },
            ]}
          >
            <Trash2 size={14} color={colors.expense} />
            <Text style={[styles.capClearText, { color: colors.expense }]}>
              {scope === 'month' && effectiveCap.defaultLimit !== null
                ? '還原預設'
                : '改用類別加總'}
            </Text>
          </SpringPressable>
        ) : null}

        <SpringPressable
          onPress={handleSubmit}
          disabled={isBusy}
          pressedScale={0.96}
          haptic="light"
          style={[
            styles.capSaveBtn,
            {
              backgroundColor: scope === 'month' ? colors.accent : colors.primary,
              borderRadius: isChiikawa ? radius.md : HUD_RADIUS,
            },
          ]}
        >
          {isBusy ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <Save size={15} color={colors.onPrimary} />
          )}
          <Text style={[styles.capSaveText, { color: colors.onPrimary }]}>
            儲存總上限
          </Text>
        </SpringPressable>
      </View>
    </SettingsModalFrame>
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
    gap: 12,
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
  titleAccent: {
    width: 4,
    height: 22,
    borderRadius: 2,
  },
  pageTitle: {
    fontFamily: MONO_FONT,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  batchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 11,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
  },
  batchBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  monthArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCenterBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  monthGlowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 6,
    elevation: 3,
  },
  monthText: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.6,
  },
  emptyCard: {
    position: 'relative',
    borderRadius: HUD_RADIUS_LG,
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 22,
    paddingVertical: 30,
    alignItems: 'center',
    gap: 10,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 6,
  },
  emptyIconWrap: {
    width: 52,
    height: 52,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontFamily: MONO_FONT,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  emptySubtitle: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    maxWidth: 280,
  },
  emptyCtaBtn: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: HUD_RADIUS,
  },
  emptyCtaText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  categoryList: {
    gap: 10,
  },
  ghostAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: HUD_RADIUS,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    paddingVertical: 13,
  },
  ghostAddText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.3,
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
    borderTopWidth: 1.5,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 28,
    maxHeight: '68%',
    gap: 12,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pickerTitle: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '800',
  },
  pickerCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerScroll: {
    maxHeight: 360,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    marginBottom: 8,
    gap: 10,
  },
  pickerOptionText: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  unbudgetedRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  unbudgetedIconBox: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unbudgetedSpentHint: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  capHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  capHintLabel: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  capHintVal: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  capInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: HUD_RADIUS,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    height: 48,
    gap: 8,
  },
  capCurrencyPrefix: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '700',
  },
  capTextInput: {
    flex: 1,
    fontFamily: MONO_FONT,
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  capErrorText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  capActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  capClearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
  },
  capClearText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '700',
  },
  capSaveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    borderRadius: HUD_RADIUS,
  },
  capSaveText: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.78,
  },
});
