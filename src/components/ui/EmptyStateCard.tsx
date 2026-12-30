import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useAppTheme } from '../../theme/ThemeContext';
import { HudReticle, MONO_FONT } from './HudReticle';
import { SpringPressable } from './SpringPressable';

export interface EmptyStateAction {
  label: string;
  onPress: () => void;
  loading?: boolean;
  accessibilityLabel?: string;
}

export interface EmptyStateCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  primaryAction: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  style?: StyleProp<ViewStyle>;
}

export function EmptyStateCard({
  icon,
  title,
  description,
  primaryAction,
  secondaryAction,
  style,
}: EmptyStateCardProps): JSX.Element {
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

  const cardShadow: ViewStyle = isChiikawa
    ? {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: isDark ? 0.3 : 0.09,
        shadowRadius: 14,
        elevation: 3,
      }
    : isCyberpunk
      ? {
          shadowColor: colors.primary,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: isDark ? 0.24 : 0.1,
          shadowRadius: 14,
          elevation: 4,
        }
      : {
          shadowColor: colors.shadow,
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: isDark ? 0.22 : 0.05,
          shadowRadius: 10,
          elevation: 2,
        };

  const primaryDisabled = Boolean(primaryAction.loading);
  const secondaryDisabled = Boolean(secondaryAction?.loading);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: isCyberpunk && isDark ? colors.primaryGlow : colors.cardBorder,
          borderWidth,
          borderRadius: radius.card,
        },
        cardShadow,
        style,
      ]}
    >
      {showHudReticle ? <HudReticle variant="primary" /> : null}

      <View
        style={[
          styles.iconWrap,
          {
            backgroundColor: colors.primaryBg,
            borderColor: colors.primaryGlow,
            borderWidth,
            borderRadius: isChiikawa ? 999 : radius.lg,
          },
        ]}
      >
        {icon}
      </View>

      <Text
        accessibilityRole="header"
        style={[
          styles.title,
          {
            color: colors.text,
            fontFamily: isFintech ? undefined : MONO_FONT,
          },
        ]}
      >
        {title}
      </Text>

      <Text style={[styles.description, { color: colors.textSecondary }]}>
        {description}
      </Text>

      <View style={styles.actionsWrap}>
        <SpringPressable
          onPress={primaryAction.onPress}
          disabled={primaryDisabled}
          pressedScale={0.97}
          haptic="light"
          accessibilityRole="button"
          accessibilityLabel={primaryAction.accessibilityLabel ?? primaryAction.label}
          accessibilityState={{
            disabled: primaryDisabled,
            busy: Boolean(primaryAction.loading),
          }}
          style={[
            styles.primaryBtn,
            {
              backgroundColor: colors.primary,
              borderRadius: radius.md,
              opacity: primaryDisabled ? 0.72 : 1,
            },
          ]}
        >
          {primaryAction.loading ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : null}
          <Text
            style={[
              styles.primaryBtnText,
              {
                color: colors.onPrimary,
                fontFamily: isFintech ? undefined : MONO_FONT,
              },
            ]}
          >
            {primaryAction.label}
          </Text>
        </SpringPressable>

        {secondaryAction ? (
          <SpringPressable
            onPress={secondaryAction.onPress}
            disabled={secondaryDisabled}
            pressedScale={0.97}
            haptic="selection"
            accessibilityRole="button"
            accessibilityLabel={secondaryAction.accessibilityLabel ?? secondaryAction.label}
            accessibilityState={{
              disabled: secondaryDisabled,
              busy: Boolean(secondaryAction.loading),
            }}
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radius.md,
                opacity: secondaryDisabled ? 0.72 : 1,
              },
            ]}
          >
            {secondaryAction.loading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : null}
            <Text
              style={[
                styles.secondaryBtnText,
                {
                  color: colors.text,
                  fontFamily: isFintech ? undefined : MONO_FONT,
                },
              ]}
            >
              {secondaryAction.label}
            </Text>
          </SpringPressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    overflow: 'hidden',
    paddingHorizontal: 24,
    paddingVertical: 32,
    alignItems: 'center',
    gap: 12,
  },
  iconWrap: {
    minWidth: 56,
    minHeight: 56,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 320,
  },
  actionsWrap: {
    width: '100%',
    maxWidth: 300,
    marginTop: 8,
    gap: 10,
  },
  primaryBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  secondaryBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
});
