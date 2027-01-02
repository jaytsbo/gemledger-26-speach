import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  GestureResponderEvent,
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ChevronDown, SlidersHorizontal } from 'lucide-react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { ChiikawaCharacterSprite } from '@/components/chiikawa/ChiikawaCharacterSprite';
import { AnimatedMoneyText } from '@/components/ui/AnimatedMoneyText';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useScreenActive } from '@/hooks/useScreenActive';
import { useLedgerStore } from '@/store/useLedgerStore';
import { HUD_RADIUS, HUD_RADIUS_LG, HUD_RETICLE_SIZE, ThemeColors } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { BudgetStatus } from '@/types/ledger';
import { MonthlyBudgetSummary } from '@/utils/budget';
import { CHIIKAWA_CHARACTERS, isMascotVisible } from '@/utils/chiikawaCompanion';
import { formatMoney } from '@/utils/currency';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface BudgetHeroCardProps {
  summary: MonthlyBudgetSummary;
  onEditTotalCap: () => void;
}

function getStatusColor(status: BudgetStatus, colors: ThemeColors): string {
  if (status === 'over') return colors.expense;
  if (status === 'warning') return colors.warning;
  return colors.income;
}

function formatPaceSummary(summary: MonthlyBudgetSummary): string {
  const { pace, totalPaceDeltaPct } = summary;
  if (pace.isCurrentMonth && pace.pacePct !== null) {
    let deltaText = '符合時間線';
    if (totalPaceDeltaPct !== null) {
      if (totalPaceDeltaPct > 0) {
        deltaText = `超前 +${Math.round(totalPaceDeltaPct)}%`;
      } else if (totalPaceDeltaPct < 0) {
        deltaText = '低於時間線';
      }
    }
    return `本月第 ${pace.daysElapsed}/${pace.daysInMonth} 天（${pace.pacePct}%）· ${deltaText}`;
  }
  if (pace.isPastMonth) {
    return `歷史月份 · 共 ${pace.daysInMonth} 天`;
  }
  return `預覽月份 · 共 ${pace.daysInMonth} 天`;
}

