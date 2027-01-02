import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ChevronDown, ChevronUp, Layers } from 'lucide-react-native';
import { GroupedCardPosition, TransactionCard } from '@/components/TransactionCard';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { useLedgerStore } from '@/store/useLedgerStore';
import { getAccountMeta } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { CurrencyCode, ExchangeRates } from '@/types/ledger';
import { isExcludedFlowTransaction } from '@/utils/analytics';
import { formatMoney } from '@/utils/currency';
import { SplitGroupDisplayItem } from '@/utils/splitGroupDisplay';

interface SplitGroupCardProps {
  group: SplitGroupDisplayItem;
  baseCurrency: CurrencyCode;
  exchangeRates: ExchangeRates;
  groupedPosition?: GroupedCardPosition;
}

export function SplitGroupCard({
  group,
  baseCurrency,
  exchangeRates,
  groupedPosition,
}: SplitGroupCardProps) {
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
  const excludedFlowCategories = useLedgerStore((s) => s.settings.excludedFlowCategories);
  const [expanded, setExpanded] = useState(false);

  const accMeta = getAccountMeta(group.account);
  const allNeutral = group.items.every((it) =>
    isExcludedFlowTransaction(it, excludedFlowCategories),
  );
  const isPositive = group.totalAmount > 0;
  const amountColor = allNeutral
    ? colors.textSecondary
    : isPositive
      ? colors.income
      : colors.expense;

  const targetCurrency = (baseCurrency || 'TWD').toUpperCase();
  const showConverted = group.currency.toUpperCase() !== targetCurrency;
  const formattedTotal = `${isPositive ? '+' : ''}${formatMoney(group.totalAmount, group.currency)}`;
  const formattedConverted = `≈ ${group.convertedTotalAmount > 0 ? '+' : ''}${formatMoney(
    group.convertedTotalAmount,
    targetCurrency,
  )}`;

  const handleToggle = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setExpanded((prev) => {
      const next = !prev;
      console.log(
        `[SplitGroupCard/toggle] Toggle - Group:${group.splitGroupId}, Expanded:${next}, Items:${group.items.length}`,
      );
      return next;
    });
  };

  const cardBorderColor = isCyberpunk
    ? isDark
      ? 'rgba(139, 92, 246, 0.45)'
      : 'rgba(109, 40, 217, 0.35)'
    : colors.cardBorder;

  const hudCorners: 'all' | 'top' | 'bottom' | null =
    !showHudReticle
      ? null
      : !groupedPosition || groupedPosition === 'single'
        ? expanded
          ? 'top'
          : 'all'
        : groupedPosition === 'first'
          ? 'top'
          : groupedPosition === 'last'
            ? expanded
              ? null
              : 'bottom'
            : null;

  return (
    <View style={styles.wrapper}>
      <Pressable
        onPress={handleToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${group.title}，共 ${group.items.length} 筆拆帳，${expanded ? '點按收合' : '點按展開明細'}`}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: expanded ? colors.primary : isFintech ? colors.border : cardBorderColor,
            borderRadius: isChiikawa ? radius.lg : radius.md,
            borderWidth,
          },
          groupedPosition
            ? {
                borderColor: expanded ? colors.primary : cardBorderColor,
                borderTopLeftRadius:
                  groupedPosition === 'single' || groupedPosition === 'first' ? radius.card : 0,
                borderTopRightRadius:
                  groupedPosition === 'single' || groupedPosition === 'first' ? radius.card : 0,
                borderBottomLeftRadius:
                  !expanded && (groupedPosition === 'single' || groupedPosition === 'last')
                    ? radius.card
                    : 0,
                borderBottomRightRadius:
                  !expanded && (groupedPosition === 'single' || groupedPosition === 'last')
                    ? radius.card
                    : 0,
                borderTopWidth:
                  groupedPosition === 'middle' || groupedPosition === 'last' ? 0 : borderWidth,
                borderBottomWidth:
                  groupedPosition === 'first' || groupedPosition === 'middle'
                    ? StyleSheet.hairlineWidth
                    : borderWidth,
                borderBottomColor:
                  groupedPosition === 'first' || groupedPosition === 'middle'
                    ? colors.divider
                    : expanded
                      ? colors.primary
                      : cardBorderColor,
              }
            : isFintech && {
                borderTopWidth: 0,
                borderLeftWidth: 0,
                borderRightWidth: 0,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
                borderRadius: expanded ? radius.sm : 0,
              },
          isChiikawa && (!groupedPosition || groupedPosition === 'single') && styles.chiikawaShadow,
          pressed && { opacity: 0.88, transform: [{ scale: 0.992 }] },
        ]}
      >
        {hudCorners ? (
          <HudReticle color={colors.primary} size={8} corners={hudCorners} />
        ) : null}

        <View
          style={[
            styles.iconBox,
            {
              backgroundColor: colors.primaryBg,
              borderColor: isFintech ? 'transparent' : colors.primary,
              borderRadius: isChiikawa ? 999 : radius.sm,
              borderWidth: isFintech ? 0 : 1,
            },
          ]}
        >
          <Layers size={18} color={colors.primary} />
        </View>

        <View style={styles.content}>
          <Text
            style={[
              styles.title,
              !isCyberpunk && styles.sansFont,
              { color: colors.text },
            ]}
            numberOfLines={1}
          >
            {group.title}
          </Text>

          <View style={styles.badgeRow}>
            <View
              style={[
                styles.accountBadge,
                {
                  backgroundColor: isFintech ? colors.chipBg : accMeta.bgColor,
                  borderColor: isFintech ? 'transparent' : accMeta.color,
                  borderRadius: isChiikawa ? 999 : radius.sm,
                  borderWidth: isFintech ? 0 : 1,
                },
              ]}
            >
              <View style={[styles.accountDot, { backgroundColor: accMeta.color }]} />
              <Text
                style={[
                  styles.badgeText,
                  !isCyberpunk && styles.sansFont,
                  { color: isFintech ? colors.textSecondary : accMeta.color },
                ]}
                numberOfLines={1}
              >
                {group.account}
              </Text>
            </View>

            <View
              style={[
                styles.countPill,
                {
                  backgroundColor: colors.primaryBg,
                  borderColor: isFintech ? 'transparent' : colors.primary,
                  borderRadius: isChiikawa ? 999 : radius.sm,
                  borderWidth: isFintech ? 0 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  !isCyberpunk && styles.sansFont,
                  { color: colors.primary },
                ]}
              >
                {`拆帳 ${group.items.length} 筆`}
              </Text>
            </View>

            {group.pendingCount > 0 ? (
              <View
                style={[
                  styles.countPill,
                  {
                    backgroundColor: colors.warningBg,
                    borderColor: isFintech ? 'transparent' : colors.warning,
                    borderRadius: isChiikawa ? 999 : radius.sm,
                    borderWidth: isFintech ? 0 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    !isCyberpunk && styles.sansFont,
                    { color: colors.warning },
                  ]}
                >
                  {`待收回 ${group.pendingCount} 筆`}
                </Text>
              </View>
            ) : null}
          </View>

          {group.subtitle ? (
            <Text
              style={[
                styles.metaText,
                !isCyberpunk && styles.sansFont,
                { color: colors.textMuted },
              ]}
              numberOfLines={1}
            >
              {group.subtitle}
            </Text>
          ) : null}

          {group.sharedNote ? (
            <Text style={[styles.noteText, { color: colors.textSecondary }]} numberOfLines={1}>
              {group.sharedNote}
            </Text>
          ) : null}
        </View>

        <View style={styles.rightCol}>
          <View style={styles.amountBlock}>
            <Text
              style={[
                styles.primaryAmount,
                { color: amountColor },
              ]}
              numberOfLines={1}
            >
              {formattedTotal}
            </Text>
            {showConverted ? (
              <Text style={[styles.secondaryAmount, { color: colors.textMuted }]} numberOfLines={1}>
                {formattedConverted}
              </Text>
            ) : null}
          </View>

          <View
            style={[
              styles.chevronBtn,
              {
                backgroundColor: expanded ? colors.primaryBg : colors.chipBg,
                borderColor: expanded ? colors.primary : colors.border,
                borderRadius: isChiikawa ? 999 : radius.sm,
              },
            ]}
          >
            {expanded ? (
              <ChevronUp size={15} color={colors.primary} />
            ) : (
              <ChevronDown size={15} color={colors.textSecondary} />
            )}
          </View>
        </View>
      </Pressable>

      {expanded ? (
        <View
          style={[
            styles.childrenContainer,
            {
              borderLeftColor: colors.primary,
            },
          ]}
        >
          {group.items.map((tx, idx) => (
            <TransactionCard
              key={
                tx.id !== undefined && tx.id !== null && String(tx.id).trim() !== ''
                  ? `split-child-${tx.id}`
                  : `split-child-${tx.rowNumber ?? idx}`
              }
              transaction={tx}
              baseCurrency={baseCurrency}
              exchangeRates={exchangeRates}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  card: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 10,
  },
  chiikawaShadow: {
    shadowColor: '#8B7355',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  iconBox: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '800',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 1,
  },
  accountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    gap: 4,
  },
  accountDot: {
    width: 5,
    height: 5,
    borderRadius: 999,
  },
  countPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '700',
  },
  metaText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    marginTop: 1,
  },
  noteText: {
    fontSize: 11.5,
    marginTop: 1,
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  amountBlock: {
    alignItems: 'flex-end',
  },
  primaryAmount: {
    fontFamily: MONO_FONT,
    fontSize: 14.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  secondaryAmount: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  chevronBtn: {
    width: 28,
    height: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  childrenContainer: {
    marginTop: 8,
    marginLeft: 10,
    paddingLeft: 10,
    borderLeftWidth: 2,
    gap: 8,
  },
  sansFont: {
    fontFamily: undefined,
  },
});
