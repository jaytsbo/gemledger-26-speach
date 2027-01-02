import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ChevronRight, HandCoins, RefreshCw } from 'lucide-react-native';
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
  pendingReimbCount?: number;
  pendingReimbTotal?: number;
  isReimbFilterActive?: boolean;
  onToggleReimbFilter?: () => void;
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

export function NetWorthHeroCard({
  stats,
  safeToSpend,
  onPressSetupBudget,
  pendingReimbCount,
  pendingReimbTotal,
  isReimbFilterActive,
  onToggleReimbFilter,
}: NetWorthHeroCardProps) {
  const { isChiikawa, isCyberpunk } = useAppTheme();

  if (isChiikawa) {
    return (
      <ChiikawaNetWorthHeroCard
        stats={stats}
        safeToSpend={safeToSpend}
        onPressSetupBudget={onPressSetupBudget}
        pendingReimbCount={pendingReimbCount}
        pendingReimbTotal={pendingReimbTotal}
        isReimbFilterActive={isReimbFilterActive}
        onToggleReimbFilter={onToggleReimbFilter}
      />
    );
  }

  if (isCyberpunk) {
    return (
      <CyberpunkNetWorthHeroCard
        stats={stats}
        safeToSpend={safeToSpend}
        onPressSetupBudget={onPressSetupBudget}
        pendingReimbCount={pendingReimbCount}
        pendingReimbTotal={pendingReimbTotal}
        isReimbFilterActive={isReimbFilterActive}
        onToggleReimbFilter={onToggleReimbFilter}
      />
    );
  }

  return (
    <FintechNetWorthHeroCard
      stats={stats}
      safeToSpend={safeToSpend}
      onPressSetupBudget={onPressSetupBudget}
      pendingReimbCount={pendingReimbCount}
      pendingReimbTotal={pendingReimbTotal}
      isReimbFilterActive={isReimbFilterActive}
      onToggleReimbFilter={onToggleReimbFilter}
    />
  );
}

interface HeroReimbursementLipProps {
  count?: number;
  total?: number;
  baseCurrency: CurrencyCode;
  isActive?: boolean;
  variant: 'fintech' | 'chiikawa' | 'cyberpunk';
  onToggle?: () => void;
}

