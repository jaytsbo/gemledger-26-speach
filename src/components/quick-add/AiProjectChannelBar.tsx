import React from 'react';
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Home,
  PanelLeft,
} from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../../theme/ThemeContext';
import { CurrencyCode, ProjectLedger } from '../../types/ledger';
import { formatMoney } from '../../utils/currency';
import { ProjectBreakdownStat } from '../../utils/reimbursement';
import { SpringPressable } from '../ui/SpringPressable';
import { MONO_FONT } from '../ui/HudReticle';

export interface AiProjectChannelBarProps {
  activeProject: ProjectLedger | null;
  projectStat?: ProjectBreakdownStat;
  baseCurrency: CurrencyCode;
  onOpenDrawer: () => void;
  onInspectProject?: (projectId: string) => void;
}

export function AiProjectChannelBar({
  activeProject,
  projectStat,
  baseCurrency,
  onOpenDrawer,
  onInspectProject,
}: AiProjectChannelBarProps) {
  const { colors, isDark, isFintech, isCyberpunk, isChiikawa, borderWidth, radius } =
    useAppTheme();

  const useSans = !isCyberpunk;
  const projectColor = activeProject?.color || colors.primary;
  const spent = projectStat?.spent ?? 0;
  const txCount = projectStat?.count ?? 0;
  const budgetLimit =
    typeof activeProject?.budgetLimit === 'number' && activeProject.budgetLimit > 0
      ? activeProject.budgetLimit
      : undefined;
  const ratio = budgetLimit ? Math.max(0, spent / budgetLimit) : 0;
  const clampedPct = Math.min(100, Math.round(ratio * 100));
  const isOverBudget = Boolean(budgetLimit && spent > budgetLimit);
  const remainPct = budgetLimit ? Math.max(0, 100 - Math.round(ratio * 100)) : 0;
  const overPct = budgetLimit && isOverBudget ? Math.max(1, Math.round((ratio - 1) * 100)) : 0;
  const isArchived = Boolean(activeProject?.archived);

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderBottomColor: isFintech ? colors.divider : colors.border,
          borderBottomWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View style={styles.topRow}>
        <SpringPressable
          onPress={onOpenDrawer}
          pressedScale={0.96}
          haptic="selection"
          accessibilityRole="button"
          accessibilityLabel={
            activeProject
              ? `切換記帳頻道，目前為${activeProject.name}`
              : '切換記帳頻道，目前為一般日常'
          }
          style={[
            styles.channelPill,
            {
              backgroundColor: activeProject
                ? isDark
                  ? 'rgba(255,255,255,0.06)'
                  : colors.background
                : colors.surfaceElevated,
              borderColor: activeProject
                ? isArchived
                  ? colors.border
                  : `${projectColor}55`
                : colors.cardBorder,
              borderRadius: isCyberpunk ? radius.sm : 999,
              borderWidth,
            },
          ]}
        >
          <PanelLeft size={15} color={colors.textSecondary} />
          {activeProject ? (
            <View
              style={[
                styles.projectDot,
                { backgroundColor: isArchived ? colors.textMuted : projectColor },
              ]}
            />
          ) : (
            <Home size={14} color={colors.primary} />
          )}
          <Text
            style={[
              styles.channelPillText,
              useSans && styles.sansFont,
              { color: isArchived ? colors.textSecondary : colors.text },
            ]}
            numberOfLines={1}
          >
            {activeProject ? activeProject.name : '一般日常'}
          </Text>
          {isArchived ? (
            <View
              style={[
                styles.readOnlyChip,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                },
              ]}
            >
              <Archive size={10} color={colors.textMuted} />
              <Text style={[styles.readOnlyChipText, { color: colors.textMuted }]}>
                唯讀
              </Text>
            </View>
          ) : null}
          <ChevronDown size={14} color={colors.textMuted} />
        </SpringPressable>

        {activeProject && onInspectProject ? (
          <Pressable
            onPress={() => onInspectProject(activeProject.id)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`查看${activeProject.name}專案明細`}
            style={({ pressed }) => [styles.inspectBtn, pressed && { opacity: 0.72 }]}
          >
            <Text
              style={[
                styles.inspectText,
                useSans && styles.sansFont,
                { color: isChiikawa ? colors.primary : colors.textSecondary },
              ]}
            >
              專案明細
            </Text>
            <ChevronRight size={14} color={colors.textMuted} />
          </Pressable>
        ) : (
          <Text
            style={[styles.generalHint, useSans && styles.sansFont, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            預設對話 · 不綁定專案
          </Text>
        )}
      </View>

      {activeProject ? (
        <View style={styles.progressSection}>
          <View style={styles.progressLabelRow}>
            <Text
              style={[
                styles.progressMeta,
                useSans && styles.sansFont,
                { color: colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {budgetLimit
                ? `已花 ${formatMoney(spent, baseCurrency)} / ${formatMoney(budgetLimit, baseCurrency)}`
                : `已累積 ${formatMoney(spent, baseCurrency)} · ${txCount} 筆`}
            </Text>
            {budgetLimit ? (
              <Text
                style={[
                  styles.progressRight,
                  useSans && styles.sansFont,
                  { color: isOverBudget ? colors.expense : isArchived ? colors.textMuted : projectColor },
                ]}
              >
                {isOverBudget ? `超支 ${overPct}%` : `剩餘 ${remainPct}%`}
              </Text>
            ) : isArchived ? (
              <Text style={[styles.progressRight, { color: colors.textMuted }]}>
                已封存
              </Text>
            ) : null}
          </View>

          {budgetLimit ? (
            <View
              style={[
                styles.progressTrack,
                {
                  backgroundColor: isDark
                    ? 'rgba(255,255,255,0.08)'
                    : colors.surfaceElevated,
                },
              ]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${clampedPct}%`,
                    backgroundColor: isOverBudget
                      ? colors.expense
                      : isArchived
                        ? colors.textMuted
                        : projectColor,
                  },
                ]}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  channelPill: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  projectDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  channelPillText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  readOnlyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  readOnlyChipText: {
    fontSize: 10,
    fontWeight: '600',
  },
  inspectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 32,
    paddingLeft: 6,
  },
  inspectText: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: MONO_FONT,
  },
  generalHint: {
    fontSize: 11,
    fontWeight: '500',
    fontFamily: MONO_FONT,
  },
  progressSection: {
    gap: 5,
  },
  progressLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressMeta: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    fontFamily: MONO_FONT,
  },
  progressRight: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    fontFamily: MONO_FONT,
  },
  progressTrack: {
    height: 5,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  sansFont: {
    fontFamily: undefined,
  },
});