export function BudgetHeroCard({ summary, onEditTotalCap }: BudgetHeroCardProps) {
  const { colors, isDark, isFintech, isCyberpunk, isChiikawa, showHudReticle, radius } =
    useAppTheme();
  const companion = useLedgerStore((s) => s.settings.chiikawaCompanion);
  const isActive = useScreenActive();
  const [expanded, setExpanded] = useState(false);

  const mascotCharacter =
    isChiikawa && isMascotVisible(companion?.character) ? companion.character : null;
  const showMascot = mascotCharacter !== null;
  const mascotMood =
    summary.totalStatus === 'over'
      ? 'crying'
      : summary.totalStatus === 'warning'
        ? 'worried'
        : 'happy';
  const mascotContextLine = useMemo(() => {
    if (!mascotCharacter) return '';
    const ctxKey =
      summary.totalStatus === 'over'
        ? 'over'
        : summary.totalStatus === 'warning'
          ? 'warning'
          : 'surplus';
    const lines = CHIIKAWA_CHARACTERS[mascotCharacter].contextLines[ctxKey];
    const seed = summary.yearMonth.charCodeAt(summary.yearMonth.length - 1) || 0;
    return lines[seed % lines.length] ?? lines[0] ?? '';
  }, [mascotCharacter, summary.totalStatus, summary.yearMonth]);

  const breatheAnim = useRef(new Animated.Value(0)).current;
  const chevronAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isActive || !isCyberpunk) {
      breatheAnim.stopAnimation();
      breatheAnim.setValue(0);
      return;
    }
    const useNative = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breatheAnim, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(breatheAnim, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [breatheAnim, isActive, isCyberpunk]);

  useEffect(() => {
    Animated.timing(chevronAnim, {
      toValue: expanded ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [chevronAnim, expanded]);

  const haloOpacity = breatheAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.22, 0.78],
  });

  const chevronRotate = chevronAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  const statusColor = getStatusColor(summary.totalStatus, colors);
  const heroStatusColor =
    isFintech && !isDark
      ? summary.totalStatus === 'over'
        ? '#F87171'
        : summary.totalStatus === 'warning'
          ? '#FBBF24'
          : '#34D399'
      : statusColor;
  const heroIncomeColor = isFintech
    ? isDark
      ? colors.income
      : '#34D399'
    : isChiikawa
      ? colors.income
      : '#00F59B';
  const isOver = summary.totalRemaining < 0;
  const fillPct = Math.min(100, Math.max(0, summary.totalPct));
  const paceTickPct =
    summary.pace.isCurrentMonth && summary.pace.pacePct !== null
      ? Math.min(100, Math.max(0, summary.pace.pacePct))
      : null;

  const handleToggleExpand = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((prev) => {
      const next = !prev;
      console.log(`[BudgetHeroCard/toggle] Drawer - Expanded:${next}, YM:${summary.yearMonth}`);
      return next;
    });
  };

  const handlePressEditCap = (event?: GestureResponderEvent) => {
    event?.stopPropagation?.();
    console.log(`[BudgetHeroCard/editTotalCap] Open - YM:${summary.yearMonth}`);
    onEditTotalCap();
  };

  return (
    <Pressable
      onPress={handleToggleExpand}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel="月度預算總覽卡片，點擊展開或收合詳細遙測資訊"
      style={({ pressed }) => [
        styles.cardContainer,
        isChiikawa
          ? {
              backgroundColor: colors.card,
              borderRadius: radius.card,
              borderWidth: 1.5,
              borderColor: isOver ? colors.expense : colors.cardBorder,
              shadowColor: colors.shadow,
              shadowOffset: { width: 0, height: 6 },
              shadowOpacity: isDark ? 0.3 : 0.1,
              shadowRadius: 14,
              elevation: 4,
            }
          : isFintech
            ? {
                backgroundColor: colors.card,
                borderRadius: radius.card,
                borderWidth: 1,
                borderColor: isOver ? heroStatusColor : colors.cardBorder,
                shadowColor: colors.shadow,
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: isDark ? 0.28 : 0.08,
                shadowRadius: 12,
                elevation: 3,
              }
            : {
                backgroundColor: 'rgba(7, 25, 47, 0.72)',
                borderColor: isOver ? 'rgba(255, 42, 133, 0.58)' : 'rgba(0, 240, 255, 0.52)',
                shadowColor: isOver ? colors.expense : '#00F0FF',
              },
        pressed && styles.cardPressed,
      ]}
    >
      {isChiikawa ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="budgetWarmWash" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop
                  offset="0%"
                  stopColor={isOver ? colors.expense : colors.heroGradientStart}
                  stopOpacity={isDark ? 0.22 : 0.11}
                />
                <Stop
                  offset="100%"
                  stopColor={isOver ? colors.expense : colors.heroGradientEnd}
                  stopOpacity={0}
                />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#budgetWarmWash)" />
          </Svg>
        </View>
      ) : isFintech ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="budgetFintechGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={colors.heroGradientStart} stopOpacity="1" />
                <Stop offset="55%" stopColor={colors.heroGradientMid} stopOpacity="1" />
                <Stop offset="100%" stopColor={colors.heroGradientEnd} stopOpacity="1" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#budgetFintechGrad)" />
          </Svg>
        </View>
      ) : (
        <>
          {/* Cyber-HUD 3-Stop Gradient + 20px SVG Grid */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Svg width="100%" height="100%" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id="budgetHeroGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor={colors.heroGradientStart} stopOpacity="0.78" />
                  <Stop offset="52%" stopColor={colors.heroGradientMid} stopOpacity="0.78" />
                  <Stop offset="100%" stopColor={colors.heroGradientEnd} stopOpacity="0.84" />
                </LinearGradient>
                <Pattern
                  id="budgetHudGrid"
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
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#budgetHeroGrad)" />
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#budgetHudGrid)" />
            </Svg>
          </View>

          {/* Breathing Nebula Dual-Core Halo */}
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { opacity: haloOpacity }]}
          >
            <Svg width="100%" height="100%" preserveAspectRatio="none">
              <Defs>
                <RadialGradient id="budgetCyanOrb" cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor="#00F0FF" stopOpacity="0.30" />
                  <Stop offset="100%" stopColor="#00F0FF" stopOpacity="0" />
                </RadialGradient>
                <RadialGradient id="budgetVioletOrb" cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.28" />
                  <Stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx="86%" cy="18%" r="125" fill="url(#budgetCyanOrb)" />
              <Circle cx="14%" cy="90%" r="110" fill="url(#budgetVioletOrb)" />
            </Svg>
          </Animated.View>

          {/* Top Energy Accent Line */}
          <View pointerEvents="none" style={styles.topEnergyBar}>
            <Svg width="100%" height="2" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id="budgetHeroTopAccent" x1="0%" y1="0%" x2="100%" y2="0%">
                  <Stop offset="0%" stopColor="#00F0FF" stopOpacity="0.95" />
                  <Stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.85" />
                  <Stop offset="100%" stopColor="#00F0FF" stopOpacity="0.95" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="2" fill="url(#budgetHeroTopAccent)" />
            </Svg>
          </View>

          {showHudReticle ? (
            <HudReticle variant="primary" color={colors.primary} size={HUD_RETICLE_SIZE} />
          ) : null}
        </>
      )}

      {/* Top Row: Status Label + Right-Aligned Status Dot + % + Rotating Chevron */}
      <View style={styles.topRow}>
        <Text
          style={[
            styles.heroLabel,
            isChiikawa
              ? { color: isOver ? colors.expense : colors.primary, fontFamily: undefined }
              : isFintech
                ? {
                    color: isOver ? heroStatusColor : colors.heroSubText,
                    fontFamily: undefined,
                    letterSpacing: 0.2,
                  }
                : { color: isOver ? colors.expense : '#00F0FF' },
          ]}
        >
          {isOver ? '本月超支' : '本月剩餘'}
        </Text>

        <View style={styles.topRightRow}>
          <View
            style={[
              styles.statusGlowDot,
              {
                backgroundColor: isFintech ? heroStatusColor : statusColor,
                shadowColor: isCyberpunk ? statusColor : 'transparent',
                shadowOpacity: isCyberpunk ? 0.95 : 0,
                elevation: isCyberpunk ? 3 : 0,
              },
            ]}
          />
          <Text
            style={[
              styles.pctText,
              { color: isFintech ? heroStatusColor : statusColor },
              !isCyberpunk && { fontFamily: undefined },
            ]}
          >
            {Math.round(summary.totalPct)}%
          </Text>
          <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
            <ChevronDown
              size={16}
              color={
                isChiikawa
                  ? colors.textMuted
                  : isFintech
                    ? colors.heroSubText
                    : '#94A3B8'
              }
              strokeWidth={2.2}
            />
          </Animated.View>
        </View>
      </View>

      {/* Main Remaining / Overrun Figure + optional Mascot */}
      <View style={showMascot ? styles.amountRowWithMascot : styles.amountBlock}>
        <View style={showMascot ? styles.amountLeftFlex : undefined}>
          <AnimatedMoneyText
            value={Math.abs(summary.totalRemaining)}
            currency={summary.currency}
            durationMs={420}
            useCurrencySymbol
            style={[
              styles.heroAmount,
              isChiikawa
                ? {
                    color: isOver ? colors.expense : colors.text,
                    fontFamily: undefined,
                    fontSize: showMascot ? 30 : 34,
                    textShadowRadius: 0,
                  }
                : isFintech
                  ? {
                      color: isOver ? heroStatusColor : colors.heroText,
                      fontFamily: undefined,
                      textShadowRadius: 0,
                    }
                  : {
                      color: isOver ? colors.expense : '#F0F9FF',
                      textShadowColor: isOver
                        ? 'rgba(255, 42, 133, 0.45)'
                        : 'rgba(0, 240, 255, 0.42)',
                    },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          />
        </View>
        {showMascot && mascotCharacter ? (
          <ChiikawaCharacterSprite
            character={mascotCharacter}
            mood={mascotMood}
            size={56}
          />
        ) : null}
      </View>

      {showMascot && mascotContextLine ? (
        <View
          style={[
            styles.mascotBubble,
            {
              backgroundColor: colors.bubbleBg,
              borderColor: colors.bubbleBorder,
            },
          ]}
        >
          <Text
            style={[styles.mascotBubbleText, { color: colors.textSecondary }]}
            numberOfLines={2}
          >
            {mascotContextLine}
          </Text>
        </View>
      ) : null}

      {/* Progress Bar with Vertical Time-Pace Tick */}
      <View style={styles.progressTrackWrap}>
        <View
          style={[
            styles.progressTrack,
            {
              backgroundColor: isChiikawa
                ? colors.surfaceElevated
                : isFintech
                  ? 'rgba(255, 255, 255, 0.14)'
                  : 'rgba(255, 255, 255, 0.12)',
              borderRadius: isCyberpunk ? 5 : 999,
            },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${fillPct}%`,
                backgroundColor: isFintech ? heroStatusColor : statusColor,
                shadowColor: isCyberpunk ? statusColor : 'transparent',
                shadowOpacity: isCyberpunk ? 0.8 : 0,
                borderRadius: isCyberpunk ? 5 : 999,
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
                    ? 'rgba(248, 250, 252, 0.92)'
                    : 'rgba(240, 249, 255, 0.92)',
                opacity: isChiikawa ? 0.5 : 1,
                shadowColor: isCyberpunk ? '#00F0FF' : 'transparent',
                shadowOpacity: isCyberpunk ? 0.9 : 0,
              },
            ]}
          />
        ) : null}
      </View>

      {/* Subtle Exclusion Note & Time-Pace Reference Legend */}
      <View style={styles.heroFootnoteRow}>
        <Text
          style={[
            styles.heroFootnoteText,
            {
              color: isChiikawa
                ? colors.textMuted
                : isFintech
                  ? colors.heroSubText
                  : 'rgba(203, 213, 225, 0.78)',
              opacity: isFintech ? 0.76 : 1,
            },
          ]}
        >
          不含代墊款與內部轉帳
        </Text>
        {paceTickPct !== null ? (
          <View style={styles.paceLegendRow}>
            <View
              style={[
                styles.paceLegendTick,
                {
                  backgroundColor: isChiikawa
                    ? colors.text
                    : isFintech
                      ? 'rgba(248, 250, 252, 0.9)'
                      : '#00F0FF',
                  opacity: isChiikawa ? 0.55 : 0.9,
                },
              ]}
            />
            <Text
              style={[
                styles.heroFootnoteText,
                styles.tabularText,
                {
                  color: isChiikawa
                    ? colors.textMuted
                    : isFintech
                      ? colors.heroSubText
                      : 'rgba(203, 213, 225, 0.82)',
                  opacity: isFintech ? 0.82 : 1,
                },
              ]}
            >
              基準線 {summary.pace.pacePct}%
            </Text>
          </View>
        ) : null}
      </View>

      {/* Progressive Disclosure: Inline Telemetry Drawer */}
      {expanded ? (
        <View style={styles.telemetryDrawer}>
          <View
            style={[
              styles.drawerDivider,
              {
                backgroundColor: isChiikawa
                  ? colors.divider
                  : isFintech
                    ? 'rgba(148, 163, 184, 0.22)'
                    : 'rgba(0, 240, 255, 0.18)',
              },
            ]}
          />

          <View style={styles.tileRow}>
            <View
              style={[
                styles.glassTile,
                isChiikawa
                  ? {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    }
                  : isFintech
                    ? {
                        backgroundColor: 'rgba(15, 23, 42, 0.48)',
                        borderColor: 'rgba(148, 163, 184, 0.22)',
                        borderRadius: radius.md,
                      }
                    : {
                        backgroundColor: 'rgba(15, 23, 42, 0.56)',
                        borderColor: 'rgba(0, 240, 255, 0.22)',
                      },
              ]}
            >
              <Text
                style={[
                  styles.tileLabel,
                  isChiikawa
                    ? { color: colors.textMuted, fontFamily: undefined }
                    : isFintech
                      ? { color: colors.heroSubText, fontFamily: undefined, opacity: 0.76 }
                      : undefined,
                ]}
              >
                實支 / 上限
              </Text>
              <Text
                style={[
                  styles.tileValue,
                  isChiikawa
                    ? { color: colors.text, fontFamily: undefined }
                    : isFintech
                      ? { color: colors.heroText, fontFamily: undefined }
                      : undefined,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatMoney(summary.totalSpent, summary.currency)}
              </Text>
              <Text
                style={[
                  styles.tileSubValue,
                  isChiikawa
                    ? { color: colors.textMuted, fontFamily: undefined }
                    : isFintech
                      ? { color: colors.heroSubText, fontFamily: undefined, opacity: 0.68 }
                      : undefined,
                ]}
                numberOfLines={1}
              >
                / {formatMoney(summary.totalCap, summary.currency)}
              </Text>
            </View>

            <View
              style={[
                styles.glassTile,
                isChiikawa
                  ? {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    }
                  : isFintech
                    ? {
                        backgroundColor: 'rgba(15, 23, 42, 0.48)',
                        borderColor: 'rgba(148, 163, 184, 0.22)',
                        borderRadius: radius.md,
                      }
                    : {
                        backgroundColor: 'rgba(15, 23, 42, 0.56)',
                        borderColor: 'rgba(0, 240, 255, 0.22)',
                      },
              ]}
            >
              <Text
                style={[
                  styles.tileLabel,
                  isChiikawa
                    ? { color: colors.textMuted, fontFamily: undefined }
                    : isFintech
                      ? { color: colors.heroSubText, fontFamily: undefined, opacity: 0.76 }
                      : undefined,
                ]}
              >
                日均可用
              </Text>
              <Text
                style={[
                  styles.tileValue,
                  {
                    color: isOver ? (isFintech ? heroStatusColor : colors.expense) : heroIncomeColor,
                  },
                  !isCyberpunk && { fontFamily: undefined },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {summary.pace.isPastMonth
                  ? '已結束'
                  : formatMoney(summary.dailySafeSpend, summary.currency)}
              </Text>
              <Text
                style={[
                  styles.tileSubValue,
                  isChiikawa
                    ? { color: colors.textMuted, fontFamily: undefined }
                    : isFintech
                      ? { color: colors.heroSubText, fontFamily: undefined, opacity: 0.68 }
                      : undefined,
                ]}
                numberOfLines={1}
              >
                {summary.pace.isPastMonth
                  ? '歷史週期'
                  : `剩餘 ${summary.pace.remainingDays} 天`}
              </Text>
            </View>

            <View
              style={[
                styles.glassTile,
                isChiikawa
                  ? {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                    }
                  : isFintech
                    ? {
                        backgroundColor: 'rgba(15, 23, 42, 0.48)',
                        borderColor: 'rgba(148, 163, 184, 0.22)',
                        borderRadius: radius.md,
                      }
                    : {
                        backgroundColor: 'rgba(15, 23, 42, 0.56)',
                        borderColor: 'rgba(0, 240, 255, 0.22)',
                      },
              ]}
            >
              <Text
                style={[
                  styles.tileLabel,
                  isChiikawa
                    ? { color: colors.textMuted, fontFamily: undefined }
                    : isFintech
                      ? { color: colors.heroSubText, fontFamily: undefined, opacity: 0.76 }
                      : undefined,
                ]}
              >
                已分配類別
              </Text>
              <Text
                style={[
                  styles.tileValue,
                  isChiikawa
                    ? { color: colors.text, fontFamily: undefined }
                    : isFintech
                      ? { color: colors.heroText, fontFamily: undefined }
                      : undefined,
                ]}
                numberOfLines={1}
              >
                {summary.budgetedCategories.length} 項
              </Text>
              <Text
                style={[
                  styles.tileSubValue,
                  isChiikawa
                    ? { color: colors.textMuted, fontFamily: undefined }
                    : isFintech
                      ? { color: colors.heroSubText, fontFamily: undefined, opacity: 0.68 }
                      : undefined,
                ]}
                numberOfLines={1}
              >
                警戒線 {summary.warningThresholdPercent}%
              </Text>
            </View>
          </View>

          <View style={styles.drawerFooterRow}>
            <Text
              style={[
                styles.paceSummaryText,
                isChiikawa
                  ? { color: colors.textSecondary, fontFamily: undefined }
                  : isFintech
                    ? { color: colors.heroSubText, fontFamily: undefined, opacity: 0.88 }
                    : undefined,
              ]}
              numberOfLines={1}
            >
              {formatPaceSummary(summary)}
            </Text>

            <SpringPressable
              onPress={handlePressEditCap}
              pressedScale={0.95}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel="調整總上限"
              style={[
                styles.editCapBtn,
                isChiikawa
                  ? {
                      backgroundColor: colors.primaryBg,
                      borderColor: colors.primaryGlow,
                      borderRadius: 999,
                    }
                  : isFintech
                    ? {
                        backgroundColor: 'rgba(16, 185, 129, 0.16)',
                        borderColor: 'rgba(16, 185, 129, 0.45)',
                        borderRadius: 999,
                      }
                    : {
                        backgroundColor: 'rgba(0, 240, 255, 0.12)',
                        borderColor: 'rgba(0, 240, 255, 0.42)',
                      },
              ]}
            >
              <SlidersHorizontal
                size={12}
                color={
                  isChiikawa
                    ? colors.primary
                    : isFintech
                      ? heroIncomeColor
                      : '#00F0FF'
                }
                strokeWidth={2.2}
              />
              <Text
                style={[
                  styles.editCapBtnText,
                  isChiikawa
                    ? { color: colors.primary, fontFamily: undefined }
                    : isFintech
                      ? { color: heroIncomeColor, fontFamily: undefined }
                      : { color: '#00F0FF' },
                ]}
              >
                調整總上限
              </Text>
            </SpringPressable>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    position: 'relative',
    borderRadius: HUD_RADIUS_LG,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 18,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 18,
    elevation: 8,
  },
  cardPressed: {
    opacity: 0.94,
  },
  topEnergyBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    zIndex: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroLabel: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  statusGlowDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 6,
    elevation: 3,
  },
  pctText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.3,
  },
  amountBlock: {
    marginTop: 8,
    marginBottom: 14,
  },
  amountRowWithMascot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 4,
    marginBottom: 8,
  },
  amountLeftFlex: {
    flex: 1,
    minWidth: 0,
  },
  mascotBubble: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 12,
  },
  mascotBubbleText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  heroAmount: {
    fontFamily: MONO_FONT,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 10,
  },
  progressTrackWrap: {
    position: 'relative',
    height: 10,
    justifyContent: 'center',
  },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: 10,
    borderRadius: 5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
  },
  paceTick: {
    position: 'absolute',
    top: -2,
    width: 2,
    height: 14,
    marginLeft: -1,
    borderRadius: 1,
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 4,
  },
  heroFootnoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 9,
  },
  heroFootnoteText: {
    fontSize: 11,
    fontWeight: '500',
  },
  tabularText: {
    fontVariant: ['tabular-nums'],
  },
  paceLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  paceLegendTick: {
    width: 2,
    height: 10,
    borderRadius: 1,
  },
  telemetryDrawer: {
    marginTop: 14,
    gap: 10,
  },
  drawerDivider: {
    height: 1,
  },
  tileRow: {
    flexDirection: 'row',
    gap: 8,
  },
  glassTile: {
    flex: 1,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 2,
  },
  tileLabel: {
    color: '#94A3B8',
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  tileValue: {
    color: '#F0F9FF',
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  tileSubValue: {
    color: '#64748B',
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  drawerFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  paceSummaryText: {
    flex: 1,
    color: '#CBD5E1',
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  editCapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  editCapBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
