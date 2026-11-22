import React, { useEffect, useRef, useState } from 'react';
import { StyleProp, Text, TextStyle } from 'react-native';
import { formatMoney } from '../../utils/currency';

export interface AnimatedMoneyTextProps {
  value: number;
  currency: string;
  durationMs?: number;
  showSign?: boolean;
  prefix?: string;
  useCurrencySymbol?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
}

export const AnimatedMoneyText = React.memo(function AnimatedMoneyText({
  value,
  currency,
  durationMs = 480,
  showSign = false,
  prefix,
  useCurrencySymbol = true,
  style,
  numberOfLines,
  adjustsFontSizeToFit,
}: AnimatedMoneyTextProps): JSX.Element {
  const safeTarget = Number.isFinite(value) ? value : 0;
  const [displayValue, setDisplayValue] = useState<number>(safeTarget);
  const currentRef = useRef<number>(0);

  useEffect(() => {
    const startVal = currentRef.current;
    const endVal = safeTarget;

    if (startVal === endVal || durationMs <= 0 || typeof requestAnimationFrame !== 'function') {
      currentRef.current = endVal;
      setDisplayValue(endVal);
      return;
    }

    let rafId: number | null = null;
    const startTime = Date.now();

    const step = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = startVal + (endVal - startVal) * eased;

      if (progress < 1) {
        currentRef.current = nextVal;
        setDisplayValue(nextVal);
        rafId = requestAnimationFrame(step);
      } else {
        currentRef.current = endVal;
        setDisplayValue(endVal);
      }
    };

    rafId = requestAnimationFrame(step);

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
    };
  }, [safeTarget, durationMs]);

  const formatted = formatMoney(displayValue, currency, useCurrencySymbol);
  const resolvedPrefix =
    prefix !== undefined
      ? prefix
      : showSign && safeTarget >= 0 && !formatted.startsWith('-')
        ? '+'
        : '';

  return (
    <Text
      style={style}
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={adjustsFontSizeToFit}
    >
      {resolvedPrefix}
      {formatted}
    </Text>
  );
});

AnimatedMoneyText.displayName = 'AnimatedMoneyText';
