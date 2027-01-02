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
import { ArrowRight, RefreshCw, ShieldCheck, Wallet } from 'lucide-react-native';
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
import { CurrencyCode, KPIStats } from '@/types/ledger';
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
  requestedPage?: { page: HeroPageIndex; seq: number } | null;
  onActivePageChange?: (page: HeroPageIndex) => void;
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
  requestedPage = null,
  onActivePageChange,
}: HeroPagerProps) {
  const { colors, isDark } = useAppTheme();
  const scrollRef = useRef<ScrollView | null>(null);
  const [activePage, setActivePage] = useState<HeroPageIndex>(0);
  const [pageWidth, setPageWidth] = useState(0);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRequestedSeqRef = useRef<number | null>(null);
  const onActivePageChangeRef = useRef(onActivePageChange);

  useEffect(() => {
    onActivePageChangeRef.current = onActivePageChange;
  }, [onActivePageChange]);

  useEffect(() => {
    onActivePageChangeRef.current?.(activePage);
  }, [activePage]);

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

  useEffect(() => {
    if (!requestedPage || requestedPage.seq === lastRequestedSeqRef.current) return;
    lastRequestedSeqRef.current = requestedPage.seq;
    setActivePage(requestedPage.page);
    if (pageWidth > 0 && scrollRef.current) {
      scrollRef.current.scrollTo({
        x: requestedPage.page * pageWidth,
        animated: !reduceMotion,
      });
    }
  }, [requestedPage, pageWidth, reduceMotion]);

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
      : 'rgba(255, 255, 255, 0.09)';
  const trackBorder = isCyber
    ? 'rgba(0, 240, 255, 0.28)'
    : isChii
      ? isDark
        ? 'rgba(255, 210, 160, 0.26)'
        : 'rgba(255, 255, 255, 0.48)'
      : 'rgba(255, 255, 255, 0.14)';
  const activePillBg = isCyber
    ? 'rgba(0, 240, 255, 0.24)'
    : isChii
      ? isDark
        ? 'rgba(255, 248, 238, 0.90)'
        : 'rgba(255, 253, 248, 0.92)'
      : 'rgba(255, 255, 255, 0.18)';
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

function useHeroSafeStripPager(
  safeToSpend?: SafeToSpendView,
  onPressSetupBudget?: () => void,
) {
  const [activePage, setActivePage] = useState<HeroPageIndex>(0);
  const [requestedPage, setRequestedPage] = useState<{
    page: HeroPageIndex;
    seq: number;
  } | null>(null);
  const requestSeqRef = useRef(0);

  const handlePressSafeStrip = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    if (!safeToSpend?.hasBudget) {
      console.log('[NetWorthHeroCard/safeStripSetup] Navigate - /(tabs)/budget');
      onPressSetupBudget?.();
      return;
    }
    if (activePage === 0) {
      requestSeqRef.current += 1;
      console.log(
        `[NetWorthHeroCard/safeStrip] SwitchPage - Target:1, Daily:${safeToSpend.dailyAllowance}`,
      );
      setRequestedPage({ page: 1, seq: requestSeqRef.current });
      return;
    }
    if (onPressSetupBudget) {
      console.log('[NetWorthHeroCard/safeStrip] Navigate - /(tabs)/budget');
      onPressSetupBudget();
    }
  };

  return { activePage, setActivePage, requestedPage, handlePressSafeStrip };
}

interface HeroWalletSafeLipProps {
  safeToSpend?: SafeToSpendView;
  baseCurrency: CurrencyCode;
  activePage: HeroPageIndex;
  variant: 'fintech' | 'chiikawa' | 'cyberpunk';
  onPress: () => void;
  hasSetupAction: boolean;
}

