import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useScreenActive } from '../../hooks/useScreenActive';
import { useLedgerStore } from '../../store/useLedgerStore';
import { useAppTheme } from '../../theme/ThemeContext';
import type { ChiikawaMood, ChiikawaSnackId } from '../../types/ledger';
import { computeMonthlyBudgetSummary } from '../../utils/budget';
import {
  CHIIKAWA_CHARACTERS,
  CHIIKAWA_SNACKS,
  getIntimacyLevel,
  isMascotVisible,
  pickRandomLine,
  resolveCompanionContextMood,
  sanitizeChiikawaCompanion,
} from '../../utils/chiikawaCompanion';
import { getLocalDateStr } from '../../utils/dateTime';
import { ChiikawaCharacterSprite } from './ChiikawaCharacterSprite';

const SNACK_ORDER: readonly ChiikawaSnackId[] = ['pudding', 'ramen', 'mega_pudding'];
const RAPID_TAP_WINDOW_MS = 900;
const RAPID_TAP_THRESHOLD = 3;
const JUST_LOGGED_WINDOW_MS = 8000;

export interface ChiikawaHeroCompanionProps {
  netCashflow: number;
  renderNetWorthLeft: (starsBadge: React.ReactNode) => React.ReactNode;
}

export function ChiikawaHeroCompanion({
  netCashflow,
  renderNetWorthLeft,
}: ChiikawaHeroCompanionProps): JSX.Element | null {
  const { colors, isDark, radius } = useAppTheme();
  const isActive = useScreenActive();
  const router = useRouter();

  const settings = useLedgerStore((s) => s.settings);
  const transactions = useLedgerStore((s) => s.transactions);
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const exchangeRates = useLedgerStore((s) => s.exchangeRates);
  const lastBookkeepCelebration = useLedgerStore((s) => s.lastBookkeepCelebration);
  const feedChiikawaSnack = useLedgerStore((s) => s.feedChiikawaSnack);
  const recordChiikawaPet = useLedgerStore((s) => s.recordChiikawaPet);

  const companion = useMemo(
    () => sanitizeChiikawaCompanion(settings.chiikawaCompanion),
    [settings.chiikawaCompanion],
  );
  const level = useMemo(() => getIntimacyLevel(companion.intimacyExp), [companion.intimacyExp]);
  const currentYearMonth = getLocalDateStr().slice(0, 7);

  const budgetSummary = useMemo(
    () =>
      computeMonthlyBudgetSummary({
        transactions,
        categories: settings.categories,
        budgetConfig: settings.budgetConfig,
        yearMonth: currentYearMonth,
        baseCurrency,
        exchangeRates,
      }),
    [
      transactions,
      settings.categories,
      settings.budgetConfig,
      currentYearMonth,
      baseCurrency,
      exchangeRates,
    ],
  );

  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [feedDrawerOpen, setFeedDrawerOpen] = useState(false);
  const [tempMood, setTempMood] = useState<ChiikawaMood | null>(null);
  const [tempLine, setTempLine] = useState<string | null>(null);
  const [floatingText, setFloatingText] = useState<string | null>(null);
  const [isFeeding, setIsFeeding] = useState(false);

  const tempMoodTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const celebrationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimestampsRef = useRef<number[]>([]);
  const lastCelebrationAtRef = useRef<number | null>(null);
  const feedingRef = useRef(false);

  const breatheAnim = useRef(new Animated.Value(0)).current;
  const actionTranslateY = useRef(new Animated.Value(0)).current;
  const actionTranslateX = useRef(new Animated.Value(0)).current;
  const actionScaleX = useRef(new Animated.Value(1)).current;
  const actionScaleY = useRef(new Animated.Value(1)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;

  const useNative = Platform.OS !== 'web';

  const contextResult = useMemo(
    () =>
      resolveCompanionContextMood({
        budgetStatus: budgetSummary.hasAnyBudget ? budgetSummary.totalStatus : null,
        netCashflow,
        justLoggedAt: lastBookkeepCelebration?.at ?? null,
        nowMs: nowTick,
      }),
    [budgetSummary.hasAnyBudget, budgetSummary.totalStatus, netCashflow, lastBookkeepCelebration?.at, nowTick],
  );

  // Re-evaluate context once the 8s just-logged celebration window expires
  useEffect(() => {
    if (celebrationTimerRef.current) {
      clearTimeout(celebrationTimerRef.current);
      celebrationTimerRef.current = null;
    }
    const loggedAt = lastBookkeepCelebration?.at;
    if (!loggedAt) return;
    const elapsed = Date.now() - loggedAt;
    if (elapsed >= 0 && elapsed <= JUST_LOGGED_WINDOW_MS) {
      setNowTick(Date.now());
      const remaining = Math.max(100, JUST_LOGGED_WINDOW_MS - elapsed + 120);
      celebrationTimerRef.current = setTimeout(() => {
        celebrationTimerRef.current = null;
        setNowTick(Date.now());
      }, remaining);
    }
    return () => {
      if (celebrationTimerRef.current) {
        clearTimeout(celebrationTimerRef.current);
        celebrationTimerRef.current = null;
      }
    };
  }, [lastBookkeepCelebration?.at]);

  // Reset transient reaction when active mascot changes
  useEffect(() => {
    if (tempMoodTimerRef.current) {
      clearTimeout(tempMoodTimerRef.current);
      tempMoodTimerRef.current = null;
    }
    tapTimestampsRef.current = [];
    setTempMood(null);
    setTempLine(null);
    setFloatingText(null);
  }, [companion.character]);

  // Gentle breathing idle loop (paused when screen/app inactive)
  useEffect(() => {
    if (!isActive || !isMascotVisible(companion.character)) {
      breatheAnim.stopAnimation();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breatheAnim, {
          toValue: 1,
          duration: 1650,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(breatheAnim, {
          toValue: 0,
          duration: 1650,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [breatheAnim, companion.character, isActive, useNative]);

  // Clear all timers and animations on unmount
  useEffect(() => {
    return () => {
      if (tempMoodTimerRef.current) {
        clearTimeout(tempMoodTimerRef.current);
        tempMoodTimerRef.current = null;
      }
      if (celebrationTimerRef.current) {
        clearTimeout(celebrationTimerRef.current);
        celebrationTimerRef.current = null;
      }
      breatheAnim.stopAnimation();
      actionTranslateX.stopAnimation();
      actionTranslateY.stopAnimation();
      actionScaleX.stopAnimation();
      actionScaleY.stopAnimation();
      floatAnim.stopAnimation();
    };
  }, [
    actionScaleX,
    actionScaleY,
    actionTranslateX,
    actionTranslateY,
    breatheAnim,
    floatAnim,
  ]);

  const showFloating = useCallback(
    (label: string) => {
      setFloatingText(label);
      floatAnim.stopAnimation();
      floatAnim.setValue(0);
      Animated.timing(floatAnim, {
        toValue: 1,
        duration: 1150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: useNative,
      }).start(({ finished }) => {
        if (finished) {
          setFloatingText((prev) => (prev === label ? null : prev));
        }
      });
    },
    [floatAnim, useNative],
  );

  const triggerTempReaction = useCallback((mood: ChiikawaMood, line: string, durationMs: number) => {
    if (tempMoodTimerRef.current) {
      clearTimeout(tempMoodTimerRef.current);
    }
    setTempMood(mood);
    setTempLine(line);
    tempMoodTimerRef.current = setTimeout(() => {
      tempMoodTimerRef.current = null;
      setTempMood(null);
      setTempLine(null);
    }, durationMs);
  }, []);

  const playJumpAnimation = useCallback(() => {
    actionTranslateY.stopAnimation();
    actionScaleX.stopAnimation();
    actionScaleY.stopAnimation();
    actionTranslateY.setValue(0);
    actionScaleX.setValue(1);
    actionScaleY.setValue(1);
    Animated.sequence([
      Animated.parallel([
        Animated.timing(actionTranslateY, {
          toValue: -12,
          duration: 130,
          easing: Easing.out(Easing.quad),
          useNativeDriver: useNative,
        }),
        Animated.timing(actionScaleY, {
          toValue: 1.07,
          duration: 130,
          useNativeDriver: useNative,
        }),
        Animated.timing(actionScaleX, {
          toValue: 0.94,
          duration: 130,
          useNativeDriver: useNative,
        }),
      ]),
      Animated.parallel([
        Animated.spring(actionTranslateY, {
          toValue: 0,
          friction: 5,
          tension: 120,
          useNativeDriver: useNative,
        }),
        Animated.spring(actionScaleY, {
          toValue: 1,
          friction: 5,
          tension: 120,
          useNativeDriver: useNative,
        }),
        Animated.spring(actionScaleX, {
          toValue: 1,
          friction: 5,
          tension: 120,
          useNativeDriver: useNative,
        }),
      ]),
    ]).start();
  }, [actionScaleX, actionScaleY, actionTranslateY, useNative]);

  const playShakeAnimation = useCallback(() => {
    actionTranslateX.stopAnimation();
    actionTranslateX.setValue(0);
    Animated.sequence([
      Animated.timing(actionTranslateX, { toValue: -6, duration: 55, useNativeDriver: useNative }),
      Animated.timing(actionTranslateX, { toValue: 6, duration: 55, useNativeDriver: useNative }),
      Animated.timing(actionTranslateX, { toValue: -5, duration: 55, useNativeDriver: useNative }),
      Animated.timing(actionTranslateX, { toValue: 5, duration: 55, useNativeDriver: useNative }),
      Animated.timing(actionTranslateX, { toValue: 0, duration: 60, useNativeDriver: useNative }),
    ]).start();
  }, [actionTranslateX, useNative]);

  const playPetSquishAnimation = useCallback(() => {
    actionScaleX.stopAnimation();
    actionScaleY.stopAnimation();
    actionScaleX.setValue(1);
    actionScaleY.setValue(1);
    Animated.sequence([
      Animated.parallel([
        Animated.timing(actionScaleX, { toValue: 1.12, duration: 120, useNativeDriver: useNative }),
        Animated.timing(actionScaleY, { toValue: 0.88, duration: 120, useNativeDriver: useNative }),
      ]),
      Animated.parallel([
        Animated.spring(actionScaleX, { toValue: 1, friction: 4, tension: 110, useNativeDriver: useNative }),
        Animated.spring(actionScaleY, { toValue: 1, friction: 4, tension: 110, useNativeDriver: useNative }),
      ]),
    ]).start();
  }, [actionScaleX, actionScaleY, useNative]);

  const playMunchAnimation = useCallback(() => {
    actionTranslateY.stopAnimation();
    actionScaleX.stopAnimation();
    actionScaleY.stopAnimation();
    actionTranslateY.setValue(0);
    actionScaleX.setValue(1);
    actionScaleY.setValue(1);
    Animated.sequence([
      Animated.parallel([
        Animated.timing(actionScaleX, { toValue: 1.09, duration: 110, useNativeDriver: useNative }),
        Animated.timing(actionScaleY, { toValue: 0.92, duration: 110, useNativeDriver: useNative }),
        Animated.timing(actionTranslateY, { toValue: 2, duration: 110, useNativeDriver: useNative }),
      ]),
      Animated.parallel([
        Animated.timing(actionScaleX, { toValue: 0.96, duration: 110, useNativeDriver: useNative }),
        Animated.timing(actionScaleY, { toValue: 1.06, duration: 110, useNativeDriver: useNative }),
        Animated.timing(actionTranslateY, { toValue: -5, duration: 110, useNativeDriver: useNative }),
      ]),
      Animated.parallel([
        Animated.timing(actionScaleX, { toValue: 1.06, duration: 100, useNativeDriver: useNative }),
        Animated.timing(actionScaleY, { toValue: 0.95, duration: 100, useNativeDriver: useNative }),
        Animated.timing(actionTranslateY, { toValue: 1, duration: 100, useNativeDriver: useNative }),
      ]),
      Animated.parallel([
        Animated.spring(actionScaleX, { toValue: 1, friction: 5, tension: 120, useNativeDriver: useNative }),
        Animated.spring(actionScaleY, { toValue: 1, friction: 5, tension: 120, useNativeDriver: useNative }),
        Animated.spring(actionTranslateY, { toValue: 0, friction: 5, tension: 120, useNativeDriver: useNative }),
      ]),
    ]).start();
  }, [actionScaleX, actionScaleY, actionTranslateY, useNative]);

  // Celebrate freshly logged transactions once per celebration timestamp
  useEffect(() => {
    const loggedAt = lastBookkeepCelebration?.at ?? null;
    if (!loggedAt || !isMascotVisible(companion.character)) return;
    if (lastCelebrationAtRef.current === loggedAt) return;
    if (Date.now() - loggedAt > JUST_LOGGED_WINDOW_MS) return;
    lastCelebrationAtRef.current = loggedAt;
    const bonus = lastBookkeepCelebration?.starsEarned ?? 1;
    playJumpAnimation();
    showFloating(`+${bonus} ★`);
    console.log(
      `[ChiikawaHeroCompanion/celebration] Triggered - Character:${companion.character}, StarsEarned:${bonus}`,
    );
  }, [
    companion.character,
    lastBookkeepCelebration?.at,
    lastBookkeepCelebration?.starsEarned,
    playJumpAnimation,
    showFloating,
  ]);

  const contextSpeechLine = useMemo(() => {
    if (!isMascotVisible(companion.character)) return '';
    const meta = CHIIKAWA_CHARACTERS[companion.character];
    const lines = meta.contextLines[contextResult.context];
    // Deterministic index based on character + context + transaction count so renders stay stable
    return pickRandomLine(lines, companion.totalFedCount + transactions.length);
  }, [companion.character, companion.totalFedCount, contextResult.context, transactions.length]);

  const handleStageTap = useCallback(() => {
    if (!isMascotVisible(companion.character)) return;
    const charId = companion.character;
    const meta = CHIIKAWA_CHARACTERS[charId];
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter((t) => now - t <= RAPID_TAP_WINDOW_MS);
    recent.push(now);
    tapTimestampsRef.current = recent;

    if (recent.length >= RAPID_TAP_THRESHOLD) {
      tapTimestampsRef.current = [];
      const line = pickRandomLine(meta.shyLines);
      playShakeAnimation();
      showFloating(charId === 'chiikawa' ? '😳' : '💦');
      triggerTempReaction('shy', line, 2200);
      console.log(`[ChiikawaHeroCompanion/handleStageTap] Shy - Character:${charId}, RapidTaps:${recent.length}`);
      return;
    }

    const line = pickRandomLine(meta.tapLines);
    playJumpAnimation();
    showFloating(charId === 'usagi' ? '⚡' : '💛');
    triggerTempReaction('happy', line, 2000);
    console.log(`[ChiikawaHeroCompanion/handleStageTap] Tap - Character:${charId}, CountInWindow:${recent.length}`);
  }, [companion.character, playJumpAnimation, playShakeAnimation, showFloating, triggerTempReaction]);

  const handleStageLongPress = useCallback(() => {
    if (!isMascotVisible(companion.character)) return;
    const charId = companion.character;
    const meta = CHIIKAWA_CHARACTERS[charId];
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const line = pickRandomLine(meta.petLines);
    playPetSquishAnimation();
    showFloating(charId === 'usagi' ? '✨' : '💕');
    triggerTempReaction('pet', line, 2400);
    console.log(`[ChiikawaHeroCompanion/handleStageLongPress] Pet - Character:${charId}`);
    void recordChiikawaPet().catch((err) => {
      console.warn(
        '[ChiikawaHeroCompanion/handleStageLongPress] PetPersistFailed -',
        err instanceof Error ? err.message : 'unknown',
      );
    });
  }, [companion.character, playPetSquishAnimation, recordChiikawaPet, showFloating, triggerTempReaction]);

  const handleFeedSnack = useCallback(
    async (snackId: ChiikawaSnackId) => {
      if (!isMascotVisible(companion.character) || feedingRef.current) return;
      const charId = companion.character;
      const meta = CHIIKAWA_CHARACTERS[charId];
      const snack = CHIIKAWA_SNACKS[snackId];
      feedingRef.current = true;
      setIsFeeding(true);
      try {
        const result = await feedChiikawaSnack(snackId);
        if (result.ok) {
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          }
          playMunchAnimation();
          showFloating(`${snack.emoji} +${result.expGain} EXP`);
          triggerTempReaction('eating', meta.eatLines[snackId], 2400);
          console.log(
            `[ChiikawaHeroCompanion/handleFeedSnack] Success - Snack:${snackId}, ExpGain:${result.expGain}, StarsLeft:${result.starsLeft}`,
          );
        } else {
          const missing = result.missingStars ?? Math.max(1, snack.cost - companion.stars);
          playShakeAnimation();
          showFloating('⭐');
          triggerTempReaction(
            'worried',
            `星星還差 ${missing} 顆～記一筆帳就能拿到星星囉！⭐`,
            2400,
          );
          console.log(
            `[ChiikawaHeroCompanion/handleFeedSnack] InsufficientStars - Snack:${snackId}, Missing:${missing}`,
          );
        }
      } catch (err) {
        console.warn(
          '[ChiikawaHeroCompanion/handleFeedSnack] Error -',
          err instanceof Error ? err.message : 'unknown',
        );
      } finally {
        feedingRef.current = false;
        setIsFeeding(false);
      }
    },
    [
      companion.character,
      companion.stars,
      feedChiikawaSnack,
      playMunchAnimation,
      playShakeAnimation,
      showFloating,
      triggerTempReaction,
    ],
  );

  const handleToggleDrawer = useCallback(() => {
    setFeedDrawerOpen((prev) => {
      const next = !prev;
      console.log(`[ChiikawaHeroCompanion/handleToggleDrawer] Toggle - Open:${next}`);
      return next;
    });
  }, []);

  const handleOpenSettings = useCallback(() => {
    console.log('[ChiikawaHeroCompanion/handleOpenSettings] Navigate - /settings');
    router.push('/settings');
  }, [router]);

  if (!isMascotVisible(companion.character)) {
    return null;
  }

  const charId = companion.character;
  const charMeta = CHIIKAWA_CHARACTERS[charId];
  const displayMood: ChiikawaMood = tempMood ?? contextResult.mood;
  const speechText = tempLine ?? contextSpeechLine;

  const idleTranslateY = breatheAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -2.5] });
  const idleScaleY = breatheAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] });
  const floatTranslateY = floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -28] });
  const floatOpacity = floatAnim.interpolate({
    inputRange: [0, 0.15, 0.72, 1],
    outputRange: [0, 1, 1, 0],
  });

  const stageBg = isDark ? 'rgba(255, 210, 150, 0.14)' : 'rgba(255, 252, 244, 0.30)';
  const stageBorder = isDark ? 'rgba(255, 210, 160, 0.28)' : 'rgba(255, 255, 255, 0.45)';
  const bubbleBg = isDark ? 'rgba(43, 32, 26, 0.90)' : 'rgba(255, 253, 248, 0.93)';
  const bubbleBorder = isDark ? 'rgba(255, 210, 160, 0.30)' : 'rgba(255, 255, 255, 0.72)';
  const trayBg = isDark ? 'rgba(35, 25, 20, 0.92)' : 'rgba(255, 252, 245, 0.95)';
  const trayBorder = isDark ? 'rgba(255, 210, 160, 0.24)' : 'rgba(255, 255, 255, 0.76)';
  const starsBadgeBg = isDark ? 'rgba(255, 205, 130, 0.20)' : 'rgba(255, 252, 244, 0.34)';
  const starsBadgeBorder = isDark ? 'rgba(255, 210, 150, 0.36)' : 'rgba(255, 255, 255, 0.52)';
  const toggleBg = feedDrawerOpen
    ? isDark
      ? 'rgba(255, 179, 92, 0.26)'
      : 'rgba(255, 253, 248, 0.96)'
    : isDark
      ? 'rgba(43, 32, 26, 0.86)'
      : 'rgba(255, 252, 244, 0.84)';

  const starsBadge = (
    <View
      style={[
        styles.starsBadge,
        {
          backgroundColor: starsBadgeBg,
          borderColor: starsBadgeBorder,
        },
      ]}
    >
      <Text style={[styles.starsBadgeText, { color: colors.heroText }]}>★ {companion.stars}</Text>
    </View>
  );

  return (
    <View style={styles.root}>
      {/* Row 1: Net Worth Left + Interactive Mascot Stage */}
      <View style={styles.topRow}>
        <View style={styles.leftSlot}>{renderNetWorthLeft(starsBadge)}</View>

        <View style={styles.stageOuter}>
          {floatingText ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.floatingPill,
                {
                  opacity: floatOpacity,
                  transform: [{ translateY: floatTranslateY }],
                },
              ]}
            >
              <Text style={styles.floatingText}>{floatingText}</Text>
            </Animated.View>
          ) : null}

          <Pressable
            onPress={handleStageTap}
            onLongPress={handleStageLongPress}
            delayLongPress={450}
            style={({ pressed }) => [
              styles.stage,
              {
                backgroundColor: stageBg,
                borderColor: stageBorder,
              },
              pressed && styles.stagePressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`與${charMeta.name}互動，點擊或長按摸摸頭`}
          >
            <Animated.View
              style={{
                transform: [{ translateY: idleTranslateY }, { scaleY: idleScaleY }],
              }}
            >
              <Animated.View
                style={{
                  transform: [
                    { translateX: actionTranslateX },
                    { translateY: actionTranslateY },
                    { scaleX: actionScaleX },
                    { scaleY: actionScaleY },
                  ],
                }}
              >
                <ChiikawaCharacterSprite
                  character={charId}
                  mood={displayMood}
                  size={80}
                  showOverlayBadge
                />
              </Animated.View>
            </Animated.View>
          </Pressable>

          <View
            pointerEvents="none"
            style={[
              styles.pokeTag,
              {
                backgroundColor: colors.modalBg,
                borderColor: bubbleBorder,
              },
            ]}
          >
            <Text style={[styles.pokeTagText, { color: colors.text }]}>戳我</Text>
          </View>
        </View>
      </View>

      {/* Row 2: Speech Bubble + Feed Drawer Toggle */}
      <View style={styles.middleRow}>
        <View
          style={[
            styles.speechBubble,
            {
              backgroundColor: bubbleBg,
              borderColor: bubbleBorder,
              borderRadius: Math.min(16, radius.md),
            },
          ]}
        >
          <Text style={[styles.speechText, { color: colors.text }]} numberOfLines={2}>
            {speechText}
          </Text>
        </View>

        <Pressable
          onPress={handleToggleDrawer}
          style={({ pressed }) => [
            styles.drawerToggle,
            {
              backgroundColor: toggleBg,
              borderColor: bubbleBorder,
            },
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`展開或收合${charMeta.name}餵食選單`}
        >
          <Text style={[styles.drawerToggleText, { color: colors.text }]}>
            {`🍮 餵食 · Lv.${level.lv} ${feedDrawerOpen ? '▴' : '▾'}`}
          </Text>
        </Pressable>
      </View>

      {/* Row 3: Expandable Feed Tray */}
      {feedDrawerOpen ? (
        <View
          style={[
            styles.tray,
            {
              backgroundColor: trayBg,
              borderColor: trayBorder,
            },
          ]}
        >
          <View style={styles.trayHeader}>
            <Text style={[styles.trayTitle, { color: colors.text }]} numberOfLines={1}>
              {charMeta.name} · Lv.{level.lv} {level.title}
            </Text>
            <Text style={[styles.trayExp, { color: colors.textSecondary }]}>
              EXP {companion.intimacyExp}/{level.max}
            </Text>
          </View>

          <View
            style={[
              styles.progressTrack,
              {
                backgroundColor: isDark ? 'rgba(255, 210, 160, 0.14)' : 'rgba(230, 138, 62, 0.15)',
              },
            ]}
          >
            <View style={[styles.progressFill, { width: `${level.progressPct}%` }]}>
              <Svg width="100%" height="100%" preserveAspectRatio="none">
                <Defs>
                  <LinearGradient id="chiikawaExpGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <Stop offset="0%" stopColor={colors.primary} />
                    <Stop offset="100%" stopColor={colors.accent} />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="100%" height="100%" fill="url(#chiikawaExpGrad)" />
              </Svg>
            </View>
          </View>

          <View style={styles.snackRow}>
            {SNACK_ORDER.map((snackId) => {
              const snack = CHIIKAWA_SNACKS[snackId];
              const canAfford = companion.stars >= snack.cost;
              return (
                <Pressable
                  key={snack.id}
                  onPress={() => void handleFeedSnack(snack.id)}
                  disabled={isFeeding}
                  style={({ pressed }) => [
                    styles.snackBtn,
                    {
                      backgroundColor: isDark ? 'rgba(54, 40, 32, 0.88)' : colors.chipBg,
                      borderColor: canAfford ? colors.cardBorder : colors.divider,
                      opacity: canAfford ? 1 : 0.68,
                    },
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`餵食${snack.label}，花費${snack.cost}顆星星`}
                >
                  <Text style={[styles.snackLabel, { color: colors.text }]}>
                    {snack.emoji} {snack.label}
                  </Text>
                  <Text
                    style={[
                      styles.snackCost,
                      { color: canAfford ? colors.primary : colors.textMuted },
                    ]}
                  >
                    -{snack.cost}★
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={handleOpenSettings}
            style={({ pressed }) => [styles.settingsLink, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="前往設定更換陪伴夥伴"
          >
            <Text style={[styles.settingsLinkText, { color: colors.primary }]}>
              去設定換夥伴 →
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    zIndex: 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  leftSlot: {
    flex: 1,
    minWidth: 0,
  },
  starsBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  starsBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  stageOuter: {
    position: 'relative',
    width: 92,
    height: 98,
    alignItems: 'center',
    justifyContent: 'flex-start',
    overflow: 'visible',
  },
  stage: {
    width: 92,
    height: 92,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  stagePressed: {
    opacity: 0.9,
  },
  floatingPill: {
    position: 'absolute',
    top: -10,
    zIndex: 10,
    alignSelf: 'center',
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  floatingText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFDF9',
    textShadowColor: 'rgba(74, 53, 37, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  pokeTag: {
    position: 'absolute',
    bottom: 0,
    paddingHorizontal: 8,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  pokeTagText: {
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 13,
  },
  middleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  speechBubble: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  speechText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  drawerToggle: {
    flexShrink: 0,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  drawerToggleText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  tray: {
    marginTop: 10,
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  trayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  trayTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '700',
  },
  trayExp: {
    flexShrink: 0,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    overflow: 'hidden',
  },
  snackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  snackBtn: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  snackLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  snackCost: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  settingsLink: {
    alignSelf: 'flex-end',
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  settingsLinkText: {
    fontSize: 11,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
});
