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
import { RefreshCw } from 'lucide-react-native';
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

interface NetWorthHeroCardProps {
  stats: KPIStats;
}

export function NetWorthHeroCard({
  stats,
}: NetWorthHeroCardProps) {
  const { isChiikawa, isCyberpunk } = useAppTheme();

  if (isChiikawa) {
    return <ChiikawaNetWorthHeroCard stats={stats} />;
  }

  if (isCyberpunk) {
    return <CyberpunkNetWorthHeroCard stats={stats} />;
  }

  return <FintechNetWorthHeroCard stats={stats} />;
}

function FintechNetWorthHeroCard({ stats }: NetWorthHeroCardProps) {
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
}

function ChiikawaNetWorthHeroCard({ stats }: NetWorthHeroCardProps) {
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

      {showMascot ? (
        <ChiikawaHeroCompanion
          netCashflow={stats.netCashflow}
          renderNetWorthLeft={(starsBadge) => renderLeft(starsBadge)}
        />
      ) : (
        renderLeft()
      )}
    </View>
  );
}

function CyberpunkNetWorthHeroCard({
  stats,
}: NetWorthHeroCardProps) {
  const { colors, radius, borderWidth, showHudReticle } = useAppTheme();
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const isSyncingFX = useLedgerStore((s) => s.isSyncingFX);
  const syncExchangeRates = useLedgerStore((s) => s.syncExchangeRates);

  const isActive = useScreenActive();
  const [reduceMotion, setReduceMotion] = useState(false);
  const breatheAnim = useRef(new Animated.Value(0)).current;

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
}

const styles = StyleSheet.create({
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
