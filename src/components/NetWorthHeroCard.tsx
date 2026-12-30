import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ArrowRight, RefreshCw } from 'lucide-react-native';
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
import { ChiikawaHeroCompanion } from './chiikawa/ChiikawaHeroCompanion';
import { AnimatedMoneyText } from '@/components/ui/AnimatedMoneyText';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { useScreenActive } from '@/hooks/useScreenActive';
import { useLedgerStore } from '@/store/useLedgerStore';
import { HUD_RETICLE_SIZE } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { KPIStats } from '@/types/ledger';
import { isMascotVisible } from '@/utils/chiikawaCompanion';
import { formatMoney } from '@/utils/currency';
import { SafeToSpendView } from '@/utils/safeToSpend';

interface NetWorthHeroCardProps {
  stats: KPIStats;
  safeToSpend?: SafeToSpendView;
  onPressSetupBudget?: () => void;
}

type HeroPageIndex = 0 | 1;

interface HeroPagerProps {
  page0: React.ReactNode;
  page1: React.ReactNode;
  variant: 'fintech' | 'chiikawa' | 'cyberpunk';
  reduceMotion?: boolean;
}

function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(enabled);
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  return reduceMotion;
}

function HeroPageSwitcherAndScroll({
  page0,
  page1,
  variant,
  reduceMotion = false,
}: HeroPagerProps) {
  const { colors, isDark } = useAppTheme();
  const scrollRef = useRef<ScrollView | null>(null);
  const [activePage, setActivePage] = useState<HeroPageIndex>(0);
  const [pageWidth, setPageWidth] = useState(0);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
  }, []);

  const handleViewportLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 0 && nextWidth !== pageWidth) {
      setPageWidth(nextWidth);
      if (activePage === 1 && scrollRef.current) {
        scrollRef.current.scrollTo({ x: nextWidth, animated: false });
      }
    }
  };

  const handleSelectPage = (target: HeroPageIndex) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    console.log(`[NetWorthHeroCard/switchPage] Action - Variant:${variant}, Page:${target}`);
    setActivePage(target);
    if (pageWidth > 0 && scrollRef.current) {
      scrollRef.current.scrollTo({
        x: target * pageWidth,
        animated: !reduceMotion,
      });
    }
  };

  const syncPageFromOffset = (offsetX: number) => {
    if (pageWidth <= 0) return;
    const nextPage: HeroPageIndex = offsetX >= pageWidth / 2 ? 1 : 0;
    setActivePage((prev) => (prev !== nextPage ? nextPage : prev));
  };

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageWidth <= 0) return;
    const offsetX = event.nativeEvent.contentOffset.x;
    const snapped = Math.round(offsetX / pageWidth);
    if ((snapped === 0 || snapped === 1) && Math.abs(offsetX - snapped * pageWidth) < 2) {
      setActivePage((prev) => (prev !== snapped ? (snapped as HeroPageIndex) : prev));
      return;
    }
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null;
      syncPageFromOffset(offsetX);
    }, 120);
  };

  const handleMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    syncPageFromOffset(event.nativeEvent.contentOffset.x);
  };

  const isCyber = variant === 'cyberpunk';
  const isChii = variant === 'chiikawa';

  const trackBg = isCyber
    ? 'rgba(0, 240, 255, 0.08)'
    : isChii
      ? isDark
        ? 'rgba(255, 210, 160, 0.14)'
        : 'rgba(255, 253, 248, 0.34)'
      : 'rgba(255, 255, 255, 0.12)';
  const trackBorder = isCyber
    ? 'rgba(0, 240, 255, 0.28)'
    : isChii
      ? isDark
        ? 'rgba(255, 210, 160, 0.26)'
        : 'rgba(255, 255, 255, 0.48)'
      : 'rgba(255, 255, 255, 0.18)';
  const activePillBg = isCyber
    ? 'rgba(0, 240, 255, 0.24)'
    : isChii
      ? isDark
        ? 'rgba(255, 248, 238, 0.90)'
        : 'rgba(255, 253, 248, 0.92)'
      : 'rgba(255, 255, 255, 0.24)';
  const activeTextColor = isCyber
    ? '#00F0FF'
    : isChii
      ? '#3E2718'
      : colors.heroText;
  const inactiveTextColor = isCyber
    ? 'rgba(226, 232, 240, 0.72)'
    : colors.heroSubText;

  return (
    <View style={styles.pagerWrapper}>
      <View style={styles.switcherRow}>
        <View
          accessibilityRole="tablist"
          style={[
            styles.switcherTrack,
            {
              backgroundColor: trackBg,
              borderColor: trackBorder,
              borderRadius: isCyber ? 6 : 999,
            },
          ]}
        >
          <Pressable
            onPress={() => handleSelectPage(0)}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 2 }}
            accessibilityRole="tab"
            accessibilityLabel="淨資產"
            accessibilityState={{ selected: activePage === 0 }}
            style={[
              styles.switcherPill,
              { borderRadius: isCyber ? 4 : 999 },
              activePage === 0 && { backgroundColor: activePillBg },
            ]}
          >
            <Text
              style={[
                styles.switcherPillText,
                isCyber && styles.monoFont,
                { color: activePage === 0 ? activeTextColor : inactiveTextColor },
              ]}
            >
              淨資產
            </Text>
          </Pressable>
          <Pressable
            onPress={() => handleSelectPage(1)}
            hitSlop={{ top: 8, bottom: 8, left: 2, right: 4 }}
            accessibilityRole="tab"
            accessibilityLabel="今日可花費"
            accessibilityState={{ selected: activePage === 1 }}
            style={[
              styles.switcherPill,
              { borderRadius: isCyber ? 4 : 999 },
              activePage === 1 && { backgroundColor: activePillBg },
            ]}
          >
            <Text
              style={[
                styles.switcherPillText,
                isCyber && styles.monoFont,
                { color: activePage === 1 ? activeTextColor : inactiveTextColor },
              ]}
            >
              今日可花費
            </Text>
          </Pressable>
        </View>
      </View>

      <View onLayout={handleViewportLayout} style={styles.pagerViewport}>
        {pageWidth > 0 ? (
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            bounces={false}
            nestedScrollEnabled
            scrollEventThrottle={16}
            onScroll={handleScroll}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            decelerationRate="fast"
          >
            <View style={{ width: pageWidth }}>{page0}</View>
            <View style={{ width: pageWidth }}>{page1}</View>
          </ScrollView>
        ) : (
          <View>{activePage === 0 ? page0 : page1}</View>
        )}
      </View>
    </View>
  );
}

