import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { RotateCcw, Save, Trash2 } from 'lucide-react-native';
import { LedgerIcon } from '@/components/LedgerIcon';
import { SettingsModalFrame } from '@/components/settings/SettingsModalFrame';
import { MONO_FONT } from '@/components/ui/HudReticle';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { SpringSegmentedControl } from '@/components/ui/SpringSegmentedControl';
import { useLedgerStore } from '@/store/useLedgerStore';
import { getCategoryMeta, HUD_RADIUS } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import {
  computePreviousMonthCategorySpent,
  getEffectiveCategoryBudget,
} from '@/utils/budget';
import { convertCurrency, formatMoney, getCurrencySymbol } from '@/utils/currency';

type BudgetEditScope = 'default' | 'month';

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'TWD']);

function formatInputAmount(amount: number, currency: string): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  if (ZERO_DECIMAL_CURRENCIES.has(currency.trim().toUpperCase())) {
    return String(Math.round(amount));
  }
  const rounded = Math.round(amount * 100) / 100;
  return String(rounded);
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

interface CategoryBudgetEditSheetProps {
  visible: boolean;
  category: string | null;
  yearMonth: string;
  currentSpent: number;
  onClose: () => void;
}

export function CategoryBudgetEditSheet({
  visible,
  category,
  yearMonth,
  currentSpent,
  onClose,
}: CategoryBudgetEditSheetProps) {
  const { colors } = useAppTheme();
  const transactions = useLedgerStore((s) => s.transactions);
  const settings = useLedgerStore((s) => s.settings);
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const exchangeRates = useLedgerStore((s) => s.exchangeRates);
  const setCategoryBudget = useLedgerStore((s) => s.setCategoryBudget);
  const clearCategoryBudget = useLedgerStore((s) => s.clearCategoryBudget);

  const budgetConfig = settings.budgetConfig;
  const budgetCurrency = budgetConfig?.currency ?? baseCurrency;
  const allowDecimals = !ZERO_DECIMAL_CURRENCIES.has(baseCurrency.trim().toUpperCase());

  const effective = useMemo(() => {
    if (!category) return { limit: null, isOverride: false, defaultLimit: null };
    return getEffectiveCategoryBudget(budgetConfig, yearMonth, category);
  }, [budgetConfig, yearMonth, category]);

  const defaultInBase = useMemo(() => {
    if (effective.defaultLimit === null) return null;
    return convertCurrency(effective.defaultLimit, budgetCurrency, baseCurrency, exchangeRates);
  }, [effective.defaultLimit, budgetCurrency, baseCurrency, exchangeRates]);

  const effectiveInBase = useMemo(() => {
    if (effective.limit === null) return null;
    return convertCurrency(effective.limit, budgetCurrency, baseCurrency, exchangeRates);
  }, [effective.limit, budgetCurrency, baseCurrency, exchangeRates]);

  const prevMonthRounded = useMemo(() => {
    if (!category) return 0;
    const prevMap = computePreviousMonthCategorySpent(
      transactions,
      yearMonth,
      baseCurrency,
      exchangeRates,
    );
    const prevSpent = prevMap[category] ?? 0;
    if (prevSpent <= 0) return 0;
    return Math.ceil(prevSpent / 100) * 100;
  }, [category, transactions, yearMonth, baseCurrency, exchangeRates]);

  const [scope, setScope] = useState<BudgetEditScope>('default');
  const [amountText, setAmountText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isBusyRef = useRef(false);
  const hasEditedRef = useRef(false);

  useEffect(() => {
    if (!visible || !category) {
      setErrorMsg(null);
      isBusyRef.current = false;
      setIsBusy(false);
      hasEditedRef.current = false;
      return;
    }
    const initialScope: BudgetEditScope = effective.isOverride ? 'month' : 'default';
    setScope(initialScope);
    const initialAmount = initialScope === 'month' ? effectiveInBase : defaultInBase;
    setAmountText(initialAmount !== null ? formatInputAmount(initialAmount, baseCurrency) : '');
    setErrorMsg(null);
    hasEditedRef.current = false;
  }, [visible, category, effective.isOverride, effectiveInBase, defaultInBase, baseCurrency]);

  const handleScopeChange = (nextScope: BudgetEditScope) => {
    setScope(nextScope);
    setErrorMsg(null);
    if (!hasEditedRef.current) {
      const targetVal = nextScope === 'month' ? effectiveInBase : defaultInBase;
      setAmountText(targetVal !== null ? formatInputAmount(targetVal, baseCurrency) : '');
    }
  };

  const handleNudge = (delta: number) => {
    hasEditedRef.current = true;
    setErrorMsg(null);
    const current = Number(amountText);
    const baseVal = Number.isFinite(current) && current > 0 ? current : 0;
    const nextVal = Math.max(0, baseVal + delta);
    setAmountText(nextVal > 0 ? formatInputAmount(nextVal, baseCurrency) : '');
  };

  const handleApplyPreviousMonth = () => {
    if (prevMonthRounded <= 0) return;
    hasEditedRef.current = true;
    setErrorMsg(null);
    setAmountText(formatInputAmount(prevMonthRounded, baseCurrency));
  };

  const handleSave = async () => {
    if (!category || isBusyRef.current) return;
    const parsed = Number(amountText);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setErrorMsg('請輸入大於 0 的預算金額');
      return;
    }
    isBusyRef.current = true;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      console.log(
        `[CategoryBudgetEditSheet/save] Submit - Cat:${category}, Scope:${scope}, YM:${yearMonth}, Amt:${parsed} ${baseCurrency}`,
      );
      await setCategoryBudget({
        category,
        amount: parsed,
        scope,
        yearMonth,
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '儲存預算失敗';
      console.warn('[CategoryBudgetEditSheet/save] Error -', msg);
      setErrorMsg(msg);
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleClear = async () => {
    if (!category || isBusyRef.current) return;
    isBusyRef.current = true;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      console.log(
        `[CategoryBudgetEditSheet/clear] Submit - Cat:${category}, Scope:${scope}, YM:${yearMonth}`,
      );
      await clearCategoryBudget({
        category,
        scope,
        yearMonth,
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '移除預算失敗';
      console.warn('[CategoryBudgetEditSheet/clear] Error -', msg);
      setErrorMsg(msg);
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const catMeta = getCategoryMeta(category ?? '');
  const canClearMonth = scope === 'month' && effective.isOverride;
  const canClearDefault = scope === 'default' && effective.defaultLimit !== null;
  const showClearBtn = canClearMonth || canClearDefault;
  const isRevertToDefault = canClearMonth && effective.defaultLimit !== null;

  const scopeOptions = useMemo(
    () => [
      { value: 'default' as BudgetEditScope, label: '每月預設模板', activeColor: colors.primary },
      { value: 'month' as BudgetEditScope, label: `僅限 ${yearMonth}`, activeColor: colors.accent },
    ],
    [colors.primary, colors.accent, yearMonth],
  );

  return (
    <SettingsModalFrame
      visible={visible}
      title={category ? `${category} 預算` : '類別預算'}
      subtitle={`基準幣別 ${baseCurrency}`}
      onClose={onClose}
      accentVariant={scope === 'month' ? 'accent' : 'primary'}
    >
      {/* Category Badge + Current Month Spent Hint */}
      <View
        style={[
          styles.contextCard,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.contextLeft}>
          <View
            style={[
              styles.catIconBox,
              {
                backgroundColor: catMeta.bgColor,
                borderColor: `${catMeta.color}50`,
              },
            ]}
          >
            <LedgerIcon name={catMeta.icon} size={16} color={catMeta.color} />
          </View>
          <View>
            <Text style={[styles.hintLabel, { color: colors.textMuted }]}>
              {yearMonth} 本月已花
            </Text>
            <Text style={[styles.hintValue, { color: colors.text }]}>
              {formatMoney(currentSpent, baseCurrency)}
            </Text>
          </View>
        </View>

        {defaultInBase !== null ? (
          <View style={styles.defaultBadge}>
            <Text style={[styles.defaultBadgeLabel, { color: colors.textMuted }]}>
              預設模板
            </Text>
            <Text style={[styles.defaultBadgeVal, { color: colors.primary }]}>
              {formatMoney(defaultInBase, baseCurrency)}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Scope Segmented Control */}
      <SpringSegmentedControl
        options={scopeOptions}
        value={scope}
        onChange={handleScopeChange}
        size="sm"
        accessibilityLabel="預算套用範圍"
      />

      {/* Numeric Amount Input */}
      <View style={styles.inputGroup}>
        <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
          {scope === 'month' ? `${yearMonth} 單月上限 (${baseCurrency})` : `每月預算上限 (${baseCurrency})`}
        </Text>
        <View
          style={[
            styles.inputRow,
            {
              backgroundColor: colors.inputBg,
              borderColor: errorMsg ? colors.expense : scope === 'month' ? colors.accent : colors.primary,
            },
          ]}
        >
          <Text style={[styles.currencyPrefix, { color: colors.textMuted }]}>
            {getCurrencySymbol(baseCurrency)}
          </Text>
          <TextInput
            value={amountText}
            onChangeText={(txt) => {
              hasEditedRef.current = true;
              setErrorMsg(null);
              setAmountText(sanitizeNumericInput(txt, allowDecimals));
            }}
            placeholder="輸入預算金額"
            placeholderTextColor={colors.textMuted}
            keyboardType={allowDecimals ? 'decimal-pad' : 'number-pad'}
            returnKeyType="done"
            style={[styles.amountInput, { color: colors.text }]}
          />
        </View>
      </View>

      {/* Nudge Chips */}
      <View style={styles.nudgeRow}>
        {[
          { label: '+500', delta: 500 },
          { label: '+1,000', delta: 1000 },
          { label: '-500', delta: -500 },
        ].map((chip) => (
          <Pressable
            key={chip.label}
            onPress={() => handleNudge(chip.delta)}
            style={({ pressed }) => [
              styles.nudgeChip,
              {
                backgroundColor: colors.chipBg,
                borderColor: colors.border,
              },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.nudgeText, { color: colors.text }]}>{chip.label}</Text>
          </Pressable>
        ))}

        <Pressable
          onPress={handleApplyPreviousMonth}
          disabled={prevMonthRounded <= 0}
          style={({ pressed }) => [
            styles.nudgeChip,
            styles.prevMonthChip,
            {
              backgroundColor: prevMonthRounded > 0 ? colors.primaryBg : colors.surfaceElevated,
              borderColor: prevMonthRounded > 0 ? `${colors.primary}60` : colors.border,
              opacity: prevMonthRounded > 0 ? 1 : 0.48,
            },
            pressed && prevMonthRounded > 0 && styles.pressed,
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.nudgeText,
              { color: prevMonthRounded > 0 ? colors.primary : colors.textMuted },
            ]}
          >
            {prevMonthRounded > 0
              ? `套用上月實支 (${formatMoney(prevMonthRounded, baseCurrency)})`
              : '套用上月實支'}
          </Text>
        </Pressable>
      </View>

      {errorMsg ? (
        <Text style={[styles.errorText, { color: colors.expense }]}>{errorMsg}</Text>
      ) : null}

      {/* Action Buttons */}
      <View style={styles.actionsRow}>
        {showClearBtn ? (
          <SpringPressable
            onPress={handleClear}
            disabled={isBusy}
            pressedScale={0.96}
            haptic="light"
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: isRevertToDefault ? colors.accentBg : colors.expenseBg,
                borderColor: isRevertToDefault ? `${colors.accent}60` : `${colors.expense}60`,
              },
            ]}
          >
            {isRevertToDefault ? (
              <RotateCcw size={14} color={colors.accent} />
            ) : (
              <Trash2 size={14} color={colors.expense} />
            )}
            <Text
              style={[
                styles.secondaryBtnText,
                { color: isRevertToDefault ? colors.accent : colors.expense },
              ]}
            >
              {isRevertToDefault ? '還原為預設' : '移除預算'}
            </Text>
          </SpringPressable>
        ) : null}

        <SpringPressable
          onPress={handleSave}
          disabled={isBusy}
          pressedScale={0.96}
          haptic="light"
          style={[
            styles.primaryBtn,
            {
              backgroundColor: scope === 'month' ? colors.accent : colors.primary,
            },
          ]}
        >
          {isBusy ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <Save size={15} color={colors.onPrimary} />
          )}
          <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>
            儲存預算
          </Text>
        </SpringPressable>
      </View>
    </SettingsModalFrame>
  );
}

const styles = StyleSheet.create({
  contextCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  contextLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  catIconBox: {
    width: 34,
    height: 34,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintLabel: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
  },
  hintValue: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  defaultBadge: {
    alignItems: 'flex-end',
  },
  defaultBadgeLabel: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '600',
  },
  defaultBadgeVal: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: HUD_RADIUS,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    height: 48,
    gap: 8,
  },
  currencyPrefix: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '700',
  },
  amountInput: {
    flex: 1,
    fontFamily: MONO_FONT,
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  nudgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  nudgeChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
  },
  prevMonthChip: {
    flexGrow: 1,
    alignItems: 'center',
  },
  nudgeText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  errorText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '700',
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    borderRadius: HUD_RADIUS,
  },
  primaryBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  pressed: {
    opacity: 0.78,
  },
});
