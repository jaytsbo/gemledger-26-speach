import React, { useCallback } from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { Settings } from 'lucide-react-native';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useAppTheme } from '@/theme/ThemeContext';

export interface SettingsGearButtonProps {
  style?: StyleProp<ViewStyle>;
}

export function SettingsGearButton({ style }: SettingsGearButtonProps): JSX.Element {
  const router = useRouter();
  const { colors, radius, borderWidth } = useAppTheme();

  const handlePress = useCallback(() => {
    console.log('[SettingsGearButton/press] Navigate - /settings');
    router.push('/settings');
  }, [router]);

  return (
    <SpringPressable
      onPress={handlePress}
      hitSlop={4}
      pressedScale={0.93}
      haptic="selection"
      accessibilityRole="button"
      accessibilityLabel="系統設定"
      style={[
        styles.button,
        {
          backgroundColor: colors.surface,
          borderColor: colors.cardBorder,
          borderRadius: radius.md,
          borderWidth,
        },
        style,
      ]}
    >
      <Settings size={17} color={colors.textSecondary} />
    </SpringPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
