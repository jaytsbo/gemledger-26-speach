import React from 'react';
import {
  GestureResponderEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { Pencil } from 'lucide-react-native';
import { LedgerIcon } from '@/components/LedgerIcon';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { getCategoryMeta, HUD_RADIUS, ThemeColors } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { BudgetStatus, CurrencyCode } from '@/types/ledger';
import { CategoryBudgetItem, MonthTimePace } from '@/utils/budget';
import { formatMoney } from '@/utils/currency';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface CategoryBudgetCardProps {
  item: CategoryBudgetItem;
  currency: CurrencyCode;
  pace: MonthTimePace;
  expanded: boolean;
  onToggleExpand: () => void;
  onEdit: () => void;
}

function getStatusColor(status: BudgetStatus, colors: ThemeColors): string {
  if (status === 'over') return colors.expense;
  if (status === 'warning') return colors.warning;
  return colors.income;
}

function getPaceBadge(
  paceDeltaPct: number | null,
  colors: ThemeColors,
): { label: string; color: string; bg: string } | null {
  if (paceDeltaPct === null) return null;
  if (paceDeltaPct > 10) {
    return {
      label: `節奏超前 +${Math.round(paceDeltaPct)}%`,
      color: colors.expense,
      bg: colors.expenseBg,
    };
  }
  if (paceDeltaPct > 0) {
    return {
      label: `略快 +${Math.round(paceDeltaPct)}%`,
      color: colors.warning,
      bg: colors.warningBg,
    };
  }
  return {
    label: '節奏穩定',
    color: colors.income,
    bg: colors.incomeBg,
  };
}

export function CategoryBudgetCard({
  item,
  currency,
  pace,
  expanded,
  onToggleExpand,
  onEdit,
}: CategoryBudgetCardProps) {
  const { colors, isDark, preset, isFintech, isCyberpunk, isChiikawa, showHudReticle, radius } =
    useAppTheme();
  const statusColor = getStatusColor(item.status, colors);
  const catMeta = getCategoryMeta(item.category, preset);
  const catColor = isChiikawa ? catMeta.color : item.color;
  const isOver = item.remaining < 0;
  const fillPct = Math.min(100, Math.max(0, item.percentage));
  const paceTickPct =
    pace.isCurrentMonth && pace.pacePct !== null
      ? Math.min(100, Math.max(0, pace.pacePct))
      : null;
  const paceBadge = getPaceBadge(item.paceDeltaPct, colors);

  return (
    <Pressable
      onPress={onToggleExpand}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`${item.category} 預算卡片，${isOver ? '超支' : '剩餘'} ${formatMoney(Math.abs(item.remaining), currency)}`}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.card,
          borderRadius: isCyberpunk ? HUD_RADIUS : radius.card,
          borderWidth: isChiikawa ? 1.5 : 1,
          borderColor: expanded ? colors.primary : colors.cardBorder,
          shadowColor: isCyberpunk && expanded ? colors.primary : colors.shadow,
          shadowOffset: { width: 0, height: isCyberpunk ? 0 : isChiikawa ? 4 : 2 },
          shadowOpacity: isChiikawa
            ? (isDark ? 0.24 : 0.07)
            : isFintech
              ? (isDark ? 0.2 : 0.05)
              : expanded
                ? (isDark ? 0.3 : 0.14)
                : 0,
          shadowRadius: isFintech ? 8 : 10,
          elevation: isFintech ? (expanded ? 2 : 1) : 2,
        },
        pressed && styles.pressed,
      ]}
    >
      {expanded && showHudReticle ? <HudReticle variant="primary" size={7} inset={1} /> : null}

      {/* Row 1: Category Icon + Name + Subtle Override Dot | Remaining/Overrun + % */}
      <View style={styles.topRow}>
        <View style={styles.leftCluster}>
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: catMeta.bgColor,
                borderColor: `${catColor}45`,
                borderRadius: isChiikawa ? 12 : isFintech ? 10 : HUD_RADIUS,
              },
            ]}
          >
            <LedgerIcon name={item.icon} size={15} color={catColor} />
          </View>

          <Text numberOfLines={1} style={[styles.catName, { color: colors.text }]}>
            {item.category}
          </Text>

          {item.isOverride ? (
            <View
              accessibilityLabel="本月微調"
              style={[
                styles.overrideDot,
                {
                  backgroundColor: colors.accent,
                  shadowColor: isCyberpunk ? colors.accent : 'transparent',
                  shadowOpacity: isCyberpunk ? 0.9 : 0,
                  elevation: isCyberpunk ? 2 : 0,
                },
              ]}
            />
          ) : null}
        </View>

        <View style={styles.rightCluster}>
          <Text
            numberOfLines={1}
            style={[
              styles.remainingText,
              { color: statusColor },
              !isCyberpunk && styles.sansFont,
            ]}
          >
            {isOver ? '超支 ' : '剩 '}
            {formatMoney(Math.abs(item.remaining), currency)}
          </Text>
          <Text
            style={[
              styles.pctText,
              { color: colors.textMuted },
              !isCyberpunk && styles.sansFont,
            ]}
          >
            {Math.round(item.percentage)}%
          </Text>
        </View>
      </View>

      {/* Row 2: Height 8 Progress Bar + Vertical Time-Pace Tick */}
      <View style={styles.progressTrackWrap}>
        <View
          style={[
            styles.progressTrack,
            {
              backgroundColor: isCyberpunk
                ? isDark
                  ? 'rgba(255, 255, 255, 0.08)'
                  : colors.chipBg
                : colors.surfaceElevated,
              borderRadius: isCyberpunk ? 4 : 999,
            },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${fillPct}%`,
                backgroundColor: statusColor,
                shadowColor: isCyberpunk ? statusColor : 'transparent',
                shadowOpacity: isCyberpunk ? 0.55 : 0,
                borderRadius: isCyberpunk ? 4 : 999,
              },
            ]}
          />
        </View>
        {paceTickPct !== null ? (
          <View
            pointerEvents="none"
            style={[
              styles.paceTick,
              {
                left: `${paceTickPct}%`,
                backgroundColor: isChiikawa
                  ? colors.text
                  : isFintech
                    ? isDark
                      ? 'rgba(248, 250, 252, 0.85)'
                      : 'rgba(15, 23, 42, 0.65)'
                    : isDark
                      ? 'rgba(240, 249, 255, 0.88)'
                      : 'rgba(15, 23, 42, 0.72)',
                opacity: isChiikawa ? 0.5 : 1,
              },
            ]}
          />
        ) : null}
      </View>

      {/* Expanded Accordion Details */}
      {expanded ? (
        isFintech ? (
          <View style={styles.expandedSection}>
            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <View style={styles.fintechSummaryRow}>
              <Text
                style={[styles.fintechSummaryText, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                實支 {formatMoney(item.spent, currency)} / 上限 {formatMoney(item.limit, currency)}
              </Text>
              <View style={styles.fintechPillsRow}>
                {paceBadge ? (
                  <View
                    style={[
                      styles.microPill,
                      {
                        backgroundColor: paceBadge.bg,
                        borderColor: `${paceBadge.color}45`,
                        borderRadius: 999,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.microPillText,
                        styles.sansFont,
                        { color: paceBadge.color },
                      ]}
                    >
                      {paceBadge.label}
                    </Text>
                  </View>
                ) : null}

                {item.isOverride ? (
                  <View
                    style={[
                      styles.microPill,
                      {
                        backgroundColor: colors.accentBg,
                        borderColor: `${colors.accent}45`,
                        borderRadius: 999,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.microPillText,
                        styles.sansFont,
                        { color: colors.accent },
                      ]}
                    >
                      本月微調
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            <View style={styles.boxesRow}>
              <View
                style={[
                  styles.fintechMetricTile,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={[styles.fintechTileLabel, { color: colors.textMuted }]}>
                  日均可用
                </Text>
                <Text
                  style={[
                    styles.fintechTileValue,
                    { color: isOver ? colors.expense : colors.income },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {pace.isPastMonth
                    ? '已結束'
                    : formatMoney(item.dailySafeSpend, currency)}
                </Text>
                <Text style={[styles.fintechTileSub, { color: colors.textMuted }]}>
                  {pace.isPastMonth ? '歷史週期' : '每日額度'}
                </Text>
              </View>

              <View
                style={[
                  styles.fintechMetricTile,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={[styles.fintechTileLabel, { color: colors.textMuted }]}>
                  剩餘天數
                </Text>
                <Text
                  style={[styles.fintechTileValue, { color: colors.text }]}
                  numberOfLines={1}
                >
                  {pace.isPastMonth ? '0 天' : `${pace.remainingDays} 天`}
                </Text>
                <Text style={[styles.fintechTileSub, { color: colors.textMuted }]}>
                  共 {pace.daysInMonth} 天
                </Text>
              </View>

              <SpringPressable
                onPress={(event: GestureResponderEvent) => {
                  event?.stopPropagation?.();
                  onEdit();
                }}
                pressedScale={0.96}
                haptic="selection"
                accessibilityRole="button"
                accessibilityLabel={`編輯 ${item.category} 預算額度`}
                style={[
                  styles.fintechMetricTile,
                  styles.fintechEditTile,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: `${colors.primary}66`,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <View style={styles.fintechEditLabelRow}>
                  <Pencil size={11} color={colors.primary} strokeWidth={2.2} />
                  <Text style={[styles.fintechTileLabel, { color: colors.primary }]}>
                    編輯上限
                  </Text>
                </View>
                <Text
                  style={[styles.fintechTileValue, { color: colors.primary }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {formatMoney(item.limit, currency)}
                </Text>
                <Text style={[styles.fintechTileSub, { color: colors.textMuted }]}>
                  點擊調整
                </Text>
              </SpringPressable>
            </View>
          </View>
        ) : (
          <View style={styles.expandedSection}>
            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <View style={styles.boxesRow}>
              <View
                style={[
                  styles.statBox,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    borderRadius: isChiikawa ? radius.sm : 6,
                  },
                ]}
              >
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                  實支 / 上限
                </Text>
                <Text
                  style={[styles.statValue, { color: colors.text }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {formatMoney(item.spent, currency)} / {formatMoney(item.limit, currency)}
                </Text>
              </View>

              <View
                style={[
                  styles.statBox,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    borderRadius: isChiikawa ? radius.sm : 6,
                  },
                ]}
              >
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                  日均可用
                </Text>
                <Text
                  style={[
                    styles.statValue,
                    { color: isOver ? colors.expense : colors.income },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {pace.isPastMonth
                    ? '已結束'
                    : `${formatMoney(item.dailySafeSpend, currency)}/日`}
                </Text>
              </View>
            </View>

            <View style={styles.expandedFooter}>
              <View style={styles.pillsWrap}>
                {paceBadge ? (
                  <View
                    style={[
                      styles.microPill,
                      {
                        backgroundColor: paceBadge.bg,
                        borderColor: `${paceBadge.color}50`,
                        borderRadius: isChiikawa ? 999 : 5,
                      },
                    ]}
                  >
                    <Text style={[styles.microPillText, { color: paceBadge.color }]}>
                      {paceBadge.label}
                    </Text>
                  </View>
                ) : null}

                {item.isOverride ? (
                  <View
                    style={[
                      styles.microPill,
                      {
                        backgroundColor: colors.accentBg,
                        borderColor: `${colors.accent}55`,
                        borderRadius: isChiikawa ? 999 : 5,
                      },
                    ]}
                  >
                    <Text style={[styles.microPillText, { color: colors.accent }]}>
                      本月微調
                    </Text>
                  </View>
                ) : null}
              </View>

              <SpringPressable
                onPress={(event: GestureResponderEvent) => {
                  event?.stopPropagation?.();
                  onEdit();
                }}
                pressedScale={0.95}
                haptic="selection"
                accessibilityRole="button"
                accessibilityLabel={`編輯 ${item.category} 預算額度`}
                style={[
                  styles.editBtn,
                  {
                    backgroundColor: colors.primaryBg,
                    borderColor: `${colors.primary}66`,
                    borderRadius: isChiikawa ? 999 : 6,
                  },
                ]}
              >
                <Pencil size={12} color={colors.primary} strokeWidth={2.2} />
                <Text style={[styles.editBtnText, { color: colors.primary }]}>
                  編輯額度
                </Text>
              </SpringPressable>
            </View>
          </View>
        )
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 10,
    elevation: 2,
  },
  pressed: {
    opacity: 0.9,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  leftCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minWidth: 0,
  },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catName: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  overrideDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 5,
    elevation: 2,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 7,
  },
  remainingText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  pctText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    minWidth: 32,
    textAlign: 'right',
  },
  progressTrackWrap: {
    position: 'relative',
    height: 8,
    justifyContent: 'center',
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 6,
  },
  paceTick: {
    position: 'absolute',
    top: -2,
    width: 2,
    height: 12,
    marginLeft: -1,
    borderRadius: 1,
  },
  expandedSection: {
    gap: 10,
  },
  divider: {
    height: 1,
  },
  boxesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sansFont: {
    fontFamily: undefined,
  },
  fintechSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  fintechSummaryText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  fintechPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fintechMetricTile: {
    flex: 1,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 2,
    minWidth: 0,
  },
  fintechEditTile: {
    justifyContent: 'space-between',
  },
  fintechEditLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  fintechTileLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  fintechTileValue: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  fintechTileSub: {
    fontSize: 10,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  statBox: {
    flex: 1,
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  statLabel: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
  },
  statValue: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  expandedFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pillsWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  microPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    borderWidth: 1,
  },
  microPillText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  editBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
  },
});
