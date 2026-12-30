import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppTheme } from '../../theme/ThemeContext';
import { HudReticle, MONO_FONT } from '../ui/HudReticle';

export interface AiSkeletonDraftCardProps {
  statusText?: string;
}

export const AiSkeletonDraftCard = React.memo(function AiSkeletonDraftCard({
  statusText = 'AI 智慧解析中...',
}: AiSkeletonDraftCardProps): JSX.Element {
  const { colors, isDark, isFintech, isChiikawa, showHudReticle, borderWidth, radius } =
    useAppTheme();
  const [reduceMotion, setReduceMotion] = useState(false);
  const pulseAnim = useRef(new Animated.Value(0.75)).current;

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
    if (reduceMotion) {
      pulseAnim.setValue(0.72);
      return;
    }

    const useNative = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.42,
          duration: 750,
          useNativeDriver: useNative,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.9,
          duration: 750,
          useNativeDriver: useNative,
        }),
      ]),
    );
    loop.start();

    return () => {
      loop.stop();
    };
  }, [pulseAnim, reduceMotion]);

  const cardBorderColor = isChiikawa
    ? colors.bubbleBorder
    : isFintech
      ? colors.border
      : colors.accent;

  const skeletonFill = isDark ? colors.surfaceElevated : colors.chipBg;
  const statusColor = isFintech ? colors.primary : colors.accent;
  const webBusyProps =
    Platform.OS === 'web'
      ? ({ 'aria-busy': true } as { 'aria-busy': boolean })
      : undefined;

  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityState={{ busy: true }}
      accessibilityLabel={statusText}
      {...webBusyProps}
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: cardBorderColor,
          borderRadius: radius.card,
          borderWidth,
          ...(isChiikawa
            ? {
                shadowColor: colors.shadow,
                shadowOffset: { width: 0, height: 5 },
                shadowOpacity: isDark ? 0.3 : 0.1,
                shadowRadius: 12,
                elevation: 3,
              }
            : isFintech
              ? {
                  shadowColor: colors.shadow,
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: isDark ? 0.24 : 0.06,
                  shadowRadius: 8,
                  elevation: 2,
                }
              : null),
        },
      ]}
    >
      {showHudReticle ? <HudReticle variant="accent" /> : null}

      {/* Status Row */}
      <View style={styles.statusRow}>
        <View style={styles.statusLeft}>
          <ActivityIndicator size="small" color={statusColor} />
          <Text
            style={[
              styles.statusText,
              (isChiikawa || isFintech) && styles.sansFont,
              { color: colors.textSecondary },
            ]}
          >
            {statusText}
          </Text>
        </View>
        {!isFintech ? (
          <Animated.View
            style={[
              styles.skeletonBlock,
              styles.badgeStub,
              {
                backgroundColor: skeletonFill,
                borderRadius: isChiikawa ? 999 : radius.sm,
                opacity: pulseAnim,
              },
            ]}
          />
        ) : null}
      </View>

      {/* Main Summary Placeholder */}
      <View style={styles.summaryRow}>
        <View style={styles.titleBlock}>
          <Animated.View
            style={[
              styles.skeletonBlock,
              styles.titleBar,
              {
                backgroundColor: skeletonFill,
                borderRadius: radius.sm,
                opacity: pulseAnim,
              },
            ]}
          />
          <View style={styles.pillsRow}>
            <Animated.View
              style={[
                styles.skeletonBlock,
                styles.pillShort,
                {
                  backgroundColor: skeletonFill,
                  borderRadius: isChiikawa ? 999 : radius.sm,
                  opacity: pulseAnim,
                },
              ]}
            />
            <Animated.View
              style={[
                styles.skeletonBlock,
                styles.pillMedium,
                {
                  backgroundColor: skeletonFill,
                  borderRadius: isChiikawa ? 999 : radius.sm,
                  opacity: pulseAnim,
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.amountBlock}>
          <Animated.View
            style={[
              styles.skeletonBlock,
              styles.amountBar,
              {
                backgroundColor: skeletonFill,
                borderRadius: radius.sm,
                opacity: pulseAnim,
              },
            ]}
          />
          <Animated.View
            style={[
              styles.skeletonBlock,
              styles.currencyBar,
              {
                backgroundColor: skeletonFill,
                borderRadius: radius.sm,
                opacity: pulseAnim,
              },
            ]}
          />
        </View>
      </View>

      {/* Meta Divider Placeholder */}
      <View style={[styles.metaRow, { borderTopColor: colors.divider }]}>
        <Animated.View
          style={[
            styles.skeletonBlock,
            styles.metaDateBar,
            {
              backgroundColor: skeletonFill,
              borderRadius: radius.sm,
              opacity: pulseAnim,
            },
          ]}
        />
        <Animated.View
          style={[
            styles.skeletonBlock,
            styles.metaTimeBar,
            {
              backgroundColor: skeletonFill,
              borderRadius: radius.sm,
              opacity: pulseAnim,
            },
          ]}
        />
      </View>

      {/* Action Footer Placeholder */}
      <View style={styles.actionsRow}>
        <Animated.View
          style={[
            styles.skeletonBlock,
            styles.editBtnStub,
            {
              backgroundColor: skeletonFill,
              borderRadius: radius.sm,
              opacity: pulseAnim,
            },
          ]}
        />
        <Animated.View
          style={[
            styles.skeletonBlock,
            styles.confirmBtnStub,
            {
              backgroundColor: skeletonFill,
              borderRadius: radius.sm,
              opacity: pulseAnim,
            },
          ]}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    width: '100%',
    minHeight: 164,
    padding: 14,
    gap: 10,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  badgeStub: {
    width: 84,
    height: 18,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  titleBlock: {
    flex: 1,
    gap: 8,
  },
  titleBar: {
    width: '72%',
    height: 18,
  },
  pillsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  pillShort: {
    width: 52,
    height: 22,
  },
  pillMedium: {
    width: 68,
    height: 22,
  },
  amountBlock: {
    alignItems: 'flex-end',
    gap: 6,
  },
  amountBar: {
    width: 86,
    height: 20,
  },
  currencyBar: {
    width: 36,
    height: 12,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  metaDateBar: {
    width: 84,
    height: 13,
  },
  metaTimeBar: {
    width: 48,
    height: 13,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  editBtnStub: {
    width: 78,
    height: 40,
  },
  confirmBtnStub: {
    flex: 1,
    height: 40,
  },
  skeletonBlock: {
    overflow: 'hidden',
  },
  sansFont: {
    fontFamily: undefined,
  },
});