function HeroReimbursementLip({
  count = 0,
  total = 0,
  baseCurrency,
  isActive = false,
  variant,
  onToggle,
}: HeroReimbursementLipProps) {
  const { colors, isDark, radius } = useAppTheme();
  if (!count || count <= 0) return null;

  const isCyber = variant === 'cyberpunk';
  const lipBg = isActive
    ? colors.warningBg
    : isCyber
      ? isDark
        ? 'rgba(4, 15, 32, 0.72)'
        : colors.surface
      : colors.card;

  const handlePress = () => {
    if (!onToggle) return;
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    console.log(
      `[NetWorthHeroCard/reimbLip] Toggle - Count:${count}, Active:${!isActive}`,
    );
    onToggle();
  };

  const content = (
    <View style={styles.fintechSafeStripRow}>
      <View style={styles.reimbLipLeft}>
        <View
          style={[
            styles.reimbLipIconBox,
            {
              backgroundColor: colors.warningBg,
              borderRadius: isCyber ? 6 : 7,
            },
          ]}
        >
          <HandCoins size={14} color={colors.warning} strokeWidth={2} />
        </View>
        <Text
          style={[
            styles.reimbLipLabel,
            isCyber && styles.cyberMonoText,
            { color: isActive ? colors.warning : colors.textSecondary },
          ]}
          numberOfLines={1}
        >
          待收回代墊
        </Text>
        <Text
          style={[
            styles.reimbLipValue,
            isCyber && styles.cyberMonoText,
            { color: isCyber || isDark ? '#FCD34D' : colors.warning },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {`${formatMoney(total, baseCurrency)} · ${count} 筆`}
        </Text>
      </View>

      <View
        style={[
          styles.reimbLipPill,
          {
            backgroundColor: colors.warningBg,
            borderColor: isActive ? colors.warning : 'rgba(245, 158, 11, 0.35)',
            borderRadius: isCyber ? 6 : 999,
          },
        ]}
      >
        <Text
          style={[
            styles.reimbLipPillText,
            isCyber && styles.cyberMonoText,
            { color: isDark || isCyber ? '#FBBF24' : colors.warning },
          ]}
        >
          {isActive ? '篩選中' : '篩選'}
        </Text>
      </View>
    </View>
  );

  const lipStyle = [
    styles.fintechWalletLip,
    {
      backgroundColor: lipBg,
      borderBottomLeftRadius: radius.card,
      borderBottomRightRadius: radius.card,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: isCyber ? 'rgba(0, 240, 255, 0.24)' : colors.divider,
    },
  ];

  if (onToggle) {
    return (
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={`待收回代墊 ${formatMoney(total, baseCurrency)}，共 ${count} 筆`}
        style={({ pressed }) => [...lipStyle, pressed && { opacity: 0.78 }]}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={lipStyle}>{content}</View>;
}

function getHeroSafeSummary(
  safeToSpend: SafeToSpendView | undefined,
  baseCurrency: CurrencyCode,
) {
  const hasBudget = Boolean(safeToSpend?.hasBudget);
  const isOver = Boolean(
    safeToSpend && (safeToSpend.status === 'over' || safeToSpend.remainingBudget < 0),
  );
  const isWarning = Boolean(safeToSpend && !isOver && safeToSpend.status === 'warning');
  const currency = safeToSpend?.currency ?? baseCurrency;
  const label = !hasBudget
    ? '今日可花'
    : isOver
      ? '本月超支'
      : `今日可花 · ${safeToSpend!.daysRemaining}天`;
  const value = !hasBudget
    ? '設定 →'
    : isOver
      ? formatMoney(Math.abs(safeToSpend!.remainingBudget), currency)
      : formatMoney(safeToSpend!.dailyAllowance, currency);
  return { hasBudget, isOver, isWarning, currency, label, value };
}

function FintechNetWorthHeroCard({
  stats,
  safeToSpend,
  onPressSetupBudget,
  pendingReimbCount,
  pendingReimbTotal,
  isReimbFilterActive,
  onToggleReimbFilter,
}: NetWorthHeroCardProps) {
  const { colors, isDark, radius, borderWidth } = useAppTheme();
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const isSyncingFX = useLedgerStore((s) => s.isSyncingFX);
  const syncExchangeRates = useLedgerStore((s) => s.syncExchangeRates);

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
  const safeInfo = getHeroSafeSummary(safeToSpend, baseCurrency);
  const fintechSafeColor = !safeInfo.hasBudget
    ? '#34D399'
    : safeInfo.isOver
      ? '#F87171'
      : safeInfo.isWarning
        ? '#FBBF24'
        : '#38BDF8';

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
        <View style={[styles.fintechFlowCol, styles.kpiColLeft]}>
          <Text style={styles.fintechFlowLabel} numberOfLines={1}>本月收入</Text>
          <Text
            style={[styles.fintechFlowValue, styles.fintechIncomeValue]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            +{incomeText}
          </Text>
        </View>
        <View style={[styles.fintechFlowCol, styles.kpiColMid]}>
          <Text style={styles.fintechFlowLabel} numberOfLines={1}>本月支出</Text>
          <Text
            style={[styles.fintechFlowValue, styles.fintechExpenseValue]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            -{expenseText}
          </Text>
        </View>
        <Pressable
          onPress={onPressSetupBudget}
          disabled={!onPressSetupBudget}
          accessibilityRole={onPressSetupBudget ? 'button' : undefined}
          accessibilityLabel={`${safeInfo.label} ${safeInfo.value}`}
          style={({ pressed }) => [
            styles.fintechFlowCol,
            styles.kpiColRight,
            pressed && onPressSetupBudget && styles.pressed,
          ]}
        >
          <View style={styles.kpiLabelRow}>
            <Text style={styles.fintechFlowLabel} numberOfLines={1}>
              {safeInfo.label}
            </Text>
            {safeInfo.hasBudget && onPressSetupBudget ? (
              <ChevronRight size={10} color="rgba(248, 250, 252, 0.56)" />
            ) : null}
          </View>
          <Text
            style={[styles.fintechFlowValue, { color: fintechSafeColor }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {safeInfo.value}
          </Text>
        </Pressable>
      </View>
    </View>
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

        <View style={styles.fintechCardInner}>{page0}</View>
      </View>

      {/* Sole Bottom Lip: Pending Reimbursement (hidden when count is 0) */}
      <HeroReimbursementLip
        count={pendingReimbCount}
        total={pendingReimbTotal}
        baseCurrency={baseCurrency}
        isActive={isReimbFilterActive}
        variant="fintech"
        onToggle={onToggleReimbFilter}
      />
    </View>
  );
}

function ChiikawaNetWorthHeroCard({
  stats,
  safeToSpend,
  onPressSetupBudget,
  pendingReimbCount,
  pendingReimbTotal,
  isReimbFilterActive,
  onToggleReimbFilter,
}: NetWorthHeroCardProps) {
  const { colors, isDark, radius, borderWidth } = useAppTheme();
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const isSyncingFX = useLedgerStore((s) => s.isSyncingFX);
  const syncExchangeRates = useLedgerStore((s) => s.syncExchangeRates);
  const companion = useLedgerStore((s) => s.settings.chiikawaCompanion);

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
  const safeInfo = getHeroSafeSummary(safeToSpend, baseCurrency);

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

      <Pressable
        onPress={onPressSetupBudget}
        disabled={!onPressSetupBudget}
        hitSlop={4}
        accessibilityRole={onPressSetupBudget ? 'button' : undefined}
        accessibilityLabel={`${safeInfo.label} ${safeInfo.value}`}
        style={({ pressed }) => [
          styles.chiikawaSafeRow,
          pressed && onPressSetupBudget && styles.pressed,
        ]}
      >
        <Text
          style={[
            styles.chiikawaSafeText,
            { color: safeInfo.isOver ? '#FECACA' : colors.heroText },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {safeInfo.hasBudget
            ? `${safeInfo.label} ${safeInfo.value}`
            : '設定本月預算 · 啟用今日可花'}
        </Text>
        {onPressSetupBudget ? (
          <ChevronRight size={12} color={colors.heroSubText} />
        ) : null}
      </Pressable>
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

        {page0}
      </View>

      <HeroReimbursementLip
        count={pendingReimbCount}
        total={pendingReimbTotal}
        baseCurrency={baseCurrency}
        isActive={isReimbFilterActive}
        variant="chiikawa"
        onToggle={onToggleReimbFilter}
      />
    </View>
  );
}

function CyberpunkNetWorthHeroCard({
  stats,
  safeToSpend,
  onPressSetupBudget,
  pendingReimbCount,
  pendingReimbTotal,
  isReimbFilterActive,
  onToggleReimbFilter,
}: NetWorthHeroCardProps) {
  const { colors, isDark, radius, borderWidth, showHudReticle } = useAppTheme();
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

  const incomeText = formatMoney(Math.abs(stats.realIncome), baseCurrency);
  const expenseText = formatMoney(Math.abs(stats.realExpense), baseCurrency);
  const safeInfo = getHeroSafeSummary(safeToSpend, baseCurrency);
  const cyberSafeColor = safeInfo.isOver
    ? '#FF5C8A'
    : safeInfo.isWarning
      ? '#FBBF24'
      : '#00F0FF';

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

      {/* 3-Column Income / Expense / Safe-to-Spend HUD Strip */}
      <View style={styles.cyberSummaryGrid}>
        <View style={styles.cyberFlowCol}>
          <Text style={styles.cyberFlowLabel} numberOfLines={1}>收入</Text>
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
          <Text style={styles.cyberFlowLabel} numberOfLines={1}>支出</Text>
          <Text
            style={[styles.cyberFlowValue, styles.cyberExpenseValue]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            -{expenseText}
          </Text>
        </View>
        <View style={styles.cyberFlowDivider} />
        <Pressable
          onPress={onPressSetupBudget}
          disabled={!onPressSetupBudget}
          accessibilityRole={onPressSetupBudget ? 'button' : undefined}
          accessibilityLabel={`${safeInfo.label} ${safeInfo.value}`}
          style={({ pressed }) => [
            styles.cyberFlowCol,
            pressed && onPressSetupBudget && styles.pressed,
          ]}
        >
          <View style={styles.kpiLabelRow}>
            <Text style={styles.cyberFlowLabel} numberOfLines={1}>
              {safeInfo.label}
            </Text>
            {safeInfo.hasBudget && onPressSetupBudget ? (
              <ChevronRight size={10} color="rgba(186, 230, 253, 0.65)" />
            ) : null}
          </View>
          <Text
            style={[styles.cyberFlowValue, { color: cyberSafeColor }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {safeInfo.value}
          </Text>
        </Pressable>
      </View>
    </View>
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

        {page0}
      </View>

      <HeroReimbursementLip
        count={pendingReimbCount}
        total={pendingReimbTotal}
        baseCurrency={baseCurrency}
        isActive={isReimbFilterActive}
        variant="cyberpunk"
        onToggle={onToggleReimbFilter}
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
    alignItems: 'stretch',
  },
  fintechFlowCol: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  kpiColLeft: {
    paddingRight: 9,
  },
  kpiColMid: {
    paddingHorizontal: 9,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: 'rgba(255, 255, 255, 0.12)',
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: 'rgba(255, 255, 255, 0.12)',
  },
  kpiColRight: {
    paddingLeft: 9,
  },
  kpiLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  reimbLipLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  reimbLipIconBox: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  reimbLipLabel: {
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 0,
  },
  reimbLipValue: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  reimbLipPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderWidth: 1,
    flexShrink: 0,
  },
  reimbLipPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  chiikawaSafeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 2,
  },
  chiikawaSafeText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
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
    gap: 9,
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