interface SafeToSpendPageProps {
  safeToSpend?: SafeToSpendView;
  fallbackCurrency: string;
  variant: 'fintech' | 'chiikawa' | 'cyberpunk';
  onPressSetupBudget?: () => void;
}

function SafeToSpendPage({
  safeToSpend,
  fallbackCurrency,
  variant,
  onPressSetupBudget,
}: SafeToSpendPageProps) {
  const { colors, isDark } = useAppTheme();
  const isCyber = variant === 'cyberpunk';
  const isChii = variant === 'chiikawa';
  const currency = safeToSpend?.currency ?? fallbackCurrency;

  if (!safeToSpend || !safeToSpend.hasBudget) {
    const ctaBg = isCyber
      ? 'rgba(0, 240, 255, 0.16)'
      : isChii
        ? isDark
          ? 'rgba(255, 248, 238, 0.90)'
          : 'rgba(255, 253, 248, 0.92)'
        : 'rgba(255, 255, 255, 0.18)';
    const ctaBorder = isCyber
      ? 'rgba(0, 240, 255, 0.48)'
      : isChii
        ? isDark
          ? 'rgba(255, 248, 238, 0.35)'
          : 'rgba(255, 255, 255, 0.72)'
        : 'rgba(255, 255, 255, 0.32)';
    const ctaTextColor = isCyber
      ? '#00F0FF'
      : isChii
        ? '#3E2718'
        : colors.heroText;

    return (
      <View style={styles.safePageContainer}>
        <Text
          style={[
            styles.safeLabel,
            isCyber && styles.cyberSafeLabel,
            !isCyber && { color: colors.heroSubText },
          ]}
          numberOfLines={1}
        >
          今日可花費額度 ({currency})
        </Text>
        <Text
          style={[
            styles.safeEmptyTitle,
            isCyber && styles.monoFont,
            { color: colors.heroText },
          ]}
        >
          尚未設定本月預算
        </Text>
        <Text
          style={[
            styles.safeEmptyHint,
            { color: colors.heroSubText },
          ]}
        >
          設定月度總額或分類上限，即可自動換算每日安心可花金額。
        </Text>
        {onPressSetupBudget ? (
          <Pressable
            onPress={() => {
              if (Platform.OS !== 'web') {
                Haptics.selectionAsync().catch(() => {});
              }
              console.log('[NetWorthHeroCard/setupBudget] Navigate - /(tabs)/budget');
              onPressSetupBudget();
            }}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="前往設定預算"
            style={({ pressed }) => [
              styles.safeCtaButton,
              {
                backgroundColor: ctaBg,
                borderColor: ctaBorder,
                borderRadius: isCyber ? 6 : 999,
              },
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.safeCtaText,
                isCyber && styles.monoFont,
                { color: ctaTextColor },
              ]}
            >
              前往設定預算
            </Text>
            <ArrowRight size={14} color={ctaTextColor} />
          </Pressable>
        ) : null}
      </View>
    );
  }

  const isOver = safeToSpend.status === 'over' || safeToSpend.remainingBudget < 0;
  const isWarning = !isOver && safeToSpend.status === 'warning';

  const barFillColor = isOver
    ? isCyber
      ? '#FF2A85'
      : isChii
        ? isDark
          ? '#FF8590'
          : '#9F1239'
        : '#F87171'
    : isWarning
      ? isCyber
        ? '#FFB800'
        : isChii
          ? isDark
            ? '#FFC35C'
            : '#78350F'
          : '#FBBF24'
      : isCyber
        ? '#00F59B'
        : isChii
          ? isDark
            ? '#69CFA0'
            : '#3E2718'
          : '#34D399';

  const trackBgColor = isCyber
    ? 'rgba(0, 240, 255, 0.14)'
    : isChii
      ? isDark
        ? 'rgba(255, 248, 238, 0.16)'
        : 'rgba(62, 39, 24, 0.18)'
      : 'rgba(255, 255, 255, 0.18)';

  const badgeBg = isOver
    ? isCyber
      ? 'rgba(255, 42, 133, 0.22)'
      : isChii
        ? isDark
          ? 'rgba(255, 133, 144, 0.22)'
          : 'rgba(255, 241, 242, 0.88)'
        : 'rgba(248, 113, 113, 0.24)'
    : isWarning
      ? isCyber
        ? 'rgba(255, 184, 0, 0.20)'
        : isChii
          ? isDark
            ? 'rgba(255, 195, 92, 0.20)'
            : 'rgba(255, 251, 235, 0.88)'
          : 'rgba(251, 191, 36, 0.22)'
      : isCyber
        ? 'rgba(0, 240, 255, 0.12)'
        : isChii
          ? isDark
            ? 'rgba(255, 210, 160, 0.16)'
            : 'rgba(255, 253, 248, 0.36)'
          : 'rgba(255, 255, 255, 0.14)';

  const badgeBorder = isOver
    ? isCyber
      ? 'rgba(255, 42, 133, 0.48)'
      : 'rgba(255, 255, 255, 0.32)'
    : isWarning
      ? isCyber
        ? 'rgba(255, 184, 0, 0.44)'
        : 'rgba(255, 255, 255, 0.32)'
      : isCyber
        ? 'rgba(0, 240, 255, 0.36)'
        : 'rgba(255, 255, 255, 0.28)';

  const badgeTextColor = isOver
    ? isCyber
      ? '#FF85B8'
      : isChii
        ? isDark
          ? '#FFC2C7'
          : '#9F1239'
        : '#FECACA'
    : isWarning
      ? isCyber
        ? '#FCD34D'
        : isChii
          ? isDark
            ? '#FFE299'
            : '#78350F'
          : '#FDE68A'
      : isCyber
        ? '#00F0FF'
        : colors.heroText;

  const remainingLabel =
    safeToSpend.remainingBudget < 0
      ? `本月已超支 ${formatMoney(Math.abs(safeToSpend.remainingBudget), currency)}`
      : `本月剩餘預算 ${formatMoney(safeToSpend.remainingBudget, currency)}`;

  const badgeLabel = isOver
    ? `已超支 · 剩餘 ${safeToSpend.daysRemaining} 天`
    : `剩餘 ${safeToSpend.daysRemaining} 天`;

  return (
    <View style={styles.safePageContainer}>
      <View style={styles.topRow}>
        <Text
          style={[
            styles.safeLabel,
            isCyber && styles.cyberSafeLabel,
            !isCyber && { color: colors.heroSubText },
          ]}
          numberOfLines={1}
        >
          今日可花費額度 ({currency})
        </Text>

        <View
          style={[
            styles.daysBadge,
            {
              backgroundColor: badgeBg,
              borderColor: badgeBorder,
              borderRadius: isCyber ? 6 : 999,
            },
          ]}
        >
          <Text
            style={[
              styles.daysBadgeText,
              isCyber && styles.monoFont,
              { color: badgeTextColor },
            ]}
          >
            {badgeLabel}
          </Text>
        </View>
      </View>

      <View style={styles.safeValueRow}>
        <AnimatedMoneyText
          value={safeToSpend.dailyAllowance}
          currency={currency}
          durationMs={420}
          useCurrencySymbol
          style={[
            styles.safeDailyValue,
            isCyber && styles.cyberSafeDailyValue,
            { color: colors.heroText },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        />
        <Text
          style={[
            styles.safePerDayUnit,
            isCyber && styles.monoFont,
            { color: colors.heroSubText },
          ]}
        >
          / 天
        </Text>
      </View>

      <View
        accessibilityRole="progressbar"
        accessibilityValue={{
          min: 0,
          max: 100,
          now: Math.round(safeToSpend.usedPercent),
        }}
        style={[
          styles.progressTrack,
          {
            backgroundColor: trackBgColor,
            borderRadius: isCyber ? 3 : 999,
          },
        ]}
      >
        <View
          style={[
            styles.progressFill,
            {
              width: `${safeToSpend.usedPercent}%`,
              backgroundColor: barFillColor,
              borderRadius: isCyber ? 3 : 999,
            },
          ]}
        />
      </View>

      <View style={styles.safeSummaryRow}>
        <Text
          style={[
            styles.safeSummaryText,
            isCyber && styles.monoFont,
            { color: isOver ? badgeTextColor : colors.heroSubText },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {remainingLabel}
        </Text>
        <Text
          style={[
            styles.safePercentText,
            isCyber && styles.monoFont,
            { color: colors.heroSubText },
          ]}
        >
          已用 {Math.round(safeToSpend.rawUsedPercent)}%
        </Text>
      </View>
    </View>
  );
}

export function NetWorthHeroCard({
  stats,
  safeToSpend,
  onPressSetupBudget,
}: NetWorthHeroCardProps) {
  const { isChiikawa, isCyberpunk } = useAppTheme();

  if (isChiikawa) {
    return (
      <ChiikawaNetWorthHeroCard
        stats={stats}
        safeToSpend={safeToSpend}
        onPressSetupBudget={onPressSetupBudget}
      />
    );
  }

  if (isCyberpunk) {
    return (
      <CyberpunkNetWorthHeroCard
        stats={stats}
        safeToSpend={safeToSpend}
        onPressSetupBudget={onPressSetupBudget}
      />
    );
  }

  return (
    <FintechNetWorthHeroCard
      stats={stats}
      safeToSpend={safeToSpend}
      onPressSetupBudget={onPressSetupBudget}
    />
  );
}

function FintechNetWorthHeroCard({
  stats,
  safeToSpend,
  onPressSetupBudget,
}: NetWorthHeroCardProps) {
  const { colors, isDark, radius, borderWidth } = useAppTheme();
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const isSyncingFX = useLedgerStore((s) => s.isSyncingFX);
  const syncExchangeRates = useLedgerStore((s) => s.syncExchangeRates);
  const reduceMotion = useReduceMotion();

  const handleSyncFX = async () => {
    if (isSyncingFX) return;
    console.log('[NetWorthHeroCard/syncFX] Request - Manual FX refresh (fintech)');
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    try {
      await syncExchangeRates();
    } catch (err) {
      console.warn('[NetWorthHeroCard/syncFX] Error -', err);
    }
  };

  const incomeText = formatMoney(Math.abs(stats.realIncome), baseCurrency);
  const expenseText = formatMoney(Math.abs(stats.realExpense), baseCurrency);

  const page0 = (
    <View>
      <View style={styles.topRow}>
        <Text style={[styles.fintechLabel, { color: colors.heroSubText }]} numberOfLines={1}>
          總資產淨值 ({baseCurrency})
        </Text>

        <Pressable
          onPress={handleSyncFX}
          disabled={isSyncingFX}
          hitSlop={6}
          style={({ pressed }) => [
            styles.fintechFxButton,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="同步即時匯率"
        >
          {isSyncingFX ? (
            <ActivityIndicator size="small" color={colors.heroText} />
          ) : (
            <RefreshCw size={11} color={colors.heroText} />
          )}
          <Text style={[styles.fintechFxButtonText, { color: colors.heroText }]}>
            {isSyncingFX ? '同步中' : '即時匯率'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.netWorthBlock}>
        <AnimatedMoneyText
          value={stats.netWorth}
          currency={baseCurrency}
          durationMs={480}
          useCurrencySymbol
          style={[styles.fintechNetWorthValue, { color: colors.heroText }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        />
      </View>

      <View style={styles.fintechSummaryRow}>
        <Text
          style={[styles.fintechSummaryText, { color: colors.heroSubText }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          收入 +{incomeText}  ·  支出 -{expenseText}
        </Text>
      </View>
    </View>
  );

  const page1 = (
    <SafeToSpendPage
      safeToSpend={safeToSpend}
      fallbackCurrency={baseCurrency}
      variant="fintech"
      onPressSetupBudget={onPressSetupBudget}
    />
  );

  return (
    <View
      style={[
        styles.fintechCardContainer,
        {
          borderRadius: radius.card,
          borderWidth,
          borderColor: isDark ? colors.cardBorder : 'rgba(15, 23, 42, 0.12)',
          shadowColor: colors.shadow,
          shadowOpacity: isDark ? 0.28 : 0.12,
        },
      ]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="fintechHeroGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={colors.heroGradientStart} stopOpacity="1" />
              <Stop offset="55%" stopColor={colors.heroGradientMid} stopOpacity="1" />
              <Stop offset="100%" stopColor={colors.heroGradientEnd} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#fintechHeroGrad)" />
          <Circle cx="94%" cy="12%" r="96" fill="rgba(255, 255, 255, 0.04)" />
        </Svg>
      </View>

      <HeroPageSwitcherAndScroll
        page0={page0}
        page1={page1}
        variant="fintech"
        reduceMotion={reduceMotion}
      />
    </View>
  );
}

function ChiikawaNetWorthHeroCard({
  stats,
  safeToSpend,
  onPressSetupBudget,
}: NetWorthHeroCardProps) {
  const { colors, isDark, radius, borderWidth } = useAppTheme();
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const isSyncingFX = useLedgerStore((s) => s.isSyncingFX);
  const syncExchangeRates = useLedgerStore((s) => s.syncExchangeRates);
  const companion = useLedgerStore((s) => s.settings.chiikawaCompanion);
  const reduceMotion = useReduceMotion();

  const showMascot = isMascotVisible(companion?.character);
  const circleFill = isDark ? 'rgba(255, 210, 160, 0.08)' : 'rgba(255, 255, 255, 0.14)';

  const handleSyncFX = async () => {
    if (isSyncingFX) return;
    console.log('[NetWorthHeroCard/syncFX] Request - Manual FX refresh (chiikawa)');
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    try {
      await syncExchangeRates();
    } catch (err) {
      console.warn('[NetWorthHeroCard/syncFX] Error -', err);
    }
  };

  const incomeText = formatMoney(Math.abs(stats.realIncome), baseCurrency);
  const expenseText = formatMoney(Math.abs(stats.realExpense), baseCurrency);

  const renderLeft = (starsBadge?: React.ReactNode) => (
    <View style={styles.chiikawaLeftCol}>
      <View style={styles.chiikawaTopRow}>
        <Text
          style={[styles.chiikawaLabel, { color: colors.heroSubText }]}
          numberOfLines={1}
        >
          總資產淨值 ({baseCurrency})
        </Text>
        <Pressable
          onPress={handleSyncFX}
          disabled={isSyncingFX}
          hitSlop={8}
          style={({ pressed }) => [
            styles.chiikawaFxButton,
            {
              backgroundColor: isDark
                ? 'rgba(255, 210, 160, 0.16)'
                : 'rgba(255, 255, 255, 0.22)',
              borderColor: isDark
                ? 'rgba(255, 210, 160, 0.28)'
                : 'rgba(255, 255, 255, 0.38)',
            },
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="同步即時匯率"
        >
          {isSyncingFX ? (
            <ActivityIndicator size="small" color={colors.heroText} />
          ) : (
            <RefreshCw size={10} color={colors.heroText} />
          )}
          <Text style={[styles.chiikawaFxButtonText, { color: colors.heroText }]}>
            {isSyncingFX ? '同步中' : '匯率'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.chiikawaValueRow}>
        <AnimatedMoneyText
          value={stats.netWorth}
          currency={baseCurrency}
          durationMs={480}
          useCurrencySymbol
          style={[
            styles.chiikawaNetWorthValue,
            {
              color: colors.heroText,
              fontSize: showMascot ? 26 : 28,
            },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        />
      </View>

      <View style={styles.chiikawaSummaryRow}>
        <Text
          style={[styles.chiikawaSummaryText, { color: colors.heroSubText }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          收 +{incomeText} · 支 -{expenseText}
        </Text>
        {starsBadge ?? null}
      </View>
    </View>
  );

  const page0 = showMascot ? (
    <ChiikawaHeroCompanion
      netCashflow={stats.netCashflow}
      renderNetWorthLeft={(starsBadge) => renderLeft(starsBadge)}
    />
  ) : (
    renderLeft()
  );

  const page1 = (
    <SafeToSpendPage
      safeToSpend={safeToSpend}
      fallbackCurrency={baseCurrency}
      variant="chiikawa"
      onPressSetupBudget={onPressSetupBudget}
    />
  );

  return (
    <View
      style={[
        styles.chiikawaCardContainer,
        {
          borderRadius: radius.card,
          borderWidth,
          shadowColor: colors.shadow,
          shadowOpacity: isDark ? 0.38 : 0.18,
          borderColor: isDark
            ? 'rgba(255, 210, 160, 0.22)'
            : 'rgba(255, 255, 255, 0.45)',
        },
      ]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="chiikawaHeroGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={colors.heroGradientStart} stopOpacity="1" />
              <Stop offset="52%" stopColor={colors.heroGradientMid} stopOpacity="1" />
              <Stop offset="100%" stopColor={colors.heroGradientEnd} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#chiikawaHeroGrad)" />
          <Circle cx="92%" cy="10%" r="86" fill={circleFill} />
          <Circle cx="6%" cy="96%" r="72" fill={circleFill} />
        </Svg>
      </View>

      <HeroPageSwitcherAndScroll
        page0={page0}
        page1={page1}
        variant="chiikawa"
        reduceMotion={reduceMotion}
      />
    </View>
  );
}

function CyberpunkNetWorthHeroCard({
  stats,
  safeToSpend,
  onPressSetupBudget,
}: NetWorthHeroCardProps) {
  const { colors, radius, borderWidth, showHudReticle } = useAppTheme();
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const isSyncingFX = useLedgerStore((s) => s.isSyncingFX);
  const syncExchangeRates = useLedgerStore((s) => s.syncExchangeRates);

  const isActive = useScreenActive();
  const reduceMotion = useReduceMotion();
  const breatheAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isActive || reduceMotion) {
      breatheAnim.stopAnimation();
      breatheAnim.setValue(0.4);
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
  }, [breatheAnim, isActive, reduceMotion]);

  const haloOpacity = breatheAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.25, 0.85],
  });

  const haloScale = breatheAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.06],
  });

  const handleSyncFX = async () => {
    if (isSyncingFX) return;
    console.log('[NetWorthHeroCard/syncFX] Request - Manual FX refresh');
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    try {
      await syncExchangeRates();
    } catch (err) {
      console.warn('[NetWorthHeroCard/syncFX] Error -', err);
    }
  };

  const page0 = (
    <View>
      {/* Top Header Row: Net Worth Label & Live FX Sync */}
      <View style={styles.topRow}>
        <Text style={styles.netWorthLabel}>總資產淨值 ({baseCurrency})</Text>

        <Pressable
          onPress={handleSyncFX}
          disabled={isSyncingFX}
          hitSlop={6}
          style={({ pressed }) => [styles.fxButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="同步即時匯率"
        >
          {isSyncingFX ? (
            <ActivityIndicator size="small" color="#00F0FF" />
          ) : (
            <RefreshCw size={11} color="#00F0FF" />
          )}
          <Text style={styles.fxButtonText}>
            {isSyncingFX ? '同步中' : '即時匯率'}
          </Text>
        </Pressable>
      </View>

      {/* Net Worth Figure */}
      <View style={styles.netWorthBlock}>
        <AnimatedMoneyText
          value={stats.netWorth}
          currency={baseCurrency}
          durationMs={480}
          useCurrencySymbol
          style={styles.netWorthValue}
          numberOfLines={1}
          adjustsFontSizeToFit
        />
      </View>
    </View>
  );

  const page1 = (
    <SafeToSpendPage
      safeToSpend={safeToSpend}
      fallbackCurrency={baseCurrency}
      variant="cyberpunk"
      onPressSetupBudget={onPressSetupBudget}
    />
  );

  return (
    <View
      style={[
        styles.cardContainer,
        {
          borderRadius: radius.card,
          borderWidth,
          shadowColor: '#00F0FF',
        },
      ]}
    >
      {/* Neural AI HUD 3-Stop Gradient + Tactical Grid */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="heroGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={colors.heroGradientStart} stopOpacity="0.66" />
              <Stop offset="52%" stopColor={colors.heroGradientMid} stopOpacity="0.66" />
              <Stop offset="100%" stopColor={colors.heroGradientEnd} stopOpacity="0.66" />
            </LinearGradient>
            <Pattern
              id="hudGrid"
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
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#heroGrad)" />
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#hudGrid)" />
        </Svg>
      </View>

      {/* Breathing Nebula Dual-Core Halo Overlay */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: haloOpacity,
            transform: [{ scale: haloScale }],
          },
        ]}
      >
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id="cyanOrb" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#00F0FF" stopOpacity="0.34" />
              <Stop offset="100%" stopColor="#00F0FF" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="violetOrb" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.32" />
              <Stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="88%" cy="16%" r="135" fill="url(#cyanOrb)" />
          <Circle cx="12%" cy="92%" r="120" fill="url(#violetOrb)" />
        </Svg>
      </Animated.View>

      {/* Top Cyan-to-Violet Energy Accent Line */}
      <Animated.View
        pointerEvents="none"
        style={[styles.topEnergyBar, { opacity: haloOpacity }]}
      >
        <Svg width="100%" height="2" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="heroTopAccent" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#00F0FF" stopOpacity="0.95" />
              <Stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.85" />
              <Stop offset="100%" stopColor="#00F0FF" stopOpacity="0.95" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="2" fill="url(#heroTopAccent)" />
        </Svg>
      </Animated.View>

      {showHudReticle ? (
        <HudReticle variant="primary" color="#00F0FF" size={HUD_RETICLE_SIZE} />
      ) : null}

      <HeroPageSwitcherAndScroll
        page0={page0}
        page1={page1}
        variant="cyberpunk"
        reduceMotion={reduceMotion}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pagerWrapper: {
    width: '100%',
    gap: 12,
  },
  switcherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  switcherTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    padding: 3,
    gap: 2,
  },
  switcherPill: {
    minHeight: 28,
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switcherPillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  monoFont: {
    fontFamily: MONO_FONT,
  },
  pagerViewport: {
    width: '100%',
    overflow: 'hidden',
  },
  safePageContainer: {
    width: '100%',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  safeLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  cyberSafeLabel: {
    color: '#00F0FF',
    fontFamily: MONO_FONT,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  daysBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderWidth: 1,
  },
  daysBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  safeValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 2,
  },
  safeDailyValue: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  cyberSafeDailyValue: {
    fontFamily: MONO_FONT,
    textShadowColor: 'rgba(0, 240, 255, 0.42)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 10,
  },
  safePerDayUnit: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    width: '100%',
    height: 7,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
  },
  safeSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  safeSummaryText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  safePercentText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  safeEmptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  safeEmptyHint: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 18,
  },
  safeCtaButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    marginTop: 4,
  },
  safeCtaText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  fintechCardContainer: {
    position: 'relative',
    overflow: 'hidden',
    paddingHorizontal: 20,
    paddingVertical: 18,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 14,
    elevation: 4,
  },
  fintechLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  fintechFxButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  fintechFxButtonText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  fintechNetWorthValue: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  fintechSummaryRow: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
    flexDirection: 'row',
    alignItems: 'center',
  },
  fintechSummaryText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  cardContainer: {
    position: 'relative',
    backgroundColor: 'rgba(7, 25, 47, 0.55)',
    borderColor: 'rgba(0, 240, 255, 0.55)',
    overflow: 'hidden',
    padding: 18,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.32,
    shadowRadius: 18,
    elevation: 8,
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
  fxButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 240, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(0, 240, 255, 0.36)',
  },
  fxButtonText: {
    color: '#00F0FF',
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  netWorthBlock: {
    marginTop: 10,
  },
  netWorthLabel: {
    color: '#00F0FF',
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
  },
  netWorthValue: {
    color: '#F0F9FF',
    fontFamily: MONO_FONT,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    textShadowColor: 'rgba(0, 240, 255, 0.42)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 10,
  },
  pressed: {
    opacity: 0.78,
  },
  chiikawaCardContainer: {
    position: 'relative',
    overflow: 'hidden',
    padding: 16,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 18,
    elevation: 6,
  },
  chiikawaLeftCol: {
    minWidth: 0,
    gap: 6,
  },
  chiikawaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  chiikawaLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  chiikawaFxButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  chiikawaFxButtonText: {
    fontSize: 10,
    fontWeight: '700',
  },
  chiikawaValueRow: {
    marginTop: 2,
  },
  chiikawaNetWorthValue: {
    fontWeight: '800',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  chiikawaSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  chiikawaSummaryText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
});
