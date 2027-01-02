import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Dimensions,
  LayoutChangeEvent,
  StyleSheet,
  View,
} from 'react-native';
import {
  BlurStyle,
  Canvas,
  PaintStyle,
  Picture,
  Skia,
} from '@shopify/react-native-skia';
import {
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import {
  createInitialNodes,
  NEURAL_CONNECTION_DIST,
  NeuralNode,
  stepSimulation,
  SynapsePulse,
} from '../../utils/cyberNeuralSim';

export interface CyberNeuralConstellationProps {
  isDark: boolean;
  isActive: boolean;
}

const MAX_DIST_SQ = NEURAL_CONNECTION_DIST * NEURAL_CONNECTION_DIST;

function hasSkiaRuntime(): boolean {
  return Boolean(
    Skia &&
      typeof Skia.PictureRecorder === 'function' &&
      typeof Skia.Paint === 'function' &&
      typeof Skia.Color === 'function' &&
      typeof Skia.XYWHRect === 'function' &&
      Skia.MaskFilter &&
      typeof Skia.MaskFilter.MakeBlur === 'function',
  );
}

export function CyberNeuralConstellation({
  isDark,
  isActive,
}: CyberNeuralConstellationProps): JSX.Element | null {
  const skiaAvailable = useMemo(() => hasSkiaRuntime(), []);

  useEffect(() => {
    if (!skiaAvailable) {
      console.warn(
        '[CyberNeuralConstellation/native] SkiaUnavailable - Native Skia runtime missing, rendering null safely',
      );
    }
  }, [skiaAvailable]);

  if (!skiaAvailable) {
    return null;
  }

  return <CyberNeuralConstellationSkia isDark={isDark} isActive={isActive} />;
}

function CyberNeuralConstellationSkia({
  isDark,
  isActive,
}: CyberNeuralConstellationProps): JSX.Element {
  const [size, setSize] = useState(() => {
    const dims = Dimensions.get('window');
    return {
      width: Math.max(dims.width || 390, 320),
      height: Math.max(dims.height || 844, 560),
    };
  });
  const [reduceMotion, setReduceMotion] = useState(false);

  const widthSV = useSharedValue(size.width);
  const heightSV = useSharedValue(size.height);
  const isDarkSV = useSharedValue(isDark);
  const frameTick = useSharedValue(0);
  const simSV = useSharedValue<{ nodes: NeuralNode[]; pulses: SynapsePulse[] }>({
    nodes: createInitialNodes(size.width, size.height),
    pulses: [],
  });
  const loggedActiveRef = useRef<boolean | null>(null);

  useEffect(() => {
    isDarkSV.value = isDark;
  }, [isDark, isDarkSV]);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) {
          setReduceMotion(Boolean(enabled));
        }
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      if (width <= 0 || height <= 0) return;
      const nextW = Math.max(width, 320);
      const nextH = Math.max(height, 560);
      widthSV.value = nextW;
      heightSV.value = nextH;
      setSize((prev) => {
        if (Math.abs(prev.width - nextW) < 2 && Math.abs(prev.height - nextH) < 2) {
          return prev;
        }
        return { width: nextW, height: nextH };
      });
    },
    [heightSV, widthSV],
  );

  const frameCallback = useFrameCallback((frameInfo) => {
    'worklet';
    const dtScale =
      frameInfo.timeSincePreviousFrame !== null && frameInfo.timeSincePreviousFrame > 0
        ? frameInfo.timeSincePreviousFrame / 16.667
        : 1;
    stepSimulation(
      simSV.value.nodes,
      simSV.value.pulses,
      widthSV.value,
      heightSV.value,
      dtScale,
    );
    frameTick.value += 1;
  }, false);

  const shouldAnimate = isActive && !reduceMotion;

  useEffect(() => {
    frameCallback.setActive(shouldAnimate);
    if (loggedActiveRef.current !== shouldAnimate) {
      loggedActiveRef.current = shouldAnimate;
      console.log(
        `[CyberNeuralConstellation/native] LoopState - Active:${shouldAnimate}, ScreenActive:${isActive}, ReduceMotion:${reduceMotion}, Size:${Math.round(size.width)}x${Math.round(size.height)}`,
      );
    }
    return () => {
      frameCallback.setActive(false);
    };
  }, [frameCallback, isActive, reduceMotion, shouldAnimate, size.height, size.width]);

  const picture = useDerivedValue(() => {
    'worklet';
    // Track tick so SkPicture re-records on every animation frame on the UI thread
    void frameTick.value;

    const w = widthSV.value;
    const h = heightSV.value;
    const dark = isDarkSV.value;
    const maxLineAlpha = dark ? 0.34 : 0.24;

    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, w, h));

    const linePaint = Skia.Paint();
    linePaint.setAntiAlias(true);
    linePaint.setStyle(PaintStyle.Stroke);

    const glowPaint = Skia.Paint();
    glowPaint.setAntiAlias(true);
    glowPaint.setStyle(PaintStyle.Fill);
    glowPaint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 5, true));

    const corePaint = Skia.Paint();
    corePaint.setAntiAlias(true);
    corePaint.setStyle(PaintStyle.Fill);

    const cyanLineColor = Skia.Color('#00F0FF');
    const violetLineColor = Skia.Color('#8B5CF6');

    const { nodes, pulses } = simSV.value;

    // 1. Dynamic geometric connection lines between nodes within 135px
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < MAX_DIST_SQ) {
          const dist = Math.sqrt(distSq);
          const ratio = 1 - dist / NEURAL_CONNECTION_DIST;
          linePaint.setColor((i + j) % 2 === 0 ? cyanLineColor : violetLineColor);
          linePaint.setAlphaf(ratio * maxLineAlpha);
          linePaint.setStrokeWidth(0.8 + ratio * 0.65);
          canvas.drawLine(a.x, a.y, b.x, b.y, linePaint);
        }
      }
    }

    // 2. Travelling synapse electric pulses shooting along connection lines
    const pulseGlowAlpha = dark ? 0.72 : 0.56;
    const pulseCoreAlpha = dark ? 0.9 : 0.74;
    for (let p = 0; p < pulses.length; p++) {
      const pulse = pulses[p];
      const a = nodes[pulse.fromIdx];
      const b = nodes[pulse.toIdx];
      if (!a || !b) continue;
      const px = a.x + (b.x - a.x) * pulse.t;
      const py = a.y + (b.y - a.y) * pulse.t;
      const pColor = Skia.Color(pulse.color);

      glowPaint.setColor(pColor);
      glowPaint.setAlphaf(pulseGlowAlpha);
      canvas.drawCircle(px, py, 3.2, glowPaint);

      corePaint.setColor(pColor);
      corePaint.setAlphaf(pulseCoreAlpha);
      canvas.drawCircle(px, py, 2.3, corePaint);
    }

    // 3. Drifting glowing neural nodes (38 nodes)
    const nodeGlowAlpha = dark ? 0.58 : 0.44;
    const nodeCoreAlpha = dark ? 0.72 : 0.58;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const pulseRadius = Math.max(1.5, n.r + Math.sin(n.phase) * 0.5);
      const nColor = Skia.Color(n.color);

      glowPaint.setColor(nColor);
      glowPaint.setAlphaf(nodeGlowAlpha);
      canvas.drawCircle(n.x, n.y, pulseRadius + 1.5, glowPaint);

      corePaint.setColor(nColor);
      corePaint.setAlphaf(nodeCoreAlpha);
      canvas.drawCircle(n.x, n.y, pulseRadius, corePaint);
    }

    return recorder.finishRecordingAsPicture();
  });

  return (
    <View pointerEvents="none" onLayout={handleLayout} style={StyleSheet.absoluteFill}>
      <Canvas style={{ width: size.width, height: size.height }}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}
