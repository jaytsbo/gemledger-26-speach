import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useScreenActive } from '../../hooks/useScreenActive';
import { useAppTheme } from '../../theme/ThemeContext';
import { ChiikawaWarmBackground } from '../chiikawa/ChiikawaWarmBackground';
import { CyberNeuralConstellation } from './CyberNeuralConstellation';

export function CyberNeuralBackground(): JSX.Element | null {
  const { isDark, isFintech, isChiikawa } = useAppTheme();

  if (isFintech) {
    return null;
  }

  if (isChiikawa) {
    return <ChiikawaWarmBackground />;
  }

  return <CyberNeuralBackgroundInner isDark={isDark} />;
}

function CyberNeuralBackgroundInner({ isDark }: { isDark: boolean }): JSX.Element {
  const isActive = useScreenActive();

  // Tri-Color Flowing Aurora Energy Clouds (paused automatically when screen/app is inactive)
  const aurora1Anim = useRef(new Animated.Value(0)).current;
  const aurora2Anim = useRef(new Animated.Value(0)).current;
  const aurora3Anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isActive) return;

    const useNative = Platform.OS !== 'web';

    const loop1 = Animated.loop(
      Animated.sequence([
        Animated.timing(aurora1Anim, {
          toValue: 1,
          duration: 2500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(aurora1Anim, {
          toValue: 0,
          duration: 2600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ]),
    );

    const loop2 = Animated.loop(
      Animated.sequence([
        Animated.timing(aurora2Anim, {
          toValue: 1,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(aurora2Anim, {
          toValue: 0,
          duration: 2900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ]),
    );

    const loop3 = Animated.loop(
      Animated.sequence([
        Animated.timing(aurora3Anim, {
          toValue: 1,
          duration: 2450,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(aurora3Anim, {
          toValue: 0,
          duration: 3050,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ]),
    );

    loop1.start();
    loop2.start();
    loop3.start();

    return () => {
      loop1.stop();
      loop2.stop();
      loop3.stop();
    };
  }, [aurora1Anim, aurora2Anim, aurora3Anim, isActive]);

  // Interpolations for the 3 large flowing Aurora energy clouds
  const cloud1TranslateX = aurora1Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-65, 75],
  });
  const cloud1TranslateY = aurora1Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-55, 65],
  });
  const cloud1Scale = aurora1Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1.28],
  });

  const cloud2TranslateX = aurora2Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [70, -65],
  });
  const cloud2TranslateY = aurora2Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-50, 70],
  });
  const cloud2Scale = aurora2Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [1.26, 0.9],
  });

  const cloud3TranslateX = aurora3Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-55, 70],
  });
  const cloud3TranslateY = aurora3Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [65, -55],
  });
  const cloud3Scale = aurora3Anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.9, 1.26],
  });

  const cyanStopOpacity = isDark ? '0.44' : '0.28';
  const violetStopOpacity = isDark ? '0.45' : '0.30';
  const magentaStopOpacity = isDark ? '0.38' : '0.24';
  const emeraldStopOpacity = isDark ? '0.34' : '0.22';

  return (
    <View
      pointerEvents="none"
      style={[
        styles.container,
        { backgroundColor: isDark ? '#040711' : '#E8F0FA' },
      ]}
    >
      {/* Aurora Cloud 1: Electric Cyan (#00F0FF) -> Nebula Violet (#8B5CF6) (Upper Left / Top) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.auroraCloud1,
          {
            transform: [
              { translateX: cloud1TranslateX },
              { translateY: cloud1TranslateY },
              { scale: cloud1Scale },
            ],
          },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 400 400">
          <Defs>
            <RadialGradient id="cyberAuroraCyan" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor="#00F0FF" stopOpacity={cyanStopOpacity} />
              <Stop offset="52%" stopColor="#00B8D4" stopOpacity={isDark ? '0.20' : '0.12'} />
              <Stop offset="100%" stopColor="#00F0FF" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="200" cy="200" r="200" fill="url(#cyberAuroraCyan)" />
        </Svg>
      </Animated.View>

      {/* Aurora Cloud 2: Nebula Violet (#8B5CF6) -> Deep Indigo (Center Right) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.auroraCloud2,
          {
            transform: [
              { translateX: cloud2TranslateX },
              { translateY: cloud2TranslateY },
              { scale: cloud2Scale },
            ],
          },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 420 420">
          <Defs>
            <RadialGradient id="cyberAuroraViolet" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor="#8B5CF6" stopOpacity={violetStopOpacity} />
              <Stop offset="55%" stopColor="#6D28D9" stopOpacity={isDark ? '0.22' : '0.13'} />
              <Stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="210" cy="210" r="210" fill="url(#cyberAuroraViolet)" />
        </Svg>
      </Animated.View>

      {/* Aurora Cloud 3: Neon Magenta (#FF2A85) + Emerald (#00F59B) (Bottom Left / Lower) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.auroraCloud3,
          {
            transform: [
              { translateX: cloud3TranslateX },
              { translateY: cloud3TranslateY },
              { scale: cloud3Scale },
            ],
          },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 420 420">
          <Defs>
            <RadialGradient id="cyberAuroraMagentaEmerald" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor="#FF2A85" stopOpacity={magentaStopOpacity} />
              <Stop offset="50%" stopColor="#00F59B" stopOpacity={emeraldStopOpacity} />
              <Stop offset="100%" stopColor="#00F0FF" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="210" cy="210" r="210" fill="url(#cyberAuroraMagentaEmerald)" />
        </Svg>
      </Animated.View>

      {/* Neural Network Constellation (Web HTML5 Canvas / Native GPU Skia) */}
      <CyberNeuralConstellation isDark={isDark} isActive={isActive} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
    zIndex: 0,
  },
  auroraCloud1: {
    position: 'absolute',
    top: -110,
    left: -95,
    width: 440,
    height: 440,
  },
  auroraCloud2: {
    position: 'absolute',
    top: '24%',
    right: -120,
    width: 460,
    height: 460,
  },
  auroraCloud3: {
    position: 'absolute',
    bottom: -115,
    left: -75,
    width: 460,
    height: 460,
  },
});
