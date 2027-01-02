import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { CheckCircle2, Trash2 } from 'lucide-react-native';
import { LedgerIcon } from '@/components/LedgerIcon';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useLedgerStore } from '@/store/useLedgerStore';
import {
  HUD_RETICLE_SIZE,
  getAccountMeta,
  getCategoryMeta,
} from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { CurrencyCode, ExchangeRates, Transaction } from '@/types/ledger';
import { isExcludedFlowTransaction } from '@/utils/analytics';
import { convertCurrency, formatMoney } from '@/utils/currency';
import { normalizeTags } from '@/utils/reimbursement';

export type GroupedCardPosition = 'single' | 'first' | 'middle' | 'last';

interface TransactionCardProps {
  transaction: Transaction;
  baseCurrency: CurrencyCode | string;
  exchangeRates?: ExchangeRates;
  showDate?: boolean;
  groupedPosition?: GroupedCardPosition;
}

function withAlphaBorder(color: string, alphaHex: string): string {
  return color.startsWith('#') && color.length === 7 ? `${color}${alphaHex}` : color;
}

function TransactionCardImpl({
  transaction,
  baseCurrency,
  exchangeRates,
  showDate = false,
  groupedPosition,
}: TransactionCardProps) {
  const router = useRouter();
  const {
    colors,
    isDark,
    preset,
    isFintech,
    isCyberpunk,
    isChiikawa,
    showHudReticle,
    borderWidth,
    radius,
  } = useAppTheme();
  const deleteTransaction = useLedgerStore((s) => s.deleteTransaction);
  const settleReimbursement = useLedgerStore((s) => s.settleReimbursement);
  const projects = useLedgerStore((s) => s.settings.projects);
  const accounts = useLedgerStore((s) => s.settings.accounts);
  const excludedFlowCategories = useLedgerStore((s) => s.settings.excludedFlowCategories);

  const [confirmVisible, setConfirmVisible] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const isDeletingRef = useRef(false);

  const [settleModalVisible, setSettleModalVisible] = useState(false);
  const [selectedSettleAccount, setSelectedSettleAccount] = useState(transaction.account || '');
  const [settleError, setSettleError] = useState<string | null>(null);
  const [isSettling, setIsSettling] = useState(false);
  const isSettlingRef = useRef(false);

  const catMeta = getCategoryMeta(transaction.category, preset);
  const accMeta = getAccountMeta(transaction.account);

  const txTags = normalizeTags(transaction.tags);
  const visibleTags = txTags.slice(0, 2);
  const extraTagCount = Math.max(0, txTags.length - visibleTags.length);
  const matchedProject = transaction.projectId
    ? projects?.find((p) => p.id === transaction.projectId)
    : undefined;
  const hasSplitGroup = Boolean(transaction.splitGroupId);
  const isReimbPending = transaction.reimbursementStatus === 'pending';
  const isReimbSettled = transaction.reimbursementStatus === 'settled';

  const txCurrency = (transaction.currency || 'TWD').toUpperCase();
  const targetCurrency = (baseCurrency || 'TWD').toUpperCase();
  const isSameCurrency = txCurrency === targetCurrency;

  const convertedAmount = convertCurrency(
    transaction.amount,
    txCurrency,
    targetCurrency,
    exchangeRates,
  );

  const isPositive = transaction.amount > 0;
  const isNeutralCategory = isExcludedFlowTransaction(transaction, excludedFlowCategories);

  const amountColor = isNeutralCategory
    ? colors.textSecondary
    : isPositive
      ? colors.income
      : colors.expense;

  const formattedOrig = `${isPositive ? '+' : ''}${formatMoney(
    transaction.amount,
    txCurrency,
    true,
  )}`;
  const formattedConverted = `≈ ${isPositive ? '+' : ''}${formatMoney(
    convertedAmount,
    targetCurrency,
    true,
  )}`;

  const resolveTransactionTargetId = (): number | string | undefined => {
    const hasValidId =
      transaction.id !== undefined &&
      transaction.id !== null &&
      String(transaction.id).trim() !== '';
    if (hasValidId) return transaction.id;
    return transaction.rowNumber;
  };

  const handlePressCard = () => {
    const targetId = String(resolveTransactionTargetId() ?? '');
    console.log(`[TransactionCard/openEdit] Tap - ID:${targetId}, Name:${transaction.name}`);
    router.push({
      pathname: '/quick-add',
      params: { editId: targetId },
    });
  };

  const handleRequestDelete = (e?: { stopPropagation?: () => void }) => {
    e?.stopPropagation?.();
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setDeleteError(null);
    setConfirmVisible(true);
  };

  const handleOpenSettleModal = (e?: { stopPropagation?: () => void }) => {
    e?.stopPropagation?.();
    if (isSettlingRef.current || isSettling) return;
    setSelectedSettleAccount(transaction.account || accounts[0] || '');
    setSettleError(null);
    setSettleModalVisible(true);
  };

  const handleConfirmSettle = async () => {
    if (isSettlingRef.current || isSettling) return;
    const targetId = resolveTransactionTargetId();
    if (targetId === undefined || targetId === null) {
      setSettleError('無法識別此交易編號，無法收回');
      return;
    }
    const chosenAccount = (selectedSettleAccount || transaction.account || '').trim();
    if (!chosenAccount) {
      setSettleError('請選擇收回入帳帳戶');
      return;
    }

    isSettlingRef.current = true;
    setIsSettling(true);
    setSettleError(null);
    console.log(
      `[TransactionCard/settle] Request - Target:${targetId}, OrigAcc:${transaction.account}, SettleAcc:${chosenAccount}`,
    );
    try {
      await settleReimbursement(targetId, chosenAccount);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      setSettleModalVisible(false);
      console.log(
        `[TransactionCard/settle] Done - Target:${targetId}, SettleAcc:${chosenAccount}`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '收回入帳失敗，請稍後再試';
      setSettleError(msg);
      console.warn('[TransactionCard/settle] Error -', msg);
    } finally {
      isSettlingRef.current = false;
      setIsSettling(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (isDeletingRef.current || isDeleting) return;
    const targetId = resolveTransactionTargetId();
    if (targetId === undefined || targetId === null) {
      setDeleteError('無法識別此交易編號，無法刪除');
      return;
    }

    isDeletingRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    console.log(`[TransactionCard/delete] Confirm - Target:${targetId}, Name:${transaction.name}`);
    try {
      await deleteTransaction(targetId);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      setConfirmVisible(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '刪除交易失敗，請稍後再試';
      console.warn('[TransactionCard/delete] Error -', msg);
      setDeleteError(msg);
    } finally {
      isDeletingRef.current = false;
      setIsDeleting(false);
    }
  };

  const cardBorderColor = isCyberpunk
    ? isDark
      ? 'rgba(139, 92, 246, 0.45)'
      : 'rgba(109, 40, 217, 0.35)'
    : colors.cardBorder;

  const isGrouped = Boolean(groupedPosition);
  const groupedStyle = isGrouped
    ? {
        borderTopLeftRadius:
          groupedPosition === 'single' || groupedPosition === 'first' ? radius.card : 0,
        borderTopRightRadius:
          groupedPosition === 'single' || groupedPosition === 'first' ? radius.card : 0,
        borderBottomLeftRadius:
          groupedPosition === 'single' || groupedPosition === 'last' ? radius.card : 0,
        borderBottomRightRadius:
          groupedPosition === 'single' || groupedPosition === 'last' ? radius.card : 0,
        borderTopWidth:
          groupedPosition === 'middle' || groupedPosition === 'last' ? 0 : borderWidth,
        borderBottomWidth:
          groupedPosition === 'first' || groupedPosition === 'middle'
            ? StyleSheet.hairlineWidth
            : borderWidth,
        borderBottomColor:
          groupedPosition === 'first' || groupedPosition === 'middle'
            ? colors.divider
            : cardBorderColor,
        shadowOpacity: 0,
        elevation: 0,
      }
    : undefined;

  const hudCorners: 'all' | 'top' | 'bottom' | null =
    !showHudReticle
      ? null
      : !groupedPosition || groupedPosition === 'single'
        ? 'all'
        : groupedPosition === 'first'
          ? 'top'
          : groupedPosition === 'last'
            ? 'bottom'
            : null;

  return (
    <>
      <SpringPressable
        onPress={handlePressCard}
        pressedScale={0.98}
        haptic="selection"
        style={[
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: cardBorderColor,
            borderRadius: radius.card,
            borderWidth,
            shadowColor: isCyberpunk ? colors.accent : colors.shadow,
            shadowOpacity: isFintech
              ? isDark
                ? 0.2
                : 0.04
              : isChiikawa
                ? isDark
                  ? 0.3
                  : 0.1
                : isDark
                  ? 0.25
                  : 0.08,
            shadowRadius: isFintech ? 6 : isChiikawa ? 14 : 12,
            shadowOffset: { width: 0, height: isFintech ? 2 : isChiikawa ? 5 : 4 },
            elevation: isFintech ? (isDark ? 2 : 1) : isChiikawa ? (isDark ? 4 : 3) : isDark ? 4 : 2,
          },
          groupedStyle,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${transaction.name} ${formattedOrig}`}
      >
        {/* Subtle tint overlay + Left accent bar (Cyberpunk only) */}
        {isCyberpunk ? (
          <>
            <View
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor: isDark
                    ? 'rgba(139, 92, 246, 0.05)'
                    : 'rgba(109, 40, 217, 0.03)',
                },
              ]}
              pointerEvents="none"
            />
            <View
              pointerEvents="none"
              style={[
                styles.leftAccentBar,
                {
                  backgroundColor: colors.accent,
                  opacity: isDark ? 0.72 : 0.55,
                },
              ]}
            />
          </>
        ) : null}

        {hudCorners ? (
          <HudReticle variant="accent" size={HUD_RETICLE_SIZE} corners={hudCorners} />
        ) : null}

        {/* Left: Category badge */}
        <View
          style={[
            styles.iconBadge,
            {
              backgroundColor: catMeta.bgColor,
              borderColor: isFintech
                ? 'transparent'
                : withAlphaBorder(catMeta.color, isChiikawa ? '40' : '55'),
              borderRadius: radius.sm,
            },
          ]}
        >
          <LedgerIcon name={catMeta.icon} size={18} color={catMeta.color} strokeWidth={2.1} />
        </View>

        {/* Middle: Multi-line layout (Title / Account / Time & Category / Note) */}
        <View style={styles.contentCol}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {transaction.name || transaction.category}
          </Text>

          <View style={styles.badgeWrapRow}>
            <View
              style={[
                styles.accountPill,
                {
                  backgroundColor: accMeta.bgColor,
                  borderColor: isFintech
                    ? withAlphaBorder(accMeta.color, '33')
                    : withAlphaBorder(accMeta.color, '4D'),
                  borderRadius: isChiikawa ? 999 : radius.sm,
                },
              ]}
            >
              <View
                style={[
                  styles.accountDot,
                  {
                    backgroundColor: accMeta.color,
                    borderRadius: isCyberpunk ? 1 : 3,
                  },
                ]}
              />
              <Text
                style={[
                  styles.accountText,
                  !isCyberpunk && styles.sansFont,
                  { color: accMeta.color },
                ]}
                numberOfLines={1}
              >
                {transaction.account}
              </Text>
            </View>

            {matchedProject ? (
              <View
                style={[
                  styles.metaBadge,
                  {
                    backgroundColor: withAlphaBorder(matchedProject.color || colors.primary, '1F'),
                    borderColor: withAlphaBorder(matchedProject.color || colors.primary, '55'),
                    borderRadius: isChiikawa ? 999 : radius.sm,
                  },
                ]}
              >
                <View
                  style={[
                    styles.accountDot,
                    {
                      backgroundColor: matchedProject.color || colors.primary,
                      borderRadius: 999,
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.metaBadgeText,
                    !isCyberpunk && styles.sansFont,
                    { color: matchedProject.color || colors.primary },
                  ]}
                  numberOfLines={1}
                >
                  {matchedProject.name}
                </Text>
              </View>
            ) : null}

            {hasSplitGroup ? (
              <View
                style={[
                  styles.metaBadge,
                  {
                    backgroundColor: colors.chipBg,
                    borderColor: colors.border,
                    borderRadius: isChiikawa ? 999 : radius.sm,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.metaBadgeText,
                    !isCyberpunk && styles.sansFont,
                    { color: colors.textSecondary },
                  ]}
                >
                  拆帳
                </Text>
              </View>
            ) : null}

            {isReimbPending ? (
              <View
                style={[
                  styles.metaBadge,
                  {
                    backgroundColor: colors.warningBg,
                    borderColor: withAlphaBorder(colors.warning, '66'),
                    borderRadius: isChiikawa ? 999 : radius.sm,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.metaBadgeText,
                    !isCyberpunk && styles.sansFont,
                    { color: colors.warning },
                  ]}
                >
                  待收回
                </Text>
              </View>
            ) : null}

            {isReimbSettled ? (
              <View
                style={[
                  styles.metaBadge,
                  {
                    backgroundColor: colors.incomeBg,
                    borderColor: withAlphaBorder(colors.income, '55'),
                    borderRadius: isChiikawa ? 999 : radius.sm,
                  },
                ]}
              >
                <CheckCircle2 size={9} color={colors.income} strokeWidth={2.5} />
                <Text
                  style={[
                    styles.metaBadgeText,
                    !isCyberpunk && styles.sansFont,
                    { color: colors.income },
                  ]}
                >
                  已沖銷
                </Text>
              </View>
            ) : null}
          </View>

          {visibleTags.length > 0 ? (
            <View style={styles.tagPillsRow}>
              {visibleTags.map((tag) => (
                <View
                  key={tag}
                  style={[
                    styles.tagPill,
                    {
                      backgroundColor: colors.primaryBg,
                      borderColor: isFintech ? 'transparent' : colors.primaryGlow,
                      borderRadius: isChiikawa ? 999 : 4,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tagPillText,
                      !isCyberpunk && styles.sansFont,
                      { color: colors.primary },
                    ]}
                    numberOfLines={1}
                  >
                    #{tag}
                  </Text>
                </View>
              ))}
              {extraTagCount > 0 ? (
                <View
                  style={[
                    styles.tagPill,
                    {
                      backgroundColor: colors.chipBg,
                      borderColor: colors.border,
                      borderRadius: isChiikawa ? 999 : 4,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tagPillText,
                      !isCyberpunk && styles.sansFont,
                      { color: colors.textMuted },
                    ]}
                  >
                    +{extraTagCount}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          <Text
            style={[
              styles.metaText,
              !isCyberpunk && styles.sansFont,
              { color: colors.textMuted },
            ]}
            numberOfLines={1}
          >
            {showDate ? `${transaction.date} ` : ''}
            {transaction.time || ''}
            {transaction.category ? ` · ${transaction.category}` : ''}
          </Text>

          {Boolean(transaction.note) && (
            <Text style={[styles.noteText, { color: colors.textSecondary }]} numberOfLines={1}>
              {transaction.note}
            </Text>
          )}

          {isReimbPending ? (
            <Pressable
              onPress={handleOpenSettleModal}
              disabled={isSettling}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`收回入帳 ${transaction.name}`}
              style={({ pressed }) => [
                styles.settleBtn,
                {
                  backgroundColor: colors.warningBg,
                  borderColor: colors.warning,
                  borderRadius: isChiikawa ? 999 : radius.sm,
                },
                (pressed || isSettling) && { opacity: 0.7 },
              ]}
            >
              {isSettling ? (
                <ActivityIndicator size="small" color={colors.warning} />
              ) : (
                <Text
                  style={[
                    styles.settleBtnText,
                    !isCyberpunk && styles.sansFont,
                    { color: colors.warning },
                  ]}
                >
                  收回入帳
                </Text>
              )}
            </Pressable>
          ) : null}
        </View>

        {/* Right: Amounts + Delete Action */}
        <View style={styles.rightCol}>
          <View style={styles.amountBlock}>
            <Text
              style={[
                styles.primaryAmount,
                !isCyberpunk && styles.sansFont,
                { color: amountColor },
              ]}
              numberOfLines={1}
            >
              {formattedOrig}
            </Text>
            {!isSameCurrency && (
              <Text
                style={[
                  styles.convertedAmount,
                  !isCyberpunk && styles.sansFont,
                  { color: colors.textMuted },
                ]}
                numberOfLines={1}
              >
                {formattedConverted}
              </Text>
            )}
          </View>

          <Pressable
            onPress={handleRequestDelete}
            hitSlop={10}
            style={({ pressed }) => [
              styles.deleteBtn,
              {
                backgroundColor: colors.expenseBg,
                borderColor: isFintech
                  ? 'transparent'
                  : withAlphaBorder(colors.expense, isChiikawa ? '40' : '4D'),
                borderRadius: radius.sm,
              },
              pressed && { opacity: 0.7 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`刪除 ${transaction.name}`}
          >
            <Trash2 size={14} color={colors.expense} strokeWidth={2} />
          </Pressable>
        </View>
      </SpringPressable>

      {/* Delete Confirmation Modal (lazy-mounted only when confirmVisible is true) */}
      {confirmVisible ? (
        <Modal
          visible={confirmVisible}
          transparent
          animationType="fade"
          onRequestClose={() => !isDeleting && setConfirmVisible(false)}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => !isDeleting && setConfirmVisible(false)}
          >
            <Pressable
              style={[
                styles.modalCard,
                {
                  backgroundColor: isCyberpunk ? colors.surface : colors.modalBg,
                  borderColor: withAlphaBorder(
                    colors.danger,
                    isCyberpunk ? '80' : isChiikawa ? '55' : '40',
                  ),
                  borderRadius: radius.card,
                  borderWidth,
                },
              ]}
              onPress={(e) => e.stopPropagation()}
            >
              {showHudReticle ? <HudReticle color={colors.danger} size={HUD_RETICLE_SIZE} /> : null}
              <Text
                style={[
                  styles.modalTitle,
                  !isCyberpunk && styles.sansFont,
                  { color: colors.text },
                ]}
              >
                刪除交易紀錄？
              </Text>
              <Text style={[styles.modalMessage, { color: colors.textSecondary }]}>
                確定要刪除「{transaction.name || transaction.category}」({formattedOrig}) 嗎？此動作無法復原。
              </Text>

              {deleteError ? (
                <View
                  style={[
                    styles.deleteErrorBox,
                    {
                      backgroundColor: colors.expenseBg,
                      borderColor: colors.expense,
                      borderRadius: radius.sm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.deleteErrorText,
                      !isCyberpunk && styles.sansFont,
                      { color: colors.expense },
                    ]}
                  >
                    {deleteError}
                  </Text>
                </View>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setConfirmVisible(false)}
                  disabled={isDeleting}
                  accessibilityRole="button"
                  accessibilityLabel="取消刪除"
                  style={[
                    styles.modalBtn,
                    {
                      backgroundColor: colors.chipBg,
                      borderColor: colors.border,
                      borderRadius: radius.sm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modalBtnText,
                      !isCyberpunk && styles.sansFont,
                      { color: colors.textSecondary },
                    ]}
                  >
                    取消
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleConfirmDelete}
                  disabled={isDeleting}
                  accessibilityRole="button"
                  accessibilityLabel="確認刪除"
                  style={[
                    styles.modalBtn,
                    {
                      backgroundColor: colors.danger,
                      borderColor: colors.danger,
                      borderRadius: radius.sm,
                    },
                  ]}
                >
                  {isDeleting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text
                      style={[
                        styles.modalBtnText,
                        !isCyberpunk && styles.sansFont,
                        { color: '#FFFFFF' },
                      ]}
                    >
                      確認刪除
                    </Text>
                  )}
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}

      {settleModalVisible ? (
        <Modal
          visible={settleModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!isSettling) setSettleModalVisible(false);
          }}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              if (!isSettling) setSettleModalVisible(false);
            }}
          >
            <Pressable
              style={[
                styles.modalCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.warning,
                  borderRadius: radius.md,
                  borderWidth,
                },
              ]}
              onPress={() => {}}
            >
              {showHudReticle ? <HudReticle color={colors.warning} size={HUD_RETICLE_SIZE} /> : null}
              <Text
                style={[
                  styles.modalTitle,
                  !isCyberpunk && styles.sansFont,
                  { color: colors.text },
                ]}
              >
                選擇收回／報銷入帳帳戶
              </Text>
              <Text style={[styles.modalMessage, { color: colors.textSecondary }]}>
                {`原代墊：${transaction.name || transaction.category}（${transaction.account} ${formatMoney(Math.abs(transaction.amount), txCurrency)}）`}
              </Text>

              <View style={styles.settleAccountGrid}>
                {accounts.map((acc) => {
                  const selected = selectedSettleAccount === acc;
                  return (
                    <Pressable
                      key={`settle-${acc}`}
                      disabled={isSettling}
                      onPress={() => setSelectedSettleAccount(acc)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      style={[
                        styles.settleAccountChip,
                        {
                          backgroundColor: selected ? colors.primaryBg : colors.chipBg,
                          borderColor: selected ? colors.primary : colors.border,
                          borderRadius: radius.sm,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.settleAccountChipText,
                          !isCyberpunk && styles.sansFont,
                          { color: selected ? colors.primary : colors.textSecondary },
                        ]}
                      >
                        {acc}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {selectedSettleAccount && selectedSettleAccount !== transaction.account ? (
                <Text style={[styles.crossAccountHint, { color: colors.primary }]}>
                  {`跨帳戶收回：${transaction.account} → ${selectedSettleAccount}`}
                </Text>
              ) : null}

              {settleError ? (
                <View
                  style={[
                    styles.deleteErrorBox,
                    {
                      backgroundColor: colors.expenseBg,
                      borderColor: colors.expense,
                      borderRadius: radius.sm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.deleteErrorText,
                      !isCyberpunk && styles.sansFont,
                      { color: colors.expense },
                    ]}
                  >
                    {settleError}
                  </Text>
                </View>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setSettleModalVisible(false)}
                  disabled={isSettling}
                  accessibilityRole="button"
                  accessibilityLabel="取消收回"
                  style={[
                    styles.modalBtn,
                    {
                      backgroundColor: colors.chipBg,
                      borderColor: colors.border,
                      borderRadius: radius.sm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modalBtnText,
                      !isCyberpunk && styles.sansFont,
                      { color: colors.textSecondary },
                    ]}
                  >
                    取消
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleConfirmSettle}
                  disabled={isSettling}
                  accessibilityRole="button"
                  accessibilityLabel="確認收回入帳"
                  style={[
                    styles.modalBtn,
                    {
                      backgroundColor: colors.primary,
                      borderColor: colors.primary,
                      borderRadius: radius.sm,
                    },
                  ]}
                >
                  {isSettling ? (
                    <ActivityIndicator size="small" color={colors.onPrimary} />
                  ) : (
                    <Text
                      style={[
                        styles.modalBtnText,
                        !isCyberpunk && styles.sansFont,
                        { color: colors.onPrimary },
                      ]}
                    >
                      確認收回入帳
                    </Text>
                  )}
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

function areTransactionCardPropsEqual(
  prev: TransactionCardProps,
  next: TransactionCardProps,
): boolean {
  if (prev.baseCurrency !== next.baseCurrency) return false;
  if (prev.showDate !== next.showDate) return false;
  if (prev.groupedPosition !== next.groupedPosition) return false;
  if (prev.exchangeRates !== next.exchangeRates) {
    if (
      !prev.exchangeRates ||
      !next.exchangeRates ||
      prev.exchangeRates.base !== next.exchangeRates.base ||
      prev.exchangeRates.updated !== next.exchangeRates.updated ||
      prev.exchangeRates.rates !== next.exchangeRates.rates
    ) {
      return false;
    }
  }
  const a = prev.transaction;
  const b = next.transaction;
  if (a === b) return true;
  return (
    a.id === b.id &&
    a.rowNumber === b.rowNumber &&
    a.date === b.date &&
    a.time === b.time &&
    a.account === b.account &&
    a.name === b.name &&
    a.category === b.category &&
    a.currency === b.currency &&
    a.amount === b.amount &&
    a.note === b.note &&
    a.projectId === b.projectId &&
    a.splitGroupId === b.splitGroupId &&
    a.reimbursementStatus === b.reimbursementStatus &&
    (a.tags === b.tags ||
      (a.tags?.join('\u0000') ?? '') === (b.tags?.join('\u0000') ?? '')) &&
    a.updatedAt === b.updatedAt
  );
}

export const TransactionCard = React.memo(
  TransactionCardImpl,
  areTransactionCardPropsEqual,
);
TransactionCard.displayName = 'TransactionCard';

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    paddingHorizontal: 13,
    paddingVertical: 12,
    gap: 12,
  },
  leftAccentBar: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    left: 0,
    width: 2,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  accountPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    maxWidth: '100%',
  },
  accountDot: {
    width: 5,
    height: 5,
    borderRadius: 1,
  },
  accountText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    flexShrink: 1,
  },
  badgeWrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    maxWidth: '100%',
  },
  metaBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    flexShrink: 1,
  },
  tagPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  tagPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderWidth: 1,
    maxWidth: 120,
  },
  tagPillText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
  },
  settleBtn: {
    alignSelf: 'flex-start',
    minHeight: 28,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  settleBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
  },
  metaText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  noteText: {
    fontSize: 11,
    marginTop: 1,
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  amountBlock: {
    alignItems: 'flex-end',
  },
  primaryAmount: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  convertedAmount: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  deleteBtn: {
    width: 30,
    height: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.68)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    position: 'relative',
    width: '100%',
    maxWidth: 360,
    padding: 20,
  },
  modalTitle: {
    fontFamily: MONO_FONT,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  modalMessage: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 10,
  },
  deleteErrorBox: {
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
  },
  deleteErrorText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 18,
  },
  modalBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    minWidth: 88,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '700',
  },
  sansFont: {
    fontFamily: undefined,
  },
  settleAccountGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  settleAccountChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
  },
  settleAccountChipText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  crossAccountHint: {
    marginTop: 10,
    fontSize: 12,
    fontWeight: '700',
  },
});
