import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, Plus, Trash2, Users, X } from 'lucide-react-native';
import { HudReticle, MONO_FONT } from '../ui/HudReticle';
import { SpringPressable } from '../ui/SpringPressable';
import { getCategoryMeta, HUD_RETICLE_SIZE } from '../../theme/colors';
import { useAppTheme } from '../../theme/ThemeContext';
import { CurrencyCode, TransactionInput } from '../../types/ledger';
import { formatMoney, getCurrencySymbol } from '../../utils/currency';
import {
  buildSplitTransactionInputs,
  SplitLineItem,
  validateSplitItems,
} from '../../utils/reimbursement';

interface DraftSplitLine {
  key: string;
  category: string;
  amountText: string;
  note: string;
  isReimbursement: boolean;
}

export interface SplitTransactionSheetProps {
  visible: boolean;
  onClose: () => void;
  totalAmount: number;
  currency: CurrencyCode;
  isIncome?: boolean;
  categories: string[];
  defaultCategory: string;
  base: Omit<TransactionInput, 'category' | 'amount' | 'splitGroupId' | 'reimbursementStatus'>;
  onConfirm: (inputs: TransactionInput[]) => Promise<void> | void;
}

let lineSeq = 0;
function nextLineKey(): string {
  lineSeq += 1;
  return `split-line-${lineSeq}`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatInputAmount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  const rounded = round2(value);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function buildInitialLines(totalAmount: number, defaultCategory: string): DraftSplitLine[] {
  const safeTotal = Math.max(0, round2(totalAmount));
  const half = round2(safeTotal / 2);
  const rest = round2(safeTotal - half);
  return [
    {
      key: nextLineKey(),
      category: defaultCategory || '食',
      amountText: formatInputAmount(half),
      note: '',
      isReimbursement: defaultCategory === '代墊款',
    },
    {
      key: nextLineKey(),
      category: defaultCategory || '食',
      amountText: formatInputAmount(rest),
      note: '',
      isReimbursement: defaultCategory === '代墊款',
    },
  ];
}

export function SplitTransactionSheet({
  visible,
  onClose,
  totalAmount,
  currency,
  isIncome = false,
  categories,
  defaultCategory,
  base,
  onConfirm,
}: SplitTransactionSheetProps) {
  const { colors, preset, isCyberpunk, isChiikawa, showHudReticle, borderWidth, radius } =
    useAppTheme();

  const [lines, setLines] = useState<DraftSplitLine[]>(() =>
    buildInitialLines(totalAmount, defaultCategory),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectableCategories = useMemo(() => {
    const filtered = categories.filter((c) => c !== '內部轉帳' && c !== '初始資產');
    if (filtered.length > 0) return filtered;
    return [defaultCategory || '食'];
  }, [categories, defaultCategory]);

  useEffect(() => {
    if (!visible) return;
    const fallbackCat = selectableCategories.includes(defaultCategory)
      ? defaultCategory
      : selectableCategories[0] || '食';
    setLines(buildInitialLines(totalAmount, fallbackCat));
    setErrorMsg(null);
    setIsSaving(false);
    console.log(
      `[SplitTransactionSheet/open] Initialized - total=${totalAmount} ${currency}, isIncome=${isIncome}, defaultCat=${fallbackCat}`,
    );
  }, [visible, totalAmount, currency, isIncome, defaultCategory, selectableCategories]);

  const parsedItems: SplitLineItem[] = useMemo(
    () =>
      lines.map((line) => {
        const cleaned = line.amountText.replace(/,/g, '').trim();
        const num = cleaned === '' ? NaN : Number(cleaned);
        return {
          category: line.category,
          amount: Number.isFinite(num) ? num : NaN,
          note: line.note.trim() || undefined,
          isReimbursement: line.isReimbursement || line.category === '代墊款',
        };
      }),
    [lines],
  );

  const validation = useMemo(
    () => validateSplitItems(totalAmount, parsedItems),
    [totalAmount, parsedItems],
  );

  const handleUpdateLine = (key: string, patch: Partial<DraftSplitLine>) => {
    setLines((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
    setErrorMsg(null);
  };

  const handleAddLine = () => {
    const remainder = validation.diff > 0 ? validation.diff : 0;
    const fallbackCat = selectableCategories[0] || '食';
    setLines((prev) => [
      ...prev,
      {
        key: nextLineKey(),
        category: fallbackCat,
        amountText: formatInputAmount(remainder),
        note: '',
        isReimbursement: fallbackCat === '代墊款',
      },
    ]);
    setErrorMsg(null);
    console.log(`[SplitTransactionSheet/addLine] Added - count=${lines.length + 1}`);
  };

  const handleRemoveLine = (key: string) => {
    if (lines.length <= 2) return;
    setLines((prev) => prev.filter((item) => item.key !== key));
    setErrorMsg(null);
    console.log(`[SplitTransactionSheet/removeLine] Removed - key=${key}`);
  };

  const handleSplitEvenly = () => {
    if (lines.length < 2 || totalAmount <= 0) return;
    const count = lines.length;
    const basePart = Math.floor((totalAmount / count) * 100) / 100;
    let remaining = round2(totalAmount);
    setLines((prev) =>
      prev.map((item, idx) => {
        const amt = idx === prev.length - 1 ? remaining : basePart;
        remaining = round2(remaining - amt);
        return { ...item, amountText: formatInputAmount(amt) };
      }),
    );
    setErrorMsg(null);
    console.log(`[SplitTransactionSheet/splitEvenly] Applied - count=${count}, total=${totalAmount}`);
  };

  const handleConfirm = async () => {
    if (!validation.valid || isSaving) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const inputs = buildSplitTransactionInputs({
        base,
        totalAmount,
        isIncome,
        items: parsedItems,
      });
      console.log(
        `[SplitTransactionSheet/confirm] Submitting - lines=${inputs.length}, total=${totalAmount} ${currency}`,
      );
      await onConfirm(inputs);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '拆帳儲存失敗，請稍後再試';
      console.warn('[SplitTransactionSheet/confirm] Error -', msg);
      setErrorMsg(msg);
      setIsSaving(false);
    }
  };

  if (!visible) return null;

  const isBalanced = validation.valid;
  const diffAbs = Math.abs(validation.diff);
  const diffLabel = isBalanced
    ? '✓ 金額已平衡'
    : validation.diff > 0
      ? `尚差 ${formatMoney(diffAbs, currency)}`
      : `超出 ${formatMoney(diffAbs, currency)}`;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => !isSaving && onClose()}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdropWrap}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => !isSaving && onClose()}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.sheet,
              {
                backgroundColor: colors.modalBg,
                borderColor: isCyberpunk ? colors.primaryGlow : colors.cardBorder,
                borderTopLeftRadius: radius.card,
                borderTopRightRadius: radius.card,
                borderWidth,
                borderBottomWidth: 0,
              },
            ]}
          >
            {showHudReticle ? <HudReticle variant="primary" size={HUD_RETICLE_SIZE} /> : null}

            {/* Header */}
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.headerIcon,
                    {
                      backgroundColor: colors.primaryBg,
                      borderColor: colors.primaryGlow,
                      borderRadius: radius.sm,
                    },
                  ]}
                >
                  <Users size={16} color={colors.primary} />
                </View>
                <View>
                  <Text
                    style={[
                      styles.title,
                      !isCyberpunk && styles.sansFont,
                      { color: colors.text },
                    ]}
                  >
                    拆帳明細
                  </Text>
                  <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                    總金額 {formatMoney(totalAmount, currency)} · {lines.length} 筆
                  </Text>
                </View>
              </View>

              <View style={styles.headerActions}>
                <SpringPressable
                  pressedScale={0.95}
                  haptic="selection"
                  onPress={handleSplitEvenly}
                  accessibilityRole="button"
                  accessibilityLabel="平均分配金額"
                  style={[
                    styles.evenBtn,
                    {
                      backgroundColor: colors.chipBg,
                      borderColor: colors.border,
                      borderRadius: isChiikawa ? 999 : radius.sm,
                      borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.evenBtnText,
                      !isCyberpunk && styles.sansFont,
                      { color: colors.textSecondary },
                    ]}
                  >
                    均分
                  </Text>
                </SpringPressable>

                <Pressable
                  onPress={() => !isSaving && onClose()}
                  accessibilityRole="button"
                  accessibilityLabel="關閉拆帳視窗"
                  style={[
                    styles.closeBtn,
                    {
                      backgroundColor: colors.chipBg,
                      borderColor: colors.cardBorder,
                      borderRadius: isCyberpunk ? radius.sm : 999,
                      borderWidth,
                    },
                  ]}
                >
                  <X size={16} color={colors.textSecondary} />
                </Pressable>
              </View>
            </View>

            {/* Live Sum / Diff Status Bar */}
            <View
              style={[
                styles.statusBar,
                {
                  backgroundColor: isBalanced ? colors.incomeBg : colors.warningBg,
                  borderColor: isBalanced ? colors.income : colors.warning,
                  borderRadius: radius.md,
                  borderWidth,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  !isCyberpunk && styles.sansFont,
                  { color: colors.textSecondary },
                ]}
              >
                明細合計{' '}
                <Text style={[styles.statusAmount, { color: colors.text }]}>
                  {formatMoney(validation.sum, currency)}
                </Text>
              </Text>
              <Text
                style={[
                  styles.statusDiff,
                  !isCyberpunk && styles.sansFont,
                  { color: isBalanced ? colors.income : colors.warning },
                ]}
              >
                {diffLabel}
              </Text>
            </View>

            {errorMsg ? (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: colors.expenseBg,
                    borderColor: colors.expense,
                    borderRadius: radius.sm,
                    borderWidth,
                  },
                ]}
              >
                <Text style={[styles.errorText, { color: colors.expense }]}>{errorMsg}</Text>
              </View>
            ) : null}

            {/* Lines Scroll */}
            <ScrollView
              style={styles.linesScroll}
              contentContainerStyle={styles.linesContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {lines.map((line, index) => {
                const isReimb = line.isReimbursement || line.category === '代墊款';
                return (
                  <View
                    key={line.key}
                    style={[
                      styles.lineCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: isReimb ? colors.warning : colors.cardBorder,
                        borderRadius: radius.md,
                        borderWidth,
                      },
                    ]}
                  >
                    <View style={styles.lineHeader}>
                      <Text
                        style={[
                          styles.lineIndex,
                          !isCyberpunk && styles.sansFont,
                          { color: colors.textMuted },
                        ]}
                      >
                        明細 #{index + 1}
                      </Text>

                      <View style={styles.lineHeaderRight}>
                        <SpringPressable
                          pressedScale={0.95}
                          haptic="selection"
                          onPress={() =>
                            handleUpdateLine(line.key, { isReimbursement: !isReimb })
                          }
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: isReimb }}
                          accessibilityLabel={`明細 ${index + 1} 標記為代墊款`}
                          style={[
                            styles.reimbToggle,
                            {
                              backgroundColor: isReimb ? colors.warningBg : colors.chipBg,
                              borderColor: isReimb ? colors.warning : colors.border,
                              borderRadius: isChiikawa ? 999 : radius.sm,
                              borderWidth,
                            },
                          ]}
                        >
                          {isReimb ? <Check size={12} color={colors.warning} strokeWidth={2.8} /> : null}
                          <Text
                            style={[
                              styles.reimbToggleText,
                              !isCyberpunk && styles.sansFont,
                              { color: isReimb ? colors.warning : colors.textSecondary },
                            ]}
                          >
                            代墊款
                          </Text>
                        </SpringPressable>

                        {lines.length > 2 ? (
                          <Pressable
                            onPress={() => handleRemoveLine(line.key)}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel={`刪除明細 ${index + 1}`}
                            style={[
                              styles.removeBtn,
                              {
                                backgroundColor: colors.expenseBg,
                                borderColor: colors.expense,
                                borderRadius: radius.sm,
                              },
                            ]}
                          >
                            <Trash2 size={14} color={colors.expense} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>

                    {/* Category Selector */}
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.catRow}
                    >
                      {selectableCategories.map((cat) => {
                        const selected = line.category === cat;
                        const meta = getCategoryMeta(cat, preset);
                        return (
                          <Pressable
                            key={cat}
                            onPress={() =>
                              handleUpdateLine(line.key, {
                                category: cat,
                                isReimbursement:
                                  cat === '代墊款' ? true : line.isReimbursement,
                              })
                            }
                            style={[
                              styles.catChip,
                              {
                                backgroundColor: selected ? meta.bgColor : colors.inputBg,
                                borderColor: selected ? meta.color : colors.border,
                                borderRadius: isChiikawa ? 999 : radius.sm,
                              },
                            ]}
                          >
                            <View style={[styles.catDot, { backgroundColor: meta.color }]} />
                            <Text
                              style={[
                                styles.catChipText,
                                { color: selected ? meta.color : colors.textSecondary },
                              ]}
                            >
                              {cat}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>

                    {/* Amount + Note Inputs */}
                    <View style={styles.inputRow}>
                      <View style={styles.amountInputWrap}>
                        <Text style={[styles.currencyPrefix, { color: colors.textMuted }]}>
                          {getCurrencySymbol(currency)}
                        </Text>
                        <TextInput
                          value={line.amountText}
                          onChangeText={(txt) =>
                            handleUpdateLine(line.key, {
                              amountText: txt.replace(/[^\d.]/g, ''),
                            })
                          }
                          keyboardType="decimal-pad"
                          placeholder="0"
                          placeholderTextColor={colors.textMuted}
                          accessibilityLabel={`明細 ${index + 1} 金額`}
                          style={[
                            styles.amountInput,
                            {
                              color: colors.text,
                            },
                          ]}
                        />
                      </View>

                      <TextInput
                        value={line.note}
                        onChangeText={(txt) => handleUpdateLine(line.key, { note: txt })}
                        placeholder="選填備註（例如：幫小明代墊）"
                        placeholderTextColor={colors.textMuted}
                        accessibilityLabel={`明細 ${index + 1} 備註`}
                        style={[
                          styles.noteInput,
                          {
                            backgroundColor: colors.inputBg,
                            borderColor: colors.border,
                            borderRadius: radius.sm,
                            color: colors.text,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}

              <SpringPressable
                pressedScale={0.97}
                haptic="selection"
                onPress={handleAddLine}
                accessibilityRole="button"
                accessibilityLabel="新增拆帳明細"
                style={[
                  styles.addLineBtn,
                  {
                    backgroundColor: colors.chipBg,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    borderWidth,
                  },
                ]}
              >
                <Plus size={16} color={colors.primary} />
                <Text
                  style={[
                    styles.addLineText,
                    !isCyberpunk && styles.sansFont,
                    { color: colors.primary },
                  ]}
                >
                  新增明細
                </Text>
              </SpringPressable>
            </ScrollView>

            {/* Footer Confirm Button */}
            <View style={[styles.footer, { borderTopColor: colors.divider }]}>
              <SpringPressable
                disabled={!isBalanced || isSaving}
                pressedScale={0.97}
                haptic="light"
                onPress={handleConfirm}
                accessibilityRole="button"
                accessibilityLabel="確認拆帳並儲存"
                style={[
                  styles.confirmBtn,
                  {
                    backgroundColor: isBalanced ? colors.primary : colors.chipBg,
                    borderColor: isBalanced ? colors.primary : colors.border,
                    borderRadius: radius.md,
                    borderWidth,
                    opacity: !isBalanced || isSaving ? 0.55 : 1,
                  },
                ]}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <Text
                    style={[
                      styles.confirmBtnText,
                      !isCyberpunk && styles.sansFont,
                      { color: isBalanced ? colors.onPrimary : colors.textMuted },
                    ]}
                  >
                    {isBalanced
                      ? `確認拆帳（共 ${lines.length} 筆）`
                      : validation.error && !validation.diff
                        ? validation.error
                        : diffLabel}
                  </Text>
                )}
              </SpringPressable>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdropWrap: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    position: 'relative',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    maxHeight: '86%',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: MONO_FONT,
    fontSize: 16,
    fontWeight: '800',
  },
  subtitle: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  evenBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  evenBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  statusText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  statusAmount: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  statusDiff: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  errorBox: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
  },
  linesScroll: {
    maxHeight: 380,
  },
  linesContent: {
    gap: 10,
    paddingBottom: 8,
  },
  lineCard: {
    padding: 12,
    gap: 8,
  },
  lineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  lineIndex: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  lineHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reimbToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 10,
  },
  reimbToggleText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
  },
  removeBtn: {
    width: 34,
    height: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catRow: {
    gap: 6,
    paddingVertical: 2,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
  catDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  catChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  amountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    width: 116,
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
  },
  currencyPrefix: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '700',
  },
  amountInput: {
    flex: 1,
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  noteInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  addLineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderStyle: 'dashed',
  },
  addLineText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '700',
  },
  footer: {
    paddingTop: 10,
    borderTopWidth: 1,
  },
  confirmBtn: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  sansFont: {
    fontFamily: undefined,
  },
});
