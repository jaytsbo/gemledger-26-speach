import { useContext, useEffect, useState } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import { NavigationContext } from '@react-navigation/native';

interface WebDocumentLike {
  visibilityState?: string;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

function getWebDocument(): WebDocumentLike | undefined {
  return (globalThis as unknown as { document?: WebDocumentLike }).document;
}

function readInitialAppActive(): boolean {
  if (Platform.OS === 'web') {
    const doc = getWebDocument();
    return doc ? doc.visibilityState !== 'hidden' : true;
  }
  return AppState.currentState === 'active';
}

/**
 * Returns `true` only when the current screen is focused (inside a React Navigation
 * navigator, defaulting to `true` if rendered outside one) AND the application is
 * active / visible (foreground on native, non-hidden tab on web).
 */
export function useScreenActive(): boolean {
  const navigation = useContext(NavigationContext);
  const [isFocused, setIsFocused] = useState<boolean>(() =>
    navigation ? navigation.isFocused() : true,
  );
  const [isAppActive, setIsAppActive] = useState<boolean>(readInitialAppActive);

  useEffect(() => {
    if (!navigation) {
      setIsFocused(true);
      return;
    }

    setIsFocused(navigation.isFocused());

    const unsubscribeFocus = navigation.addListener('focus', () => {
      setIsFocused(true);
    });
    const unsubscribeBlur = navigation.addListener('blur', () => {
      setIsFocused(false);
    });

    return () => {
      unsubscribeFocus();
      unsubscribeBlur();
    };
  }, [navigation]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      const doc = getWebDocument();
      if (!doc || typeof doc.addEventListener !== 'function') {
        setIsAppActive(true);
        return;
      }

      const handleVisibilityChange = () => {
        setIsAppActive(doc.visibilityState !== 'hidden');
      };

      handleVisibilityChange();
      doc.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
        doc.removeEventListener?.('visibilitychange', handleVisibilityChange);
      };
    }

    setIsAppActive(AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      setIsAppActive(nextState === 'active');
    });

    return () => {
      subscription.remove();
    };
  }, []);

  return isFocused && isAppActive;
}
