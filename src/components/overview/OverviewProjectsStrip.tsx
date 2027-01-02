import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FolderKanban,
  Plus,
  Sparkles,
} from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../../theme/ThemeContext';
import { CurrencyCode, ProjectLedger } from '../../types/ledger';
import { formatMoney } from '../../utils/currency';
import { ProjectBreakdownStat } from '../../utils/reimbursement';
import { MONO_FONT } from '../ui/HudReticle';
import { SpringPressable } from '../ui/SpringPressable';

export interface OverviewProjectsStripProps {
  projects: ProjectLedger[];
  projectStats: ProjectBreakdownStat[];
  baseCurrency: CurrencyCode;
  activeProjectId?: string;
  onSelectProject: (projectId: string) => void;
  onQuickAddProject: (projectId: string) => void;
  onManageProjects: () => void;
}

export function OverviewProjectsStrip({
  projects,
  projectStats,
  baseCurrency,
  activeProjectId,
  onSelectProject,
  onQuickAddProject,
  onManageProjects,
}: OverviewProjectsStripProps) {
  const { colors, isDark, isFintech, isCyberpunk, borderWidth, radius } = useAppTheme();
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (activeProjectId) {
      setExpanded(true);
    }
  }, [activeProjectId]);

  const handleToggleExpanded = () => {
    setExpanded((prev) => {
      const next = !prev;
      console.log(`[OverviewProjectsStrip/toggle] Toggle - Expanded:${next}`);
      return next;
    });
  };

  const activeProjects = useMemo(
    () => projects.filter((p) => p && !p.archived),
    [projects],
  );

  const statsMap = useMemo(() => {
    const map = new Map<string, ProjectBreakdownStat>();
    for (const s of projectStats) {
      map.set(s.projectId, s);
    }
    return map;
  }, [projectStats]);

  const useSans = !isCyberpunk;
  const cardShadow = !isCyberpunk
    ? {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: isDark ? 0.22 : 0.05,
        shadowRadius: 8,
        elevation: 2,
      }
    : undefined;

  if (activeProjects.length === 0) {
    return (
      <Pressable
        onPress={onManageProjects}
        accessibilityRole="button"
        accessibilityLabel="建立專案帳本與專屬 AI 記帳頻道"
        style={({ pressed }) => [
          styles.emptyStrip,
          cardShadow,
          {
            backgroundColor: colors.card,
            borderColor: colors.cardBorder,
            borderRadius: radius.card,
            borderWidth,
          },
          pressed && { opacity: 0.8 },
        ]}
      >
        <View style={styles.emptyLeft}>
          <View
            style={[
              styles.emptyIconBox,
              { backgroundColor: colors.primaryBg, borderRadius: radius.sm },
            ]}
          >
            <FolderKanban size={16} color={colors.primary} strokeWidth={1.9} />
          </View>
          <View style={styles.emptyTextCol}>
            <Text
              style={[styles.emptyTitle, useSans && styles.sansFont, { color: colors.text }]}
            >
              建立專案帳本
            </Text>
            <Text
              style={[styles.emptySub, useSans && styles.sansFont, { color: colors.textMuted }]}
              numberOfLines={1}
            >
              開啟旅遊或裝潢專屬 AI 記帳頻道
            </Text>
          </View>
        </View>
        <ChevronRight size={16} color={colors.textMuted} />
      </Pressable>
    );
  }

  const renderProjectCard = (proj: ProjectLedger, cardStyle?: object) => {
    const stat = statsMap.get(proj.id);
    const spent = stat?.spent ?? 0;
    const count = stat?.count ?? 0;
    const projColor = proj.color || colors.primary;
    const isSelected = activeProjectId === proj.id;
    const hasLimit = typeof proj.budgetLimit === 'number' && proj.budgetLimit > 0;
    const limit = hasLimit ? (proj.budgetLimit as number) : 0;
    const pct = hasLimit ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
    const isOver = hasLimit && spent > limit;

    return (
      <View
        key={proj.id}
        style={[
          styles.projectCard,
          cardShadow,
          cardStyle,
          {
            backgroundColor: colors.card,
            borderColor: isSelected ? projColor : colors.cardBorder,
            borderRadius: radius.card,
            borderWidth: isSelected ? Math.max(borderWidth, 1.5) : borderWidth,
          },
        ]}
      >
        <Pressable
          onPress={() => onSelectProject(proj.id)}
          accessibilityRole="button"
          accessibilityState={{ selected: isSelected }}
          accessibilityLabel={`篩選專案 ${proj.name}`}
          style={({ pressed }) => [styles.cardBodyTap, pressed && { opacity: 0.78 }]}
        >
          <View style={styles.cardHeaderRow}>
            <Text
              style={[styles.projectName, useSans && styles.sansFont, { color: colors.text }]}
              numberOfLines={1}
            >
              {proj.name}
            </Text>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isOver ? colors.expense : projColor },
              ]}
            />
          </View>

          {hasLimit ? (
            <>
              <View
                style={[
                  styles.progressTrack,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255,255,255,0.09)'
                      : colors.surfaceElevated,
                  },
                ]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${pct}%`,
                      backgroundColor: isOver ? colors.expense : projColor,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  styles.metaText,
                  useSans && styles.sansFont,
                  { color: isOver ? colors.expense : colors.textSecondary },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {`${Math.round(spent).toLocaleString()} / ${Math.round(limit).toLocaleString()}`}
              </Text>
            </>
          ) : (
            <Text
              style={[
                styles.metaTextNoLimit,
                useSans && styles.sansFont,
                { color: colors.textSecondary },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {`已花 ${formatMoney(spent, baseCurrency)} · ${count} 筆`}
            </Text>
          )}
        </Pressable>

        <SpringPressable
          onPress={() => onQuickAddProject(proj.id)}
          pressedScale={0.95}
          haptic="light"
          accessibilityRole="button"
          accessibilityLabel={`用 AI 記一筆至 ${proj.name}`}
          style={[
            styles.aiCtaBtn,
            {
              backgroundColor: isFintech ? projColor : projColor,
              borderRadius: isCyberpunk ? radius.sm : 999,
            },
          ]}
        >
          <Sparkles size={13} color="#FFFFFF" strokeWidth={2.2} />
          <Text style={[styles.aiCtaText, useSans && styles.sansFont]}>
            AI 記一筆
          </Text>
        </SpringPressable>
      </View>
    );
  };

  const firstProj = activeProjects[0];
  const firstStat = statsMap.get(firstProj.id);
  const firstSpent = firstStat?.spent ?? 0;
  const firstHasLimit =
    typeof firstProj.budgetLimit === 'number' && firstProj.budgetLimit > 0;
  const firstSummary = firstHasLimit
    ? `${firstProj.name} · ${Math.round(firstSpent).toLocaleString()} / ${Math.round(firstProj.budgetLimit as number).toLocaleString()}`
    : `${firstProj.name} · ${formatMoney(firstSpent, baseCurrency)}`;
  const collapsedSummary =
    activeProjects.length > 1 ? `${firstSummary} 等` : firstSummary;

  if (!expanded) {
    return (
      <View
        style={[
          styles.collapsedBar,
          cardShadow,
          {
            backgroundColor: colors.card,
            borderColor: colors.cardBorder,
            borderRadius: radius.card,
            borderWidth,
          },
        ]}
      >
        <Pressable
          onPress={handleToggleExpanded}
          accessibilityRole="button"
          accessibilityState={{ expanded: false }}
          accessibilityLabel={`展開進行中專案，目前 ${activeProjects.length} 個專案`}
          style={({ pressed }) => [styles.collapsedLeft, pressed && { opacity: 0.72 }]}
        >
          <FolderKanban size={15} color={colors.primary} strokeWidth={2} />
          <Text
            style={[
              styles.collapsedTitle,
              useSans && styles.sansFont,
              { color: colors.text },
            ]}
          >
            進行中專案
          </Text>
          <View
            style={[
              styles.countBadge,
              { backgroundColor: colors.primaryBg },
            ]}
          >
            <Text
              style={[
                styles.countBadgeText,
                useSans && styles.sansFont,
                { color: colors.primary },
              ]}
            >
              {activeProjects.length}
            </Text>
          </View>
          <Text
            style={[
              styles.collapsedSummary,
              useSans && styles.sansFont,
              { color: colors.textMuted },
            ]}
            numberOfLines={1}
          >
            {collapsedSummary}
          </Text>
        </Pressable>

        <View style={styles.headerRight}>
          <Pressable
            onPress={onManageProjects}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="管理專案"
            style={({ pressed }) => [styles.manageBtn, pressed && { opacity: 0.7 }]}
          >
            <Text
              style={[styles.manageText, useSans && styles.sansFont, { color: colors.textMuted }]}
            >
              管理
            </Text>
            <ChevronRight size={14} color={colors.textMuted} />
          </Pressable>

          <SpringPressable
            onPress={handleToggleExpanded}
            hitSlop={4}
            pressedScale={0.94}
            haptic="selection"
            accessibilityRole="button"
            accessibilityState={{ expanded: false }}
            accessibilityLabel="展開進行中專案"
            style={[
              styles.togglePill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.cardBorder,
                borderRadius: isCyberpunk ? radius.sm : 999,
                borderWidth,
              },
            ]}
          >
            <Text
              style={[
                styles.togglePillText,
                useSans && styles.sansFont,
                { color: colors.textSecondary },
              ]}
            >
              展開
            </Text>
            <ChevronDown size={12} color={colors.textSecondary} />
          </SpringPressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Pressable
          onPress={handleToggleExpanded}
          accessibilityRole="button"
          accessibilityState={{ expanded: true }}
          accessibilityLabel="收合進行中專案"
          style={({ pressed }) => [styles.sectionTitleLeft, pressed && { opacity: 0.72 }]}
        >
          <FolderKanban size={15} color={colors.primary} strokeWidth={2} />
          <Text
            style={[styles.sectionTitle, useSans && styles.sansFont, { color: colors.text }]}
          >
            進行中專案
          </Text>
          <View
            style={[
              styles.countBadge,
              { backgroundColor: colors.primaryBg },
            ]}
          >
            <Text
              style={[
                styles.countBadgeText,
                useSans && styles.sansFont,
                { color: colors.primary },
              ]}
            >
              {activeProjects.length}
            </Text>
          </View>
        </Pressable>
        <View style={styles.headerRight}>
          <Pressable
            onPress={onManageProjects}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="管理專案"
            style={({ pressed }) => [styles.manageBtn, pressed && { opacity: 0.7 }]}
          >
            <Text
              style={[styles.manageText, useSans && styles.sansFont, { color: colors.textMuted }]}
            >
              管理
            </Text>
            <ChevronRight size={14} color={colors.textMuted} />
          </Pressable>
          <SpringPressable
            onPress={handleToggleExpanded}
            hitSlop={4}
            pressedScale={0.94}
            haptic="selection"
            accessibilityRole="button"
            accessibilityState={{ expanded: true }}
            accessibilityLabel="收合進行中專案"
            style={[
              styles.togglePill,
              {
                backgroundColor: colors.primaryBg,
                borderColor: colors.primary,
                borderRadius: isCyberpunk ? radius.sm : 999,
                borderWidth,
              },
            ]}
          >
            <Text
              style={[
                styles.togglePillText,
                useSans && styles.sansFont,
                { color: colors.primary },
              ]}
            >
              收合
            </Text>
            <ChevronUp size={12} color={colors.primary} />
          </SpringPressable>
        </View>
      </View>

      {activeProjects.length === 1 ? (
        <View style={styles.gridRow}>
          {renderProjectCard(activeProjects[0], styles.gridCardFlex)}
          <SpringPressable
            onPress={onManageProjects}
            pressedScale={0.97}
            haptic="light"
            accessibilityRole="button"
            accessibilityLabel="新增更多專案"
            style={[
              styles.addGhostCard,
              styles.gridCardFlex,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : colors.surfaceElevated,
                borderColor: colors.cardBorder,
                borderRadius: radius.card,
              },
            ]}
          >
            <Plus size={18} color={colors.primary} />
            <Text
              style={[
                styles.addGhostText,
                useSans && styles.sansFont,
                { color: colors.textSecondary },
              ]}
            >
              新增專案
            </Text>
          </SpringPressable>
        </View>
      ) : activeProjects.length === 2 ? (
        <View style={styles.gridRow}>
          {activeProjects.map((proj) => renderProjectCard(proj, styles.gridCardFlex))}
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalContent}
        >
          {activeProjects.map((proj) => renderProjectCard(proj, styles.scrollCardWidth))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  manageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 28,
  },
  manageText: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: MONO_FONT,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'stretch',
  },
  gridCardFlex: {
    flex: 1,
    minWidth: 0,
  },
  horizontalContent: {
    gap: 10,
    paddingRight: 4,
  },
  scrollCardWidth: {
    width: 172,
  },
  projectCard: {
    padding: 12,
    justifyContent: 'space-between',
    gap: 10,
  },
  cardBodyTap: {
    gap: 7,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  projectName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    fontFamily: MONO_FONT,
  },
  metaTextNoLimit: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
    fontFamily: MONO_FONT,
  },
  aiCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 10,
  },
  aiCtaText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  addGhostCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 12,
    minHeight: 112,
  },
  addGhostText: {
    fontSize: 13,
    fontWeight: '600',
    fontFamily: MONO_FONT,
  },
  emptyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  emptyLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  emptyIconBox: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  emptyTextCol: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  emptyTitle: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  emptySub: {
    fontSize: 12,
    fontFamily: MONO_FONT,
  },
  sansFont: {
    fontFamily: undefined,
  },
  collapsedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 10,
    minHeight: 48,
  },
  collapsedLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minWidth: 0,
  },
  collapsedTitle: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    flexShrink: 0,
  },
  countBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  collapsedSummary: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '500',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  togglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 26,
    paddingHorizontal: 8,
  },
  togglePillText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
});
