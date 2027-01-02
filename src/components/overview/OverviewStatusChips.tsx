import React from 'react';
import { CalendarClock, HandCoins } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../../theme/ThemeContext';
import { CurrencyCode } from '../../types/ledger';
import { formatMoney } from '../../utils/currency';
import { MONO_FONT } from '../ui/HudReticle';
import { SpringPressable } from '../ui/SpringPressable';

export interface OverviewStatusChipsProps {
  pendingReimbCount: number;
  pendingReimbTotal: number;
  pendingRecurringCount: number;
  baseCurrency: CurrencyCode;
  isReimbFilterActive: boolean;
  onToggleReimbFilter: () => void;
  onOpenRecurring: () => void;
}

export function OverviewStatusChips({
  pendingReimbCount,
  pendingReimbTotal,
  pendingRecurringCount,
  baseCurrency,
  isReimbFilterActive,
  onToggleReimbFilter,
  onOpenRecurring,
}: OverviewStatusChipsProps) {
  const { colors, isDark, isFintech, isCyberpunk, borderWidth, radius } = useAppTheme();

  const hasReimb = pendingReimbCount > 0;
  const hasRecurring = pendingRecurringCount > 0;
  if (!hasReimb && !hasRecurring) return null;

  const useSans = !isCyberpunk;
  const cardShadowStyle = !isCyberpunk
    ? {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: isDark ? 0.22 : 0.05,
        shadowRadius: 8,
        elevation: 2,
      }
    : undefined;

  return (
    <View style={styles.row}>
      {hasReimb ? (
        <SpringPressable
          onPress={onToggleReimbFilter}
          pressedScale={0.97}
          haptic="selection"
          accessibilityRole="button"
          accessibilityState={{ selected: isReimbFilterActive }}
          accessibilityLabel={`待收回代墊 ${formatMoney(pendingReimbTotal, baseCurrency)}，共 ${pendingReimbCount} 筆`}
          style={[
            styles.chipCard,
            cardShadowStyle,
            {
              backgroundColor: isReimbFilterActive ? colors.warningBg : colors.card,
              borderColor: isReimbFilterActive ? colors.warning : colors.cardBorder,
              borderRadius: isFintech ? radius.md : radius.card,
              borderWidth,
            },
          ]}
        >
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: colors.warningBg,
                borderRadius: radius.sm,
              },
            ]}
          >
            <HandCoins size={16} color={colors.warning} strokeWidth={1.9} />
          </View>
          <View style={styles.textCol}>
            <Text
              style={[
                styles.label,
                useSans && styles.sansFont,
                { color: isReimbFilterActive ? colors.warning : colors.textMuted },
              ]}
              numberOfLines={1}
            >
              待收回代墊
            </Text>
            <Text
              style={[
                styles.value,
                useSans && styles.sansFont,
                { color: colors.text },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {`${formatMoney(pendingReimbTotal, baseCurrency)} · ${pendingReimbCount} 筆`}
            </Text>
          </View>
        </SpringPressable>
      ) : null}

      {hasRecurring ? (
        <SpringPressable
          onPress={onOpenRecurring}
          pressedScale={0.97}
          haptic="light"
          accessibilityRole="button"
          accessibilityLabel={`週期性帳務待入帳 ${pendingRecurringCount} 筆`}
          style={[
            styles.chipCard,
            cardShadowStyle,
            {
              backgroundColor: colors.card,
              borderColor: colors.cardBorder,
              borderRadius: isFintech ? radius.md : radius.card,
              borderWidth,
            },
          ]}
        >
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: colors.primaryBg,
                borderRadius: radius.sm,
              },
            ]}
          >
            <CalendarClock size={16} color={colors.primary} strokeWidth={1.9} />
          </View>
          <View style={styles.textCol}>
            <Text
              style={[styles.label, useSans && styles.sansFont, { color: colors.textMuted }]}
              numberOfLines={1}
            >
              週期性帳務
            </Text>
            <Text
              style={[styles.value, useSans && styles.sansFont, { color: colors.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {`待入帳 ${pendingRecurringCount} 筆`}
            </Text>
          </View>
        </SpringPressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  chipCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 58,
  },
  iconBox: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textCol: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    fontFamily: MONO_FONT,
  },
  value: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    fontFamily: MONO_FONT,
  },
  sansFont: {
    fontFamily: undefined,
  },
});
