export interface WidgetSafeToSpendPayload {
  dailyAllowance: number;
  remainingBudget: number;
  daysRemaining: number;
  currency: string;
  hasBudget: boolean;
  updatedAt: string;
}

export interface WidgetBridgeNativeModule {
  updateSafeToSpend?: (json: string) => void;
}

function resolveAndroidBridge(): WidgetBridgeNativeModule | null {
  try {
    // Lazy require keeps Node test environments (tsx --test) free of React Native Flow syntax.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as {
      Platform?: { OS?: string };
      NativeModules?: { GemLedgerWidgetBridge?: WidgetBridgeNativeModule };
    };
    if (rn.Platform?.OS !== 'android') {
      return null;
    }
    return rn.NativeModules?.GemLedgerWidgetBridge ?? null;
  } catch {
    return null;
  }
}

export function syncSafeToSpendWidget(
  payload: WidgetSafeToSpendPayload,
  bridgeOverride?: WidgetBridgeNativeModule,
): boolean {
  const bridge = bridgeOverride ?? resolveAndroidBridge();
  if (!bridge || typeof bridge.updateSafeToSpend !== 'function') {
    console.log(
      '[widgetBridge/syncSafeToSpendWidget] Skip - Native bridge unavailable',
    );
    return false;
  }

  try {
    const serialized = JSON.stringify(payload);
    bridge.updateSafeToSpend(serialized);
    console.log(
      `[widgetBridge/syncSafeToSpendWidget] Synced - hasBudget=${payload.hasBudget}, daily=${payload.dailyAllowance}, remaining=${payload.remainingBudget}, currency=${payload.currency}`,
    );
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[widgetBridge/syncSafeToSpendWidget] Error -', msg);
    return false;
  }
}
