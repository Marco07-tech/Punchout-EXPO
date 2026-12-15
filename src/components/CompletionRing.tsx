import { Canvas, Circle as SkiaCircle, Group, Path as SkiaPath, PathVerb, Skia, type PathCommand } from '@shopify/react-native-skia';
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { BORDERS, FONTS, useTheme, type ThemeColors } from '../theme';
import { DURATIONS, EASINGS, SPRINGS } from '../theme/motion';
import { RollingNumber } from './RollingNumber';

const BOX_SIZE = 92;
const INNER_SIZE = BOX_SIZE - BORDERS.standard * 2; // 86
const CENTER = INNER_SIZE / 2; // 43
const CIRCLE_R = 37;
const WAVE_SAMPLES = 24;

function buildWavePath(
  width: number,
  height: number,
  fillRatio: number,
  phase: number,
  amplitude: number,
  phaseOffset: number
) {
  'worklet';
  const topY = CENTER + CIRCLE_R - fillRatio * (CIRCLE_R * 2);

  if (fillRatio <= 0.001) {
    return Skia.Path.Make();
  }
  if (fillRatio >= 0.999 && amplitude < 0.2) {
    return (
      Skia.Path.MakeFromCmds([
        [PathVerb.Move, 0, 0],
        [PathVerb.Line, width, 0],
        [PathVerb.Line, width, height],
        [PathVerb.Line, 0, height],
        [PathVerb.Close],
      ]) ?? Skia.Path.Make()
    );
  }

  const cmds: PathCommand[] = [[PathVerb.Move, 0, height]];
  for (let i = 0; i <= WAVE_SAMPLES; i++) {
    const t = i / WAVE_SAMPLES;
    const x = t * width;
    const y = topY + Math.sin(t * Math.PI * 2 + phase + phaseOffset) * amplitude;
    cmds.push([PathVerb.Line, x, y]);
  }
  cmds.push([PathVerb.Line, width, height], [PathVerb.Close]);
  return Skia.Path.MakeFromCmds(cmds) ?? Skia.Path.Make();
}

export interface CompletionRingProps {
  pct: number;
  ratio: number;
  done: number;
  total: number;
  motionOn: boolean;
}

/**
 * Liquid "Slosh Gauge" completion circle powered by React Native Skia + Reanimated.
 * Smoothly raises the ink level, sloshes on progress changes, rolls the percentage
 * digits, and pops on 100% completion.
 */