function HeroWalletSafeLip({
  safeToSpend,
  baseCurrency,
  activePage,
  variant,
  onPress,
  hasSetupAction,
}: HeroWalletSafeLipProps) {
  const { colors, isDark, radius } = useAppTheme();
  const isCyber = variant === 'cyberpunk';
  const hasBudget = Boolean(safeToSpend?.hasBudget);
  const isOver = Boolean(
    safeToSpend && (safeToSpend.status === 'over' || safeToSpend.remainingBudget < 0),
  );
  const isWarning = Boolean(safeToSpend && !isOver && safeToSpend.status === 'warning');
  const stripIconColor = isOver
    ? colors.expense
    : isWarning
      ? colors.warning
      : isCyber
        ? '#00F0FF'
        : colors.primary;
  const stripCurrency = safeToSpend?.currency ?? baseCurrency;
  const stripInteractive = hasBudget ? activePage === 0 || hasSetupAction : hasSetupAction;
  const activeDotColor = isCyber ? '#00F0FF' : colors.primary;
  const inactiveDotColor = isCyber
    ? 'rgba(0, 240, 255, 0.28)'
    : isDark
      ? 'rgba(148,163,184,0.35)'
      : '#CBD5E1';
  const lipBg = isCyber
    ? isDark
      ? 'rgba(4, 15, 32, 0.72)'
      : colors.surface
    : colors.card;
  const accentColor = isCyber ? '#00F0FF' : colors.primary;

  const pageDotsNode = (
    <View style={styles.walletDotsRow} accessibilityElementsHidden>
      <View
        style={[
          styles.walletDot,
          activePage === 0
            ? [styles.walletDotActive, { backgroundColor: activeDotColor }]
            : { backgroundColor: inactiveDotColor },
        ]}
      />
      <View
        style={[
          styles.walletDot,
          activePage === 1
            ? [styles.walletDotActive, { backgroundColor: activeDotColor }]
            : { backgroundColor: inactiveDotColor },
        ]}
      />
    </View>
  );

  const safeStripContent =
    hasBudget && safeToSpend ? (
      <View style={styles.fintechSafeStripRow}>
        <View style={styles.fintechSafeStripLeft}>
          <ShieldCheck size={16} color={stripIconColor} strokeWidth={2} />
          <Text
            style={[
              styles.fintechWalletLipText,
              isCyber && styles.cyberMonoText,
              {
                color: isOver ? colors.expense : isCyber ? '#E0F2FE' : colors.text,
              },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {isOver
              ? `本月已超支 ${formatMoney(Math.abs(safeToSpend.remainingBudget), stripCurrency)}`
              : `今日可花 ${formatMoney(safeToSpend.dailyAllowance, stripCurrency)} · 剩 ${safeToSpend.daysRemaining} 天`}
          </Text>
        </View>
        {pageDotsNode}
      </View>
    ) : (
      <View style={styles.fintechSafeStripRow}>
        <View style={styles.fintechSafeStripLeft}>
          <Wallet
            size={15}
            color={isCyber ? 'rgba(186, 230, 253, 0.72)' : colors.textMuted}
            strokeWidth={1.9}
          />
          <Text
            style={[
              styles.fintechWalletLipHint,
              isCyber && styles.cyberMonoText,
              {
                color: isCyber ? 'rgba(186, 230, 253, 0.78)' : colors.textSecondary,
              },
            ]}
            numberOfLines={1}
          >
            尚未設定本月預算 · 啟用今日可花
          </Text>
        </View>
        {hasSetupAction ? (
          <View style={styles.fintechSafeStripRight}>
            <Text
              style={[
                styles.fintechWalletSetupText,
                isCyber && styles.cyberMonoText,
                { color: accentColor },
              ]}
            >
              設定
            </Text>
            <ArrowRight size={13} color={accentColor} />
          </View>
        ) : (
          pageDotsNode
        )}
      </View>
    );

  const lipBaseStyle = [
    styles.fintechWalletLip,
    {
      backgroundColor: lipBg,
      borderBottomLeftRadius: radius.card,
      borderBottomRightRadius: radius.card,
    },
    isCyber && {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: 'rgba(0, 240, 255, 0.24)',
    },
  ];

  if (stripInteractive) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={
          hasBudget && safeToSpend
            ? `今日可花 ${formatMoney(safeToSpend.dailyAllowance, stripCurrency)}，剩餘 ${safeToSpend.daysRemaining} 天`
            : '尚未設定本月預算，前往設定'
        }
        style={({ pressed }) => [...lipBaseStyle, pressed && { opacity: 0.78 }]}
      >
        {safeStripContent}
      </Pressable>
    );
  }

  return <View style={lipBaseStyle}>{safeStripContent}</View>;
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
  const { activePage, setActivePage, requestedPage, handlePressSafeStrip } =
    useHeroSafeStripPager(safeToSpend, onPressSetupBudget);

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
            <RefreshCw size={11} color="#34D399" />
          )}
          <Text style={[styles.fintechFxButtonText, { color: colors.heroText }]}>
            {isSyncingFX ? '同步中' : '即時匯率'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.fintechNetWorthBlock}>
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

      <View style={styles.fintechSummaryGrid}>
        <View style={styles.fintechFlowCol}>
          <Text style={styles.fintechFlowLabel}>本月收入</Text>
          <Text
            style={[styles.fintechFlowValue, styles.fintechIncomeValue]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            +{incomeText}
          </Text>
        </View>
        <View style={styles.fintechFlowCol}>
          <Text style={styles.fintechFlowLabel}>本月支出</Text>
          <Text
            style={[styles.fintechFlowValue, styles.fintechExpenseValue]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            -{expenseText}
          </Text>
        </View>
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
        styles.fintechWalletOuter,
        {
          backgroundColor: colors.card,
          borderRadius: radius.card,
          borderWidth,
          borderColor: colors.cardBorder,
          shadowColor: colors.shadow,
          shadowOpacity: isDark ? 0.28 : 0.08,
        },
      ]}
    >
      {/* Upper Dark Gradient Pass Card */}
      <View
        style={[
          styles.fintechPassCard,
          { borderRadius: radius.card },
        ]}
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="fintechHeroGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={colors.heroGradientStart} stopOpacity="1" />
                <Stop offset="52%" stopColor={colors.heroGradientMid} stopOpacity="1" />
                <Stop offset="100%" stopColor={colors.heroGradientEnd} stopOpacity="1" />
              </LinearGradient>
              <RadialGradient id="fintechEmeraldGlow" cx="92%" cy="88%" r="58%">
                <Stop offset="0%" stopColor="#10B981" stopOpacity="0.16" />
                <Stop offset="100%" stopColor="#10B981" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#fintechHeroGrad)" />
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#fintechEmeraldGlow)" />
            <Circle cx="94%" cy="10%" r="88" fill="rgba(255, 255, 255, 0.03)" />
          </Svg>
        </View>

        <View style={styles.fintechCardInner}>
          <HeroPageSwitcherAndScroll
            page0={page0}
            page1={page1}
            variant="fintech"
            reduceMotion={reduceMotion}
            requestedPage={requestedPage}
            onActivePageChange={setActivePage}
          />
        </View>
      </View>

      {/* Layered Bottom Lip (Apple Wallet Stack Depth) */}
      <HeroWalletSafeLip
        safeToSpend={safeToSpend}
        baseCurrency={baseCurrency}
        activePage={activePage}
        variant="fintech"
        onPress={handlePressSafeStrip}
        hasSetupAction={Boolean(onPressSetupBudget)}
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
  const { activePage, setActivePage, requestedPage, handlePressSafeStrip } =
    useHeroSafeStripPager(safeToSpend, onPressSetupBudget);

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
        styles.chiikawaWalletOuter,
        {
          backgroundColor: colors.card,
          borderRadius: radius.card,
          borderWidth,
          borderColor: colors.cardBorder,
          shadowColor: colors.shadow,
          shadowOpacity: isDark ? 0.38 : 0.16,
        },
      ]}
    >
      <View
        style={[
          styles.chiikawaCardContainer,
          { borderRadius: radius.card },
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
          requestedPage={requestedPage}
          onActivePageChange={setActivePage}
        />
      </View>

      <HeroWalletSafeLip
        safeToSpend={safeToSpend}
        baseCurrency={baseCurrency}
        activePage={activePage}
        variant="chiikawa"
        onPress={handlePressSafeStrip}
        hasSetupAction={Boolean(onPressSetupBudget)}
      />
    </View>
  );
}

