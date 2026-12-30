import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Href, useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChiikawaCharacterSprite } from '@/components/chiikawa/ChiikawaCharacterSprite';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { useLedgerStore } from '@/store/useLedgerStore';
import { HUD_RADIUS_LG } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { isMascotVisible } from '@/utils/chiikawaCompanion';
import { formatMoney } from '@/utils/currency';

const AUTO_DISMISS_MS = 4500;
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export function BudgetAlertToast(): JSX.Element | null {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark, isChiikawa, radius } = useAppTheme();

  const budgetToast = useLedgerStore((s) => s.budgetToast);
  const dismissBudgetToast = useLedgerStore((s) => s.dismissBudgetToast);
  const companion = useLedgerStore((s) => s.settings.chiikawaCompanion);

  const translateY = useRef(new Animated.Value(-28)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (!budgetToast) {
      return;
    }

    console.log(
      `[BudgetAlertToast/show] Display - id=${budgetToast.id}, category=${budgetToast.category}, status=${budgetToast.status}, pct=${Math.round(budgetToast.percentage)}%`,
    );

    translateY.setValue(-28);
    opacity.setValue(0);

    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        tension: 240,
        friction: 22,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();

    const activeId = budgetToast.id;
    timerRef.current = setTimeout(() => {
      console.log(`[BudgetAlertToast/autoDismiss] Dismiss - id=${activeId}`);
      dismissBudgetToast();
      timerRef.current = null;
    }, AUTO_DISMISS_MS);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      translateY.stopAnimation();
      opacity.stopAnimation();
    };
  }, [budgetToast, dismissBudgetToast, opacity, translateY]);

  const handlePressBanner = useCallback(() => {
    if (!budgetToast) return;
    console.log(
      `[BudgetAlertToast/press] Navigate - /(tabs)/budget (category=${budgetToast.category})`,
    );
    dismissBudgetToast();
    router.navigate('/(tabs)/budget' as Href);
  }, [budgetToast, dismissBudgetToast, router]);

  const handleClose = useCallback(() => {
    if (!budgetToast) return;
    console.log(`[BudgetAlertToast/close] Dismiss - id=${budgetToast.id}`);
    dismissBudgetToast();
  }, [budgetToast, dismissBudgetToast]);

  if (!budgetToast) {
    return null;
  }

  const isOver = budgetToast.status === 'over';
  const accentColor = isOver ? colors.expense : colors.warning;
  const pct = Math.round(budgetToast.percentage);
  const titleText = isOver
    ? `「${budgetToast.category}」本月預算已超支 ${pct}%`
    : `「${budgetToast.category}」預算達 ${pct}% 警戒線`;

  const deltaAmount = isOver
    ? Math.max(0, budgetToast.spent - budgetToast.limit)
    : Math.max(0, budgetToast.limit - budgetToast.spent);
  const deltaText = isOver
    ? `超支 ${formatMoney(deltaAmount, budgetToast.currency)}`
    : `剩餘 ${formatMoney(deltaAmount, budgetToast.currency)}`;
  const detailText = budgetToast.triggerTxName
    ? `${budgetToast.triggerTxName} · ${deltaText}`
    : `${deltaText}（${formatMoney(budgetToast.spent, budgetToast.currency)} / ${formatMoney(budgetToast.limit, budgetToast.currency)}）`;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { top: insets.top + 8 }]}
    >
      <Animated.View
        style={[
          styles.animatedWrap,
          {
            opacity,
            transform: [{ translateY }],
          },
        ]}
      >
        <View
          style={[
            styles.banner,
            {
              backgroundColor: colors.modalBg,
              borderColor: accentColor,
              borderRadius: isChiikawa ? radius.card : HUD_RADIUS_LG,
              borderWidth: isChiikawa ? 1.5 : 1,
              shadowColor: isChiikawa ? colors.shadow : accentColor,
              shadowOpacity: isChiikawa ? (isDark ? 0.34 : 0.14) : 0.28,
            },
          ]}
        >
          <HudReticle color={accentColor} size={8} />
          <Pressable
            onPress={handlePressBanner}
            accessibilityRole="button"
            accessibilityLabel={`${titleText}，點擊前往月度預算`}
            style={({ pressed }) => [
              styles.bannerBody,
              pressed && { opacity: 0.82 },
            ]}
          >
            {isChiikawa && isMascotVisible(companion?.character) ? (
              <ChiikawaCharacterSprite
                character={companion.character}
                mood={isOver ? 'crying' : 'worried'}
                size={36}
                showOverlayBadge={false}
              />
            ) : (
              <View
                style={[
                  styles.glowDot,
                  {
                    backgroundColor: accentColor,
                    shadowColor: accentColor,
                    shadowOpacity: isChiikawa ? 0 : 0.9,
                  },
                ]}
              />
            )}
            <View style={styles.textCol}>
              <Text
                style={[styles.title, { color: colors.text }]}
                numberOfLines={1}
              >
                {titleText}
              </Text>
              <Text
                style={[styles.detail, { color: colors.textSecondary }]}
                numberOfLines={2}
              >
                {detailText}
              </Text>
            </View>
          </Pressable>
          <Pressable
            onPress={handleClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="關閉預算提醒"
            style={({ pressed }) => [
              styles.closeBtn,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.cardBorder,
                borderRadius: isChiikawa ? 999 : 6,
              },
              pressed && { opacity: 0.7 },
            ]}
          >
            <X size={14} color={colors.textMuted} />
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center',
  },
  animatedWrap: {
    width: '100%',
    maxWidth: 520,
  },
  banner: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: HUD_RADIUS_LG,
    borderWidth: 1,
    paddingVertical: 11,
    paddingLeft: 14,
    paddingRight: 10,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 14,
  },
  bannerBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  glowDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  textCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  detail: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    lineHeight: 15,
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
