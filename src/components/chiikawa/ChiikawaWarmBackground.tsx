import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { useScreenActive } from '../../hooks/useScreenActive';
import { useAppTheme } from '../../theme/ThemeContext';

interface StarPoint {
  id: string;
  x: number;
  y: number;
  size: number;
  color: string;
  group: 'a' | 'b';
  kind: 'star' | 'dot';
}

const LIGHT_STARS: readonly StarPoint[] = [
  { id: 'ls1', x: 52, y: 88, size: 7, color: '#F5B952', group: 'a', kind: 'star' },
  { id: 'ls2', x: 318, y: 122, size: 5.5, color: '#F29DA4', group: 'b', kind: 'star' },
  { id: 'ls3', x: 142, y: 215, size: 4, color: '#F7C983', group: 'b', kind: 'dot' },
  { id: 'ls4', x: 274, y: 310, size: 6.5, color: '#F5B952', group: 'a', kind: 'star' },
  { id: 'ls5', x: 68, y: 418, size: 4.5, color: '#F29DA4', group: 'b', kind: 'dot' },
  { id: 'ls6', x: 334, y: 486, size: 7, color: '#F7C983', group: 'a', kind: 'star' },
  { id: 'ls7', x: 196, y: 582, size: 4, color: '#F5B952', group: 'b', kind: 'dot' },
  { id: 'ls8', x: 96, y: 690, size: 6, color: '#F29DA4', group: 'a', kind: 'star' },
  { id: 'ls9', x: 288, y: 742, size: 4.5, color: '#F7C983', group: 'b', kind: 'dot' },
  { id: 'ls10', x: 226, y: 64, size: 3.5, color: '#F5B952', group: 'a', kind: 'dot' },
];

const DARK_STARS: readonly StarPoint[] = [
  { id: 'ds1', x: 52, y: 88, size: 6.5, color: '#FFD28A', group: 'a', kind: 'star' },
  { id: 'ds2', x: 318, y: 122, size: 5, color: '#FFACA8', group: 'b', kind: 'star' },
  { id: 'ds3', x: 142, y: 215, size: 3.2, color: '#FFE0A3', group: 'b', kind: 'dot' },
  { id: 'ds4', x: 274, y: 310, size: 6, color: '#FFD28A', group: 'a', kind: 'star' },
  { id: 'ds5', x: 68, y: 418, size: 3.6, color: '#FFACA8', group: 'b', kind: 'dot' },
  { id: 'ds6', x: 334, y: 486, size: 6.5, color: '#FFE0A3', group: 'a', kind: 'star' },
  { id: 'ds7', x: 196, y: 582, size: 3.2, color: '#FFD28A', group: 'b', kind: 'dot' },
  { id: 'ds8', x: 96, y: 690, size: 5.5, color: '#FFACA8', group: 'a', kind: 'star' },
  { id: 'ds9', x: 288, y: 742, size: 3.6, color: '#FFE0A3', group: 'b', kind: 'dot' },
  { id: 'ds10', x: 226, y: 64, size: 3, color: '#FFD28A', group: 'a', kind: 'dot' },
];

function buildFourPointStarPath(cx: number, cy: number, r: number): string {
  const inner = r * 0.34;
  return [
    `M ${cx} ${cy - r}`,
    `Q ${cx + inner * 0.45} ${cy - inner * 0.45} ${cx + r} ${cy}`,
    `Q ${cx + inner * 0.45} ${cy + inner * 0.45} ${cx} ${cy + r}`,
    `Q ${cx - inner * 0.45} ${cy + inner * 0.45} ${cx - r} ${cy}`,
    `Q ${cx - inner * 0.45} ${cy - inner * 0.45} ${cx} ${cy - r}`,
    'Z',
  ].join(' ');
}

