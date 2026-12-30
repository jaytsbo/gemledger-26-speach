import { CheckCircle2, Undo2 } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppTheme } from '../../theme/ThemeContext';
import { AUTO_COMMIT_UNDO_DURATION_MS } from '../../utils/aiAutoCommit';
import { formatMoney } from '../../utils/currency';
import { HudReticle, MONO_FONT } from '../ui/HudReticle';
import { SpringPressable } from '../ui/SpringPressable';

export interface AutoCommitUndoBarProps {
  visible: boolean;
  itemName: string;
  amount: number;
  currency: string;
  triggerKey: number;
  durationMs?: number;
  isUndoing?: boolean;
  onUndo: () => void;
}

export const AutoCommitUndoBar = React.memo(function AutoCommitUndoBar({
  visible,
  itemName,
  amount,
  currency,
  triggerKey,
  durationMs = AUTO_COMMIT_UNDO_DURATION_MS,
  isUndoing = false,
  onUndo,
}: AutoCommitUndoBarProps): JSX.Element | null {
  const {
    colors,
    isDark,
    isFintech,
    isCyberpunk,
    isChiikawa,
    showHudReticle,
    borderWidth,
    radius,
  } = useAppTheme();
  const [reduceMotion, setReduceMotion] = useState(false);
  const progressAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let active = true;

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        setReduceMotion(mediaQuery.matches);
        const onChange = (event: MediaQueryListEvent) => {
          if (active) setReduceMotion(event.matches);
        };
        if (typeof mediaQuery.addEventListener === 'function') {
          mediaQuery.addEventListener('change', onChange);
          return () => {
            active = false;
            mediaQuery.removeEventListener('change', onChange);
          };
        }
        return () => {
          active = false;
        };
      }
      return;
    }

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(enabled);
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      if (active) setReduceMotion(enabled);
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    progressAnim.setValue(1);

    if (reduceMotion) {
      return;
    }

    const anim = Animated.timing(progressAnim, {
      toValue: 0,
      duration: durationMs,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.start();

    return () => {
      anim.stop();
    };
  }, [durationMs, progressAnim, reduceMotion, triggerKey, visible]);

  if (!visible) return null;

  const formattedAmount = formatMoney(amount, currency);
  const accentColor = isCyberpunk ? colors.primary : isChiikawa ? colors.primary : colors.income;
  const barBorderColor = isChiikawa
    ? colors.bubbleBorder
    : isFintech
      ? colors.border
      : colors.primary;
  const barBg = isChiikawa ? colors.bubbleBg : colors.card;
  const undoBtnBg = isFintech ? colors.surfaceElevated : colors.primaryBg;
  const undoBtnBorder = isFintech ? colors.border : colors.primary;
  const undoBtnText = isFintech ? colors.text : colors.primary;
  const useSansLabels = isChiikawa || isFintech;

  const webLiveProps =
    Platform.OS === 'web'
      ? ({ 'aria-live': 'assertive', role: 'status' } as Record<string, string>)
      : undefined;

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={styles.wrapper} pointerEvents="box-none">
      <View
        accessibilityLiveRegion="assertive"
        {...webLiveProps}
        style={[
          styles.container,
          {
            backgroundColor: barBg,
            borderColor: barBorderColor,
            borderRadius: isChiikawa ? radius.card : radius.md,
            borderWidth,
            ...(isFintech
              ? {
                  shadowColor: colors.shadow,
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: isDark ? 0.34 : 0.12,
                  shadowRadius: 12,
                  elevation: 5,
                }
              : isChiikawa
                ? {
                    shadowColor: colors.shadow,
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: isDark ? 0.3 : 0.12,
                    shadowRadius: 10,
                    elevation: 4,
                  }
                : {
                    shadowColor: colors.primary,
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.25,
                    shadowRadius: 8,
                    elevation: 4,
                  }),
          },
        ]}
      >
        {showHudReticle ? <HudReticle variant="primary" /> : null}

        <View style={styles.contentRow}>
          <CheckCircle2 size={18} color={colors.income} />
          <View style={styles.infoCol}>
            <Text
              style={[
                styles.titleText,
                useSansLabels && styles.sansFont,
                { color: colors.text },
              ]}
              numberOfLines={1}
            >
              已自動入帳 · {itemName}
            </Text>
            <Text
              style={[
                styles.amountText,
                useSansLabels && styles.sansFont,
                { color: colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {formattedAmount}（5 秒內可撤銷）
            </Text>
          </View>

          <SpringPressable
            disabled={isUndoing}
            pressedScale={0.95}
            haptic="selection"
            onPress={onUndo}
            accessibilityRole="button"
            accessibilityLabel={`撤銷自動入帳 ${itemName} ${formattedAmount}`}
            style={[
              styles.undoBtn,
              {
                backgroundColor: undoBtnBg,
                borderColor: undoBtnBorder,
                borderRadius: isChiikawa ? 999 : radius.sm,
                borderWidth,
                opacity: isUndoing ? 0.65 : 1,
              },
            ]}
          >
            {isUndoing ? (
              <ActivityIndicator size="small" color={undoBtnText} />
            ) : (
              <>
                <Undo2 size={14} color={undoBtnText} />
                <Text
                  style={[
                    styles.undoBtnText,
                    useSansLabels && styles.sansFont,
                    { color: undoBtnText },
                  ]}
                >
                  撤銷 Undo
                </Text>
              </>
            )}
          </SpringPressable>
        </View>

        <View
          style={[
            styles.progressTrack,
            { backgroundColor: colors.divider },
          ]}
        >
          <Animated.View
            style={[
              styles.progressFill,
              {
                backgroundColor: accentColor,
                width: progressWidth,
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 14,
    paddingBottom: 8,
    paddingTop: 4,
  },
  container: {
    position: 'relative',
    overflow: 'hidden',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  infoCol: {
    flex: 1,
    gap: 2,
  },
  titleText: {
    fontSize: 13,
    fontWeight: '800',
    fontFamily: MONO_FONT,
  },
  amountText: {
    fontSize: 11.5,
    fontWeight: '600',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  undoBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  undoBtnText: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: MONO_FONT,
  },
  progressTrack: {
    height: 3,
    width: '100%',
  },
  progressFill: {
    height: '100%',
  },
  sansFont: {
    fontFamily: undefined,
  },
});
