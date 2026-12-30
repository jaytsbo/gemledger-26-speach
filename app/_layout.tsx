import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BudgetAlertToast } from '@/components/budget/BudgetAlertToast';
import { useLedgerStore } from '@/store/useLedgerStore';
import { ThemeProvider, useAppTheme } from '@/theme/ThemeContext';

function RootNavigator() {
  const initialize = useLedgerStore((state) => state.initialize);
  const { isDark, colors } = useAppTheme();

  useEffect(() => {
    let active = true;
    console.log('[RootLayout/mount] Initialize - Calling useLedgerStore().initialize()');
    initialize()
      .then(() => {
        if (!active) return;
        console.log('[RootLayout/mount] RecurringBootCheck - Calling processDueRecurringRules()');
        useLedgerStore
          .getState()
          .processDueRecurringRules()
          .then((res) => {
            console.log(
              `[RootLayout/mount] RecurringBootDone - autoPosted=${res.autoPosted}, drafted=${res.drafted}`,
            );
          })
          .catch((err) => {
            console.warn('[RootLayout/mount] RecurringBootFailed -', err);
          });
      })
      .catch((err) => {
        console.warn('[RootLayout/mount] InitializeFailed -', err);
      });
    return () => {
      active = false;
    };
  }, [initialize]);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="quick-add"
          options={{
            presentation: 'modal',
            headerShown: false,
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen
          name="settings"
          options={{
            headerShown: false,
            animation: 'slide_from_right',
          }}
        />
        <Stack.Screen
          name="recurring"
          options={{
            headerShown: false,
            animation: 'slide_from_right',
          }}
        />
      </Stack>
      <BudgetAlertToast />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <RootNavigator />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