export function ChiikawaWarmBackground(): JSX.Element {
  const { colors, isDark } = useAppTheme();
  const isActive = useScreenActive();

  const cloud1Anim = useRef(new Animated.Value(0)).current;
  const cloud2Anim = useRef(new Animated.Value(0)).current;
  const cloud3Anim = useRef(new Animated.Value(0)).current;
  const twinkleA = useRef(new Animated.Value(0)).current;
  const twinkleB = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isActive) {
      cloud1Anim.stopAnimation();
      cloud2Anim.stopAnimation();
      cloud3Anim.stopAnimation();
      twinkleA.stopAnimation();
      twinkleB.stopAnimation();
      return;
    }

    const useNative = Platform.OS !== 'web';

    const createWave = (val: Animated.Value, upMs: number, downMs: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(val, {
            toValue: 1,
            duration: upMs,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: useNative,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: downMs,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: useNative,
          }),
        ]),
      );

    const loops = [
      createWave(cloud1Anim, 3800, 4100),
      createWave(cloud2Anim, 4400, 4200),
      createWave(cloud3Anim, 4000, 4600),
      createWave(twinkleA, 2200, 2600),
      createWave(twinkleB, 2800, 2400),
    ];

    loops.forEach((loop) => loop.start());

    return () => {
      loops.forEach((loop) => loop.stop());
    };
  }, [cloud1Anim, cloud2Anim, cloud3Anim, isActive, twinkleA, twinkleB]);

  const cloud1X = cloud1Anim.interpolate({ inputRange: [0, 1], outputRange: [-32, 36] });
  const cloud1Y = cloud1Anim.interpolate({ inputRange: [0, 1], outputRange: [-24, 30] });
  const cloud1Scale = cloud1Anim.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.12] });

  const cloud2X = cloud2Anim.interpolate({ inputRange: [0, 1], outputRange: [34, -30] });
  const cloud2Y = cloud2Anim.interpolate({ inputRange: [0, 1], outputRange: [-20, 34] });
  const cloud2Scale = cloud2Anim.interpolate({ inputRange: [0, 1], outputRange: [1.1, 0.94] });

  const cloud3X = cloud3Anim.interpolate({ inputRange: [0, 1], outputRange: [-26, 34] });
  const cloud3Y = cloud3Anim.interpolate({ inputRange: [0, 1], outputRange: [28, -26] });
  const cloud3Scale = cloud3Anim.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.12] });

  const twinkleAOpacity = twinkleA.interpolate({
    inputRange: [0, 1],
    outputRange: isDark ? [0.22, 0.62] : [0.35, 0.85],
  });
  const twinkleBOpacity = twinkleB.interpolate({
    inputRange: [0, 1],
    outputRange: isDark ? [0.58, 0.2] : [0.8, 0.3],
  });

  const baseBg = isDark ? '#1E1612' : '#FFFBF2';
  const cloud1Color = isDark ? '#5C3A21' : '#FFE4B5';
  const cloud2Color = isDark ? '#5B2E35' : '#FFD6DA';
  const cloud3Color = isDark ? '#4A351E' : '#FFF0C2';
  const gradSuffix = isDark ? 'Dark' : 'Light';
  const stars = isDark ? DARK_STARS : LIGHT_STARS;
  const starsA = stars.filter((s) => s.group === 'a');
  const starsB = stars.filter((s) => s.group === 'b');

  return (
    <View
      pointerEvents="none"
      accessibilityLabel={`chiikawa-warm-bg-${isDark ? 'dark' : 'light'}`}
      style={[styles.container, { backgroundColor: baseBg || colors.background }]}
    >
      {/* Cloud 1: Honey / Warm Lamp */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.cloud1,
          { transform: [{ translateX: cloud1X }, { translateY: cloud1Y }, { scale: cloud1Scale }] },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 420 420">
          <Defs>
            <RadialGradient id={`warmCloudHoney${gradSuffix}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={cloud1Color} stopOpacity={isDark ? '0.68' : '0.72'} />
              <Stop offset="55%" stopColor={cloud1Color} stopOpacity={isDark ? '0.32' : '0.34'} />
              <Stop offset="100%" stopColor={cloud1Color} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="210" cy="210" r="210" fill={`url(#warmCloudHoney${gradSuffix})`} />
        </Svg>
      </Animated.View>

      {/* Cloud 2: Peach / Warm Rose Lamp */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.cloud2,
          { transform: [{ translateX: cloud2X }, { translateY: cloud2Y }, { scale: cloud2Scale }] },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 440 440">
          <Defs>
            <RadialGradient id={`warmCloudPeach${gradSuffix}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={cloud2Color} stopOpacity={isDark ? '0.62' : '0.68'} />
              <Stop offset="58%" stopColor={cloud2Color} stopOpacity={isDark ? '0.28' : '0.30'} />
              <Stop offset="100%" stopColor={cloud2Color} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="220" cy="220" r="220" fill={`url(#warmCloudPeach${gradSuffix})`} />
        </Svg>
      </Animated.View>

      {/* Cloud 3: Warm Butter / Amber Lamp */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.cloud3,
          { transform: [{ translateX: cloud3X }, { translateY: cloud3Y }, { scale: cloud3Scale }] },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 420 420">
          <Defs>
            <RadialGradient id={`warmCloudButter${gradSuffix}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={cloud3Color} stopOpacity={isDark ? '0.60' : '0.78'} />
              <Stop offset="58%" stopColor={cloud3Color} stopOpacity={isDark ? '0.25' : '0.36'} />
              <Stop offset="100%" stopColor={cloud3Color} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="210" cy="210" r="210" fill={`url(#warmCloudButter${gradSuffix})`} />
        </Svg>
      </Animated.View>

      {/* Twinkling 4-point Stars & Soft Dots (Group A) */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: twinkleAOpacity }]}>
        <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice">
          {starsA.map((s) =>
            s.kind === 'star' ? (
              <Path key={s.id} d={buildFourPointStarPath(s.x, s.y, s.size)} fill={s.color} />
            ) : (
              <Circle key={s.id} cx={s.x} cy={s.y} r={s.size} fill={s.color} />
            ),
          )}
        </Svg>
      </Animated.View>

      {/* Twinkling 4-point Stars & Soft Dots (Group B) */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: twinkleBOpacity }]}>
        <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice">
          {starsB.map((s) =>
            s.kind === 'star' ? (
              <Path key={s.id} d={buildFourPointStarPath(s.x, s.y, s.size)} fill={s.color} />
            ) : (
              <Circle key={s.id} cx={s.x} cy={s.y} r={s.size} fill={s.color} />
            ),
          )}
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
    zIndex: 0,
  },
  cloud1: {
    position: 'absolute',
    top: -120,
    left: -100,
    width: 440,
    height: 440,
  },
  cloud2: {
    position: 'absolute',
    top: '26%',
    right: -130,
    width: 460,
    height: 460,
  },
  cloud3: {
    position: 'absolute',
    bottom: -120,
    left: -80,
    width: 460,
    height: 460,
  },
});
