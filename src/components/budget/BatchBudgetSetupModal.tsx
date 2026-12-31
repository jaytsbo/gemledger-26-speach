import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Save } from 'lucide-react-native';
import { LedgerIcon } from '@/components/LedgerIcon';
import { SettingsModalFrame } from '@/components/settings/SettingsModalFrame';
import { MONO_FONT } from '@/components/ui/HudReticle';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useLedgerStore } from '@/store/useLedgerStore';
import { getCategoryMeta, HUD_RADIUS } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import {
  DEFAULT_BUDGET_WARNING_THRESHOLD,
  isBudgetEligibleCategory,
} from '@/utils/budget';
import { convertCurrency, formatMoney, getCurrencySymbol } from '@/utils/currency';

const THRESHOLD_OPTIONS = [60, 70, 75, 80, 85, 90, 95] as const;
const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'TWD']);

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

interface BatchBudgetSetupModalProps {
  visible: boolean;
  onClose: () => void;
}

export function BatchBudgetSetupModal({ visible, onClose }: BatchBudgetSetupModalProps) {
  const { colors } = useAppTheme();
  const { height: windowHeight } = useWindowDimensions();
  const settings = useLedgerStore((s) => s.settings);
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const exchangeRates = useLedgerStore((s) => s.exchangeRates);
  const saveBatchBudgets = useLedgerStore((s) => s.saveBatchBudgets);

  const allowDecimals = !ZERO_DECIMAL_CURRENCIES.has(baseCurrency.trim().toUpperCase());
  const currencySymbol = getCurrencySymbol(baseCurrency);

  const eligibleCategories = useMemo(
    () =>
      settings.categories.filter((cat) =>
        isBudgetEligibleCategory(cat, settings.excludedFlowCategories),
      ),
    [settings.categories, settings.excludedFlowCategories],
  );

  const [totalCapText, setTotalCapText] = useState('');
  const [threshold, setThreshold] = useState<number>(DEFAULT_BUDGET_WARNING_THRESHOLD);
  const [categoryInputs, setCategoryInputs] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isBusyRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      setErrorMsg(null);
      isBusyRef.current = false;
      setIsBusy(false);
      return;
    }

    const cfg = settings.budgetConfig;
    const cfgCurrency = cfg?.currency ?? baseCurrency;

    if (cfg?.totalCapDefault && cfg.totalCapDefault > 0) {
      const convertedCap = convertCurrency(
        cfg.totalCapDefault,
        cfgCurrency,
        baseCurrency,
        exchangeRates,
      );
      setTotalCapText(formatInputAmount(convertedCap, baseCurrency));
    } else {
      setTotalCapText('');
    }

    setThreshold(
      cfg?.warningThresholdPercent ?? DEFAULT_BUDGET_WARNING_THRESHOLD,
    );

    const nextInputs: Record<string, string> = {};
    for (const cat of eligibleCategories) {
      const stored = cfg?.categoryDefaults?.[cat];
      if (stored && stored > 0) {
        const converted = convertCurrency(stored, cfgCurrency, baseCurrency, exchangeRates);
        nextInputs[cat] = formatInputAmount(converted, baseCurrency);
      } else {
        nextInputs[cat] = '';
      }
    }
    setCategoryInputs(nextInputs);
    setErrorMsg(null);
  }, [visible, settings.budgetConfig, baseCurrency, exchangeRates, eligibleCategories]);

  const allocatedSum = useMemo(() => {
    let sum = 0;
    for (const val of Object.values(categoryInputs)) {
      const num = Number(val);
      if (Number.isFinite(num) && num > 0) {
        sum += num;
      }
    }
    return sum;
  }, [categoryInputs]);

  const handleSave = async () => {
    if (isBusyRef.current) return;

    const trimmedCap = totalCapText.trim();
    let parsedCap: number | null = null;
    if (trimmedCap.length > 0) {
      const numCap = Number(trimmedCap);
      if (!Number.isFinite(numCap) || numCap <= 0) {
        setErrorMsg('總預算上限必須大於 0，或留空以使用類別加總');
        return;
      }
      parsedCap = numCap;
    }

    const nextDefaults: Record<string, number> = {};
    for (const cat of eligibleCategories) {
      const raw = (categoryInputs[cat] ?? '').trim();
      if (!raw) continue;
      const num = Number(raw);
      if (Number.isFinite(num) && num > 0) {
        nextDefaults[cat] = num;
      }
    }

    isBusyRef.current = true;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      console.log(
        `[BatchBudgetSetupModal/save] Submit - Cats:${Object.keys(nextDefaults).length}, Cap:${parsedCap ?? 'AUTO'}, Threshold:${threshold}%`,
      );
      await saveBatchBudgets({
        totalCapDefault: parsedCap,
        warningThresholdPercent: threshold,
        categoryDefaults: nextDefaults,
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '儲存批次預算失敗';
      console.warn('[BatchBudgetSetupModal/save] Error -', msg);
      setErrorMsg(msg);
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const scrollMaxHeight = Math.max(240, Math.min(460, windowHeight * 0.56));

  return (
    <SettingsModalFrame
      visible={visible}
      title="批次設定月度預算"
      subtitle={`每月預設模板 · ${baseCurrency}`}
      onClose={onClose}
      scrollable={false}
    >
      <ScrollView
        style={{ maxHeight: scrollMaxHeight }}
        contentContainerStyle={styles.scrollInner}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        {/* Optional Total Cap Input */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            總預算上限（選填，留空 = 類別加總）
          </Text>
          <View
            style={[
              styles.capInputRow,
              {
                backgroundColor: colors.inputBg,
                borderColor: errorMsg ? colors.expense : colors.border,
              },
            ]}
          >
            <Text style={[styles.currencyPrefix, { color: colors.textMuted }]}>
              {currencySymbol}
            </Text>
            <TextInput
              value={totalCapText}
              onChangeText={(txt) => {
                setErrorMsg(null);
                setTotalCapText(sanitizeNumericInput(txt, allowDecimals));
              }}
              placeholder={
                allocatedSum > 0
                  ? `留空自動加總 (${formatMoney(allocatedSum, baseCurrency)})`
                  : '留空自動加總'
              }
              placeholderTextColor={colors.textMuted}
              keyboardType={allowDecimals ? 'decimal-pad' : 'number-pad'}
              style={[styles.capInput, { color: colors.text }]}
            />
          </View>
          <Text style={[styles.helperHint, { color: colors.textMuted }]}>
            目前類別加總：{formatMoney(allocatedSum, baseCurrency)}
          </Text>
        </View>

        {/* Warning Threshold Quick-Select Chips */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            警戒線門檻
          </Text>
          <View style={styles.chipsRow}>
            {THRESHOLD_OPTIONS.map((pct) => {
              const selected = Math.round(threshold) === pct;
              return (
                <Pressable
                  key={pct}
                  onPress={() => setThreshold(pct)}
                  style={({ pressed }) => [
                    styles.thresholdChip,
                    {
                      backgroundColor: selected ? colors.primaryBg : colors.chipBg,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.thresholdChipText,
                      { color: selected ? colors.primary : colors.textSecondary },
                    ]}
                  >
                    {pct}%
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Eligible Categories Inputs */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            各類別每月預算 ({eligibleCategories.length})
          </Text>

          <View style={styles.catList}>
            {eligibleCategories.map((cat) => {
              const meta = getCategoryMeta(cat);
              const val = categoryInputs[cat] ?? '';
              return (
                <View
                  key={cat}
                  style={[
                    styles.catRow,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: val ? `${colors.primary}66` : colors.border,
                    },
                  ]}
                >
                  <View style={styles.catLeft}>
                    <View
                      style={[
                        styles.catIconBox,
                        {
                          backgroundColor: meta.bgColor,
                          borderColor: `${meta.color}45`,
                        },
                      ]}
                    >
                      <LedgerIcon name={meta.icon} size={14} color={meta.color} />
                    </View>
                    <Text
                      numberOfLines={1}
                      style={[styles.catName, { color: colors.text }]}
                    >
                      {cat}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.catInputWrap,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.catPrefix, { color: colors.textMuted }]}>
                      {currencySymbol}
                    </Text>
                    <TextInput
                      value={val}
                      onChangeText={(txt) => {
                        setErrorMsg(null);
                        setCategoryInputs((prev) => ({
                          ...prev,
                          [cat]: sanitizeNumericInput(txt, allowDecimals),
                        }));
                      }}
                      placeholder="未設定"
                      placeholderTextColor={colors.textMuted}
                      keyboardType={allowDecimals ? 'decimal-pad' : 'number-pad'}
                      style={[styles.catInput, { color: colors.text }]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {errorMsg ? (
        <Text style={[styles.errorText, { color: colors.expense }]}>{errorMsg}</Text>
      ) : null}

      <SpringPressable
        onPress={handleSave}
        disabled={isBusy}
        pressedScale={0.97}
        haptic="light"
        style={[styles.saveBtn, { backgroundColor: colors.primary }]}
      >
        {isBusy ? (
          <ActivityIndicator size="small" color={colors.onPrimary} />
        ) : (
          <Save size={15} color={colors.onPrimary} />
        )}
        <Text style={[styles.saveBtnText, { color: colors.onPrimary }]}>
          儲存預算設定
        </Text>
      </SpringPressable>
    </SettingsModalFrame>
  );
}

const styles = StyleSheet.create({
  scrollInner: {
    gap: 16,
    paddingBottom: 6,
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  capInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  currencyPrefix: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '700',
  },
  capInput: {
    flex: 1,
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  helperHint: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  thresholdChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  thresholdChipText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  catList: {
    gap: 8,
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 10,
  },
  catLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  catIconBox: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catName: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  catInputWrap: {
    width: 128,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 9,
    height: 36,
    gap: 4,
  },
  catPrefix: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
  },
  catInput: {
    flex: 1,
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    paddingVertical: 0,
  },
  errorText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    borderRadius: HUD_RADIUS,
  },
  saveBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  pressed: {
    opacity: 0.78,
  },
});
