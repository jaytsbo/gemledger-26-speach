import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertTriangle, Info, X } from 'lucide-react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { LedgerIcon } from '@/components/LedgerIcon';
import { CyberNeuralBackground } from '@/components/ui/CyberNeuralBackground';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { SettingsGearButton } from '@/components/ui/SettingsGearButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useLedgerStore } from '@/store/useLedgerStore';
import { HUD_RADIUS, HUD_RADIUS_LG, getAccountMeta } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { AccountStat } from '@/types/ledger';
import { computeAccountStats } from '@/utils/analytics';
import { formatMoney } from '@/utils/currency';

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'TWD']);

function normalizeDisplayBalance(balance: number, currency: string): number {
  if (!Number.isFinite(balance)) return 0;
  const threshold = ZERO_DECIMAL_CURRENCIES.has((currency || 'TWD').trim().toUpperCase())
    ? 0.5
    : 0.005;
  return Math.abs(balance) < threshold ? 0 : balance;
}

export default function WalletScreen() {
  const router = useRouter();
  const { colors, isDark, isFintech, isChiikawa, radius } = useAppTheme();

  const transactions = useLedgerStore((s) => s.transactions);
  const settings = useLedgerStore((s) => s.settings);
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const exchangeRates = useLedgerStore((s) => s.exchangeRates);
  const setFilter = useLedgerStore((s) => s.setFilter);
  const refreshAll = useLedgerStore((s) => s.refreshAll);

  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const accountStats = useMemo(
    () =>
      computeAccountStats(
        transactions,
        settings.accounts,
        baseCurrency,
        exchangeRates,
      ),
    [transactions, settings.accounts, baseCurrency, exchangeRates],
  );

  const positiveAccounts = useMemo(
    () =>
      accountStats.filter(
        (item) => normalizeDisplayBalance(item.balance, baseCurrency) > 0 && item.sharePercentage > 0,
      ),
    [accountStats, baseCurrency],
  );

  const {
    totalNetWorth,
    positiveAccountCount,
    assetAccounts,
    negativeAccounts,
    totalLiability,
  } = useMemo(() => {
    let netWorthSum = 0;
    let liabilitySum = 0;
    let posCount = 0;
    const assets: AccountStat[] = [];
    const liabilities: AccountStat[] = [];

    for (const item of accountStats) {
      const displayBal = normalizeDisplayBalance(item.balance, baseCurrency);
      netWorthSum += item.balance;
      if (displayBal < 0) {
        liabilitySum += item.balance;
        liabilities.push(item);
      } else {
        if (displayBal > 0) posCount += 1;
        assets.push(item);
      }
    }

    return {
      totalNetWorth: normalizeDisplayBalance(netWorthSum, baseCurrency),
      positiveAccountCount: posCount,
      assetAccounts: assets,
      negativeAccounts: liabilities,
      totalLiability: normalizeDisplayBalance(liabilitySum, baseCurrency),
    };
  }, [accountStats, baseCurrency]);

  useEffect(() => {
    console.log(
      `[WalletScreen/summary] Computed - total=${accountStats.length}, positive=${positiveAccountCount}, liability=${negativeAccounts.length}, netWorth=${totalNetWorth}, base=${baseCurrency}`,
    );
  }, [accountStats.length, positiveAccountCount, negativeAccounts.length, totalNetWorth, baseCurrency]);

  const handlePressAccount = useCallback(
    (account: string) => {
      console.log(`[WalletScreen/selectAccount] Navigate - Account:${account}`);
      setFilter({
        account,
        year: 'ALL',
        month: 'ALL',
        date: '',
        category: 'ALL',
        currency: 'ALL',
        flow: 'ALL',
        searchQuery: '',
      });
      router.navigate('/(tabs)');
    },
    [setFilter, router],
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshError(null);
    console.log('[WalletScreen/refresh] Request - Refreshing wallet balances');
    try {
      await refreshAll(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '重新整理失敗，請稍後再試';
      console.warn('[WalletScreen/refresh] Error -', msg);
      setRefreshError(msg);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <CyberNeuralBackground />
      <ScrollView
        style={styles.transparentBg}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerTitleWrap}>
            <View
              style={[
                styles.titleAccent,
                {
                  backgroundColor: colors.primary,
                  shadowColor: colors.primary,
                  shadowOpacity: isChiikawa || isFintech ? 0 : 0.5,
                  borderRadius: isChiikawa ? 3 : 2,
                },
              ]}
            />
            <Text
              style={[
                styles.pageTitle,
                { color: colors.text, fontFamily: isFintech ? undefined : MONO_FONT },
              ]}
            >
              帳戶錢包
            </Text>
          </View>
          <SettingsGearButton />
        </View>

        {refreshError ? (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: colors.expenseBg, borderColor: colors.expense },
            ]}
          >
            <AlertTriangle size={15} color={colors.expense} />
            <Text style={[styles.errorBannerText, { color: colors.expense }]}>
              {refreshError}
            </Text>
            <Pressable onPress={() => setRefreshError(null)} hitSlop={8}>
              <X size={15} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {/* Total Asset Summary & Distribution Tactical Panel */}
        <View
          style={[
            styles.distributionCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.cardBorder,
              borderRadius: radius.card,
              borderWidth: isChiikawa ? 1.5 : 1,
              shadowColor: colors.shadow,
              shadowOpacity: isFintech
                ? (isDark ? 0.16 : 0.05)
                : isDark
                  ? 0.35
                  : (isChiikawa ? 0.09 : 0.08),
              shadowRadius: isFintech ? 8 : (isChiikawa ? 14 : 10),
              elevation: isFintech ? 2 : 3,
            },
          ]}
        >
          {!isFintech ? <HudReticle variant="primary" /> : null}

          <View style={styles.netWorthHeader}>
            <View style={styles.netWorthLabelRow}>
              <Text style={[styles.netWorthLabel, { color: colors.textSecondary }]}>
                總淨資產
              </Text>
              <View
                style={[
                  styles.currencyBadge,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.cardBorder,
                    borderRadius: isChiikawa ? 999 : 6,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.currencyBadgeText,
                    {
                      color: colors.textSecondary,
                      fontFamily: isFintech ? undefined : MONO_FONT,
                    },
                  ]}
                >
                  {baseCurrency}
                </Text>
              </View>
            </View>
            <Text
              style={[
                styles.netWorthValue,
                {
                  color: totalNetWorth < 0 ? colors.expense : colors.text,
                  fontFamily: isFintech ? undefined : MONO_FONT,
                },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatMoney(totalNetWorth, baseCurrency, true)}
            </Text>
            <View style={styles.accountCountRow}>
              <Text
                style={[
                  styles.accountCountText,
                  {
                    color: colors.textSecondary,
                    fontFamily: isFintech ? undefined : MONO_FONT,
                  },
                ]}
              >
                {positiveAccountCount} 個正資產帳戶
              </Text>
              {negativeAccounts.length > 0 ? (
                <>
                  <Text style={[styles.accountCountSep, { color: colors.textMuted }]}>·</Text>
                  <Text
                    style={[
                      styles.accountCountText,
                      {
                        color: colors.expense,
                        fontFamily: isFintech ? undefined : MONO_FONT,
                      },
                    ]}
                  >
                    {negativeAccounts.length} 個待付 / 負債
                  </Text>
                </>
              ) : null}
            </View>
          </View>

          <View style={[styles.cardDivider, { backgroundColor: colors.divider }]} />

          <View style={styles.summaryTopRow}>
            <Text
              style={[
                styles.distributionTitle,
                {
                  color: colors.text,
                  fontFamily: isFintech ? undefined : MONO_FONT,
                },
              ]}
            >
              資產分佈
            </Text>
            <Text
              style={[
                styles.distributionSubtitle,
                {
                  color: colors.textSecondary,
                  fontFamily: isFintech ? undefined : MONO_FONT,
                },
              ]}
            >
              {positiveAccounts.length} 項佔比
            </Text>
          </View>

          <View
            style={[
              styles.distributionTrack,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: isFintech ? 'transparent' : colors.cardBorder,
                borderWidth: isFintech ? 0 : 1,
                borderRadius: isFintech || isChiikawa ? 999 : 3,
                height: isFintech ? 8 : isChiikawa ? 12 : 10,
              },
            ]}
          >
            {positiveAccounts.length > 0 ? (
              positiveAccounts.map((item) => {
                const segColor = getAccountMeta(item.account).color;
                return (
                  <View
                    key={item.account}
                    style={[
                      styles.distributionSegment,
                      {
                        flexGrow: item.sharePercentage,
                        flexShrink: 1,
                        flexBasis: 0,
                        backgroundColor: segColor,
                        borderRadius: isFintech || isChiikawa ? 999 : 0,
                      },
                    ]}
                  />
                );
              })
            ) : null}
          </View>

          {positiveAccounts.length > 0 ? (
            <View style={styles.legendWrap}>
              {positiveAccounts.map((item) => {
                const segColor = getAccountMeta(item.account).color;
                return (
                  <View key={item.account} style={styles.legendItem}>
                    <View
                      style={[
                        styles.legendDot,
                        {
                          backgroundColor: segColor,
                          borderRadius: isFintech || isChiikawa ? 999 : 1.5,
                        },
                      ]}
                    />
                    <Text
                      style={[styles.legendLabel, { color: colors.textSecondary }]}
                      numberOfLines={1}
                    >
                      {item.account}
                    </Text>
                    <Text
                      style={[
                        styles.legendPct,
                        {
                          color: colors.textMuted,
                          fontFamily: isFintech ? undefined : MONO_FONT,
                        },
                      ]}
                    >
                      {item.sharePercentage.toFixed(1)}%
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text
              style={[
                styles.emptyDistributionText,
                {
                  color: colors.textMuted,
                  fontFamily: isFintech ? undefined : MONO_FONT,
                },
              ]}
            >
              尚無正資產分佈紀錄
            </Text>
          )}
        </View>

        {/* Account Asset Pods Deck (Unified Single Cards across all themes) */}
        <View style={styles.deckContainer}>
          {assetAccounts.length > 0 ? (
            <View
              style={[
                styles.unifiedAccountCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.cardBorder,
                  borderRadius: radius.card,
                  borderWidth: isChiikawa ? 1.5 : 1,
                  shadowColor: colors.shadow,
                  shadowOpacity: isFintech
                    ? (isDark ? 0.16 : 0.05)
                    : isDark
                      ? 0.36
                      : (isChiikawa ? 0.09 : 0.08),
                  shadowRadius: isFintech ? 6 : (isChiikawa ? 14 : 10),
                  elevation: isFintech ? 2 : 3,
                },
              ]}
            >
              {!isFintech ? <HudReticle variant="primary" /> : null}
              {assetAccounts.map((item, index) => (
                <AccountDeckCard
                  key={item.account}
                  item={item}
                  index={index}
                  isLast={index === assetAccounts.length - 1}
                  baseCurrency={baseCurrency}
                  customIcon={settings.accountIcons?.[item.account]}
                  onPressAccount={handlePressAccount}
                />
              ))}
            </View>
          ) : null}

          {negativeAccounts.length > 0 ? (
            <>
              <View
                style={[
                  styles.liabilitySectionHeader,
                  assetAccounts.length === 0 ? styles.liabilitySectionHeaderFirst : null,
                  { borderBottomColor: colors.divider },
                ]}
              >
                <View style={styles.liabilityTitleRow}>
                  <View
                    style={[
                      styles.liabilityDot,
                      { backgroundColor: colors.expense },
                    ]}
                  />
                  <Text
                    style={[
                      styles.liabilitySectionTitle,
                      {
                        color: colors.textSecondary,
                        fontFamily: isFintech ? undefined : MONO_FONT,
                      },
                    ]}
                  >
                    待付 / 負債
                  </Text>
                  <View
                    style={[
                      styles.liabilityCountPill,
                      {
                        backgroundColor: colors.expenseBg,
                        borderColor: `${colors.expense}33`,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.liabilityCountText,
                        {
                          color: colors.expense,
                          fontFamily: isFintech ? undefined : MONO_FONT,
                        },
                      ]}
                    >
                      {negativeAccounts.length}
                    </Text>
                  </View>
                </View>
                <Text
                  style={[
                    styles.liabilityTotalText,
                    {
                      color: colors.expense,
                      fontFamily: isFintech ? undefined : MONO_FONT,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {formatMoney(totalLiability, baseCurrency, true)}
                </Text>
              </View>

              <View
                style={[
                  styles.unifiedAccountCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.cardBorder,
                    borderRadius: radius.card,
                    borderWidth: isChiikawa ? 1.5 : 1,
                    shadowColor: colors.shadow,
                    shadowOpacity: isFintech
                      ? (isDark ? 0.16 : 0.05)
                      : isDark
                        ? 0.36
                        : (isChiikawa ? 0.09 : 0.08),
                    shadowRadius: isFintech ? 6 : (isChiikawa ? 14 : 10),
                    elevation: isFintech ? 2 : 3,
                  },
                ]}
              >
                {!isFintech ? <HudReticle color={colors.expense} /> : null}
                {negativeAccounts.map((item, index) => (
                  <AccountDeckCard
                    key={item.account}
                    item={item}
                    index={index}
                    isLast={index === negativeAccounts.length - 1}
                    baseCurrency={baseCurrency}
                    customIcon={settings.accountIcons?.[item.account]}
                    onPressAccount={handlePressAccount}
                  />
                ))}
              </View>
            </>
          ) : null}
        </View>

        <View style={styles.footerNoteRow}>
          <Info size={13} color={colors.textMuted} strokeWidth={2} />
          <Text style={[styles.footerNoteText, { color: colors.textMuted }]}>
            代墊未收回餘額已計入對應帳戶實際現金流
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

interface AccountDeckCardProps {
  item: AccountStat;
  index: number;
  isLast: boolean;
  baseCurrency: string;
  customIcon?: string;
  onPressAccount: (account: string) => void;
}

function AccountDeckCard({
  item,
  index,
  isLast,
  baseCurrency,
  customIcon,
  onPressAccount,
}: AccountDeckCardProps) {
  const { colors, isFintech, isChiikawa } = useAppTheme();
  const meta = getAccountMeta(item.account);

  const displayBalance = normalizeDisplayBalance(item.balance, baseCurrency);
  const isNegative = displayBalance < 0;
  const accentColor = isNegative ? colors.expense : colors.income;
  const accentBgColor = isNegative ? colors.expenseBg : colors.incomeBg;
  const leftAccentColor = isNegative ? colors.expense : meta.color;
  const barWidthPct = isNegative
    ? 100
    : Math.min(100, Math.max(item.sharePercentage, displayBalance > 0 ? 4 : 0));

  const linearGradId = `walletCardLinear-${index}`;
  const radialGradId = `walletCardRadial-${index}`;

  return (
    <SpringPressable
      onPress={() => onPressAccount(item.account)}
      pressedScale={0.992}
      haptic="selection"
      accessibilityRole="button"
      style={[
        styles.walletRow,
        !isLast && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
      ]}
      accessibilityLabel={`檢視 ${item.account} 交易明細，餘額 ${formatMoney(displayBalance, baseCurrency)}`}
    >
      {/* Clipped Background Accent */}
      <View
        style={[StyleSheet.absoluteFill, styles.rowBgClip]}
        pointerEvents="none"
      >
        <View
          style={[
            styles.cardLeftAccentBar,
            { backgroundColor: leftAccentColor },
          ]}
        />
        {!isFintech ? (
          <Svg width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={linearGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={meta.color} stopOpacity={0.12} />
                <Stop offset="65%" stopColor={meta.color} stopOpacity={0} />
              </LinearGradient>
              <RadialGradient id={radialGradId} cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor={meta.color} stopOpacity={0.12} />
                <Stop offset="100%" stopColor={meta.color} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${linearGradId})`} />
            <Circle cx="92%" cy="18%" r="92" fill={`url(#${radialGradId})`} />
          </Svg>
        ) : null}
      </View>

      <View style={[styles.cardBody, styles.cardBodyFintech]}>
        <View style={styles.cardTopRow}>
          <View style={styles.cardIdentity}>
            <View
              style={[
                styles.accountIconBox,
                {
                  backgroundColor: meta.bgColor,
                  borderColor: isFintech ? `${leftAccentColor}33` : `${meta.color}55`,
                  borderRadius: isChiikawa ? 14 : (isFintech ? 10 : HUD_RADIUS),
                },
              ]}
            >
              <LedgerIcon
                name={customIcon || item.icon}
                size={18}
                color={meta.color}
                strokeWidth={2.2}
              />
            </View>
            <View style={styles.accountNameCol}>
              <Text
                style={[styles.cardAccountName, { color: colors.text }]}
                numberOfLines={1}
              >
                {item.account}
              </Text>
            </View>
          </View>

          <View style={styles.cardBalanceCol}>
            <Text
              style={[
                styles.cardBalance,
                {
                  color: accentColor,
                  fontFamily: isFintech ? undefined : MONO_FONT,
                },
              ]}
              numberOfLines={1}
            >
              {formatMoney(displayBalance, baseCurrency, true)}
            </Text>
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: accentBgColor,
                  borderColor: isFintech ? `${accentColor}38` : `${accentColor}55`,
                  borderRadius: isChiikawa ? 999 : (isFintech ? 6 : 4),
                },
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  {
                    color: accentColor,
                    fontFamily: isFintech ? undefined : MONO_FONT,
                  },
                ]}
              >
                {isNegative ? '待付' : `${item.sharePercentage.toFixed(1)}%`}
              </Text>
            </View>
          </View>
        </View>

        {/* Asset Share Progress Bar */}
        <View
          style={[
            styles.shareTrack,
            {
              backgroundColor: colors.surfaceElevated,
              borderRadius: isFintech || isChiikawa ? 999 : 2,
              height: isFintech ? 4 : isChiikawa ? 7 : 5,
            },
          ]}
        >
          <View
            style={[
              styles.shareFill,
              {
                width: `${barWidthPct}%`,
                backgroundColor: accentColor,
                borderRadius: isFintech || isChiikawa ? 999 : 2,
              },
            ]}
          />
        </View>
      </View>
    </SpringPressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  transparentBg: {
    backgroundColor: 'transparent',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 118,
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  titleAccent: {
    width: 4,
    height: 22,
    borderRadius: 2,
  },
  pageTitle: {
    fontFamily: MONO_FONT,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
  },
  errorBannerText: {
    flex: 1,
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  distributionCard: {
    position: 'relative',
    borderRadius: HUD_RADIUS_LG,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 3,
  },
  netWorthHeader: {
    gap: 4,
  },
  netWorthLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  netWorthLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  currencyBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
  },
  currencyBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  netWorthValue: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  accountCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  accountCountText: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  accountCountSep: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  distributionTitle: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  distributionSubtitle: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  distributionTrack: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 3,
    borderWidth: 1,
    overflow: 'hidden',
    gap: 2,
  },
  distributionSegment: {
    height: '100%',
  },
  legendWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 1.5,
  },
  legendLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  legendPct: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  emptyDistributionText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
  },
  deckContainer: {
    paddingBottom: 6,
  },
  liabilitySectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 20,
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  liabilitySectionHeaderFirst: {
    marginTop: 0,
  },
  liabilityTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  liabilityDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  liabilitySectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  liabilityCountPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    borderWidth: 1,
  },
  liabilityCountText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  liabilityTotalText: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  unifiedAccountCard: {
    position: 'relative',
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 3,
  },
  walletRow: {
    position: 'relative',
  },
  rowBgClip: {
    overflow: 'hidden',
  },
  walletCard: {
    position: 'relative',
    borderRadius: HUD_RADIUS_LG,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 3,
  },
  cardBgClip: {
    borderRadius: HUD_RADIUS_LG,
    overflow: 'hidden',
  },
  cardLeftAccentBar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 3,
  },
  cardAccentStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  cardBody: {
    padding: 14,
    paddingTop: 15,
    gap: 10,
  },
  cardBodyFintech: {
    paddingTop: 14,
    paddingLeft: 17,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  accountIconBox: {
    width: 38,
    height: 38,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountNameCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cardAccountName: {
    fontSize: 15,
    fontWeight: '800',
    flexShrink: 1,
  },
  cardBalanceCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  cardBalance: {
    fontFamily: MONO_FONT,
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  statusPillText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  shareTrack: {
    height: 5,
    borderRadius: 2,
    overflow: 'hidden',
    width: '100%',
  },
  shareFill: {
    height: '100%',
    borderRadius: 2,
  },
  footerNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 4,
    paddingBottom: 4,
  },
  footerNoteText: {
    fontSize: 11.5,
    fontWeight: '500',
    letterSpacing: 0.1,
  },
});