export const CompletionRing = React.memo(function CompletionRing({
  pct,
  ratio,
  done,
  total,
  motionOn,
}: CompletionRingProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const clampedRatio = Math.max(0, Math.min(1, ratio));
  const isComplete = total > 0 && pct >= 100;

  const animatedRatio = useSharedValue(clampedRatio);
  const wavePhase = useSharedValue(0);
  const sloshBoost = useSharedValue(0);
  const ringScale = useSharedValue(1);
  const prevRatioRef = useRef(clampedRatio);
  const prevCompleteRef = useRef(isComplete);

  const circleClip = useMemo(
    () =>
      Skia.RRectXY(
        Skia.XYWHRect(CENTER - CIRCLE_R, CENTER - CIRCLE_R, CIRCLE_R * 2, CIRCLE_R * 2),
        CIRCLE_R,
        CIRCLE_R
      ),
    []
  );

  useEffect(() => {
    const prev = prevRatioRef.current;
    prevRatioRef.current = clampedRatio;

    if (!motionOn) {
      cancelAnimation(animatedRatio);
      cancelAnimation(sloshBoost);
      animatedRatio.set(clampedRatio);
      sloshBoost.set(0);
      return;
    }

    animatedRatio.set(withSpring(clampedRatio, SPRINGS.snappy));
    if (Math.abs(clampedRatio - prev) > 0.001) {
      cancelAnimation(sloshBoost);
      sloshBoost.set(
        withSequence(
          withTiming(5.5, { duration: 110, easing: EASINGS.easeOut }),
          withSpring(0, { damping: 6, stiffness: 110, mass: 0.8 })
        )
      );
    }
  }, [clampedRatio, motionOn, animatedRatio, sloshBoost]);

  useEffect(() => {
    cancelAnimation(wavePhase);
    if (!motionOn || clampedRatio <= 0 || clampedRatio >= 1) {
      wavePhase.set(0);
      return;
    }
    wavePhase.set(0);
    wavePhase.set(
      withRepeat(
        withTiming(Math.PI * 2, { duration: 1800, easing: Easing.linear }),
        -1,
        false
      )
    );
    return () => {
      cancelAnimation(wavePhase);
    };
  }, [motionOn, clampedRatio, wavePhase]);

  useEffect(() => {
    const wasComplete = prevCompleteRef.current;
    prevCompleteRef.current = isComplete;
    if (!motionOn || !isComplete || wasComplete) {
      return;
    }
    cancelAnimation(ringScale);
    ringScale.set(
      withSequence(
        withTiming(1.08, { duration: DURATIONS.fast, easing: EASINGS.easeOut }),
        withSpring(1, SPRINGS.snappy)
      )
    );
  }, [isComplete, motionOn, ringScale]);

  useEffect(() => {
    return () => {
      cancelAnimation(animatedRatio);
      cancelAnimation(wavePhase);
      cancelAnimation(sloshBoost);
      cancelAnimation(ringScale);
    };
  }, [animatedRatio, wavePhase, sloshBoost, ringScale]);

  const frontWavePath = useDerivedValue(() => {
    const r = animatedRatio.value;
    const baseAmp = r > 0.02 && r < 0.98 ? 2.4 : 0;
    return buildWavePath(
      INNER_SIZE,
      INNER_SIZE,
      r,
      wavePhase.value,
      baseAmp + sloshBoost.value,
      0
    );
  });

  const backWavePath = useDerivedValue(() => {
    const r = animatedRatio.value;
    const baseAmp = r > 0.02 && r < 0.98 ? 2.0 : 0;
    return buildWavePath(
      INNER_SIZE,
      INNER_SIZE,
      r,
      wavePhase.value,
      baseAmp + sloshBoost.value * 0.75,
      Math.PI * 0.85
    );
  });

  const boxAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ringScale.value }],
  }));

  const liquidColor = isComplete ? theme.success : theme.accent;

  return (
    <Animated.View
      style={[styles.ringBox, boxAnimStyle]}
      accessibilityLabel={`${pct} percent complete`}
      accessible
    >
      <Canvas style={styles.canvas}>
        <SkiaCircle cx={CENTER} cy={CENTER} r={CIRCLE_R} color={theme.surfaceAlt} />
        <Group clip={circleClip}>
          <SkiaPath path={backWavePath} color={liquidColor} opacity={0.45} />
          <SkiaPath path={frontWavePath} color={liquidColor} />
        </Group>
        <SkiaCircle
          cx={CENTER}
          cy={CENTER}
          r={CIRCLE_R}
          style="stroke"
          strokeWidth={3}
          color={theme.border}
        />
      </Canvas>
      <View style={styles.pctOverlay} pointerEvents="none">
        <View style={styles.pctBadge}>
          <View style={styles.pctRow}>
            <RollingNumber
              value={pct}
              motionOn={motionOn}
              lineHeight={18}
              style={[styles.pctValue, isComplete && styles.pctValueComplete]}
            />
            <Text style={[styles.pctValue, isComplete && styles.pctValueComplete]}>%</Text>
          </View>
          <Text style={styles.pctFrac}>
            {done}/{total}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
});

const createStyles = (theme: ThemeColors) =>
  StyleSheet.create({
    ringBox: {
      width: BOX_SIZE,
      height: BOX_SIZE,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      position: 'relative',
    },
    canvas: {
      width: INNER_SIZE,
      height: INNER_SIZE,
    },
    pctOverlay: {
      position: 'absolute',
      inset: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pctBadge: {
      backgroundColor: theme.surface,
      borderWidth: BORDERS.tag,
      borderColor: theme.border,
      paddingHorizontal: 6,
      paddingVertical: 2,
      alignItems: 'center',
    },
    pctRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
    },
    pctValue: {
      fontFamily: FONTS.sansBold,
      fontSize: 16,
      color: theme.text,
      lineHeight: 18,
    },
    pctValueComplete: {
      color: theme.success,
    },
    pctFrac: {
      fontFamily: FONTS.monoBold,
      fontSize: 10,
      color: theme.textMuted,
      lineHeight: 13,
    },
  });