function CyberpunkNetWorthHeroCard({
  stats,
  safeToSpend,
  onPressSetupBudget,
}: NetWorthHeroCardProps) {
  const { colors, isDark, radius, borderWidth, showHudReticle } = useAppTheme();
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const isSyncingFX = useLedgerStore((s) => s.isSyncingFX);
  const syncExchangeRates = useLedgerStore((s) => s.syncExchangeRates);

  const isActive = useScreenActive();
  const reduceMotion = useReduceMotion();
  const { activePage, setActivePage, requestedPage, handlePressSafeStrip } =
    useHeroSafeStripPager(safeToSpend, onPressSetupBudget);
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

  const incomeText = formatMoney(Math.abs(stats.realIncome), baseCurrency);
  const expenseText = formatMoney(Math.abs(stats.realExpense), baseCurrency);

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

      {/* Income / Expense HUD Strip */}
      <View style={styles.cyberSummaryGrid}>
        <View style={styles.cyberFlowCol}>
          <Text style={styles.cyberFlowLabel}>收入</Text>
          <Text
            style={[styles.cyberFlowValue, styles.cyberIncomeValue]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            +{incomeText}
          </Text>
        </View>
        <View style={styles.cyberFlowDivider} />
        <View style={styles.cyberFlowCol}>
          <Text style={styles.cyberFlowLabel}>支出</Text>
          <Text
            style={[styles.cyberFlowValue, styles.cyberExpenseValue]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            -{expenseText}
          </Text>
        </View>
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
        styles.cyberWalletOuter,
        {
          backgroundColor: isDark ? 'rgba(5, 16, 34, 0.72)' : colors.card,
          borderRadius: radius.card,
          borderWidth,
          shadowColor: '#00F0FF',
        },
      ]}
    >
      {showHudReticle ? (
        <HudReticle variant="primary" color="#00F0FF" size={HUD_RETICLE_SIZE} />
      ) : null}

      <View style={styles.cyberPassCard}>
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

        <HeroPageSwitcherAndScroll
          page0={page0}
          page1={page1}
          variant="cyberpunk"
          reduceMotion={reduceMotion}
          requestedPage={requestedPage}
          onActivePageChange={setActivePage}
        />
      </View>

      <HeroWalletSafeLip
        safeToSpend={safeToSpend}
        baseCurrency={baseCurrency}
        activePage={activePage}
        variant="cyberpunk"
        onPress={handlePressSafeStrip}
        hasSetupAction={Boolean(onPressSetupBudget)}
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
  fintechWalletOuter: {
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 14,
    elevation: 4,
  },
  fintechPassCard: {
    position: 'relative',
    overflow: 'hidden',
  },
  fintechCardInner: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 16,
  },
  fintechSummaryGrid: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
    flexDirection: 'row',
    gap: 16,
  },
  fintechFlowCol: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  fintechWalletLip: {
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  fintechWalletLipText: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  fintechWalletLipHint: {
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  fintechWalletSetupText: {
    fontSize: 12,
    fontWeight: '700',
  },
  walletDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  walletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  walletDotActive: {
    width: 14,
    borderRadius: 3,
  },
  fintechCardContainer: {
    position: 'relative',
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 3,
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
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  fintechFxButtonText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  fintechNetWorthBlock: {
    marginTop: 8,
  },
  fintechNetWorthValue: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
  fintechSummaryRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fintechFlowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  fintechFlowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  fintechFlowLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(248, 250, 252, 0.68)',
  },
  fintechFlowValue: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  fintechIncomeValue: {
    color: '#34D399',
  },
  fintechExpenseValue: {
    color: '#F8FAFC',
  },
  fintechFlowDivider: {
    width: 1,
    height: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  fintechSafeStrip: {
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.10)',
    backgroundColor: 'rgba(11, 15, 23, 0.24)',
  },
  fintechSafeStripPressed: {
    backgroundColor: 'rgba(11, 15, 23, 0.36)',
  },
  fintechSafeStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  fintechSafeStripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  fintechSafeStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  fintechSafeStripLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(248, 250, 252, 0.72)',
  },
  fintechSafeStripAmount: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  fintechSafeStripHint: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(248, 250, 252, 0.78)',
    flexShrink: 1,
  },
  fintechSafeStripRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fintechSafeDaysPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  fintechSafeDaysPillOver: {
    backgroundColor: 'rgba(248, 113, 113, 0.20)',
    borderColor: 'rgba(248, 113, 113, 0.38)',
  },
  fintechSafeDaysPillWarn: {
    backgroundColor: 'rgba(251, 191, 36, 0.18)',
    borderColor: 'rgba(251, 191, 36, 0.36)',
  },
  fintechSafeDaysText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  fintechSafeSetupText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#34D399',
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
  cyberSummaryGrid: {
    marginTop: 14,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0, 240, 255, 0.22)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  cyberFlowCol: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  cyberFlowDivider: {
    width: 1,
    height: 26,
    backgroundColor: 'rgba(0, 240, 255, 0.20)',
  },
  cyberFlowLabel: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: 'rgba(186, 230, 253, 0.72)',
  },
  cyberFlowValue: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  cyberIncomeValue: {
    color: '#00F59B',
    textShadowColor: 'rgba(0, 245, 155, 0.35)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  cyberExpenseValue: {
    color: '#FF5C8A',
    textShadowColor: 'rgba(255, 92, 138, 0.35)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  cyberWalletOuter: {
    position: 'relative',
    borderColor: 'rgba(0, 240, 255, 0.55)',
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.32,
    shadowRadius: 18,
    elevation: 8,
  },
  cyberPassCard: {
    position: 'relative',
    backgroundColor: 'rgba(7, 25, 47, 0.55)',
    overflow: 'hidden',
    padding: 18,
  },
  cyberMonoText: {
    fontFamily: MONO_FONT,
  },
  chiikawaWalletOuter: {
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 18,
    elevation: 6,
  },
  pressed: {
    opacity: 0.78,
  },
  chiikawaCardContainer: {
    position: 'relative',
    overflow: 'hidden',
    padding: 16,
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
