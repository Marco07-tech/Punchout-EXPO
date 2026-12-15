import { Canvas, Path as SkiaPath, PathVerb, Skia } from '@shopify/react-native-skia';
import React, { useCallback, useEffect, useMemo } from 'react';
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type AccessibilityActionEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import * as feedback from '../../feedback/feedback';
import {
  CHIP_FADE_MS,
  CORD_BOW_FACTOR,
  CORD_REST_LENGTH,
  CORD_STROKE_REST,
  CORD_STROKE_TENSION,
  CORD_SWING_LIMIT_RAD,
  DETENT_MS,
  HANDLE_BORDER_WIDTH,
  HANDLE_HEIGHT,
  HANDLE_HIT_HEIGHT,
  HANDLE_HIT_WIDTH,
  HANDLE_WIDTH,
  MOON_GLYPH,
  PULL_MAX,
  STRETCH_SPRING,
  SUN_GLYPH,
  SWING_SPRING,
  cordCurve,
  detentOffset,
  glyphDots,
  isArmed,
  nextTheme,
  pullResistance,
  releaseDecision,
} from '../../logic/pullCord';
import { useStore } from '../../state/StoreContext';
import { FONTS, SHADOWS, useTheme, type ThemeMode } from '../../theme';

const SVG_CANVAS_WIDTH = 240;
const SVG_CANVAS_HEIGHT = 280;
const ANCHOR_RIGHT_INSET = 42;
const ANCHOR_LOCAL_X = SVG_CANVAS_WIDTH - ANCHOR_RIGHT_INSET;

function nowWorkletMs(): number {
  'worklet';
  return performance.now();
}

export interface PullCordProps {
  /** Called when the user triggers a theme toggle with the cord anchor in window coords. */
  onToggle: (anchor: { x: number; y: number }, nextMode: ThemeMode) => Promise<boolean>;
}

/**
 * Tactile pull-cord Light/Dark switch hanging from the top-right edge of the screen.
 * Runs pull resistance, detent, and swing springs on the UI thread via Reanimated.
 */
export function PullCord({ onToggle }: PullCordProps) {
  const { width: windowWidth } = useWindowDimensions();
  const { theme, mode } = useTheme();
  const { motionOn } = useStore();

  const targetMode = nextTheme(mode);
  const anchorWindowX = windowWidth - ANCHOR_RIGHT_INSET;

  const stretch = useSharedValue(0);
  const swingAngle = useSharedValue(0);
  const detentProgress = useSharedValue(0);
  const chipOpacity = useSharedValue(0);
  const wasArmed = useSharedValue(false);
  const startTimeMs = useSharedValue(0);
  const maxMoved = useSharedValue(0);
  const gestureHandled = useSharedValue(false);

  // Reset to rest immediately if Motion is turned off while idle.
  useEffect(() => {
    if (!motionOn) {
      cancelAnimation(stretch);
      cancelAnimation(swingAngle);
      cancelAnimation(detentProgress);
      cancelAnimation(chipOpacity);
      stretch.set(0);
      swingAngle.set(0);
      detentProgress.set(0);
      chipOpacity.set(0);
    }
  }, [motionOn, stretch, swingAngle, detentProgress, chipOpacity]);

  const dots = useMemo(
    () => glyphDots(mode === 'dark' ? MOON_GLYPH : SUN_GLYPH, 3.6, 1.25),
    [mode]
  );

  const triggerThresholdHaptic = useCallback(() => {
    feedback.tap();
  }, []);

  const handleToggleTheme = useCallback(() => {
    feedback.tap();
    void onToggle({ x: anchorWindowX, y: 0 }, targetMode).then((ok) => {
      if (ok) {
        AccessibilityInfo.announceForAccessibility(
          targetMode === 'dark' ? 'Dark mode on' : 'Light mode on'
        );
      }
    });
  }, [anchorWindowX, onToggle, targetMode]);

  const handleAccessibilityAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === 'activate') {
        handleToggleTheme();
      }
    },
    [handleToggleTheme]
  );

  const endPosition = useDerivedValue(() => {
    const detent = detentOffset(wasArmed.value, detentProgress.value);
    const totalLength = CORD_REST_LENGTH + stretch.value + detent;
    const clampedAngle = Math.max(
      -CORD_SWING_LIMIT_RAD,
      Math.min(CORD_SWING_LIMIT_RAD, swingAngle.value)
    );
    return {
      x: ANCHOR_LOCAL_X + Math.sin(clampedAngle) * totalLength,
      y: Math.cos(clampedAngle) * totalLength,
      angle: clampedAngle,
      totalStretch: stretch.value + detent,
    };
  });

  const cordPath = useDerivedValue(() => {
    const { x, y } = endPosition.value;
    const { cx, cy } = cordCurve(ANCHOR_LOCAL_X, x, y, CORD_BOW_FACTOR);
    return (
      Skia.Path.MakeFromCmds([
        [PathVerb.Move, ANCHOR_LOCAL_X, 0],
        [PathVerb.Quad, cx, cy, x, y],
      ]) ?? Skia.Path.Make()
    );
  });

  const cordStrokeWidth = useDerivedValue(() => {
    const tension = Math.min(1, Math.max(0, endPosition.value.totalStretch / PULL_MAX));
    return CORD_STROKE_REST - (CORD_STROKE_REST - CORD_STROKE_TENSION) * tension;
  });

  const handleHitStyle = useAnimatedStyle(() => {
    const { x, y, angle } = endPosition.value;
    return {
      transform: [
        { translateX: x - HANDLE_HIT_WIDTH * 0.5 },
        { translateY: y - (HANDLE_HIT_HEIGHT - HANDLE_HEIGHT) * 0.5 },
        { rotate: `${-angle}rad` },
      ],
    };
  });

  const chipStyle = useAnimatedStyle(() => {
    if (chipOpacity.value === 0) {
      return { opacity: 0 };
    }
    const { x, y } = endPosition.value;
    return {
      opacity: chipOpacity.value,
      transform: [
        { translateX: x - HANDLE_WIDTH * 0.5 - 128 },
        { translateY: y + HANDLE_HEIGHT * 0.5 - 14 },
      ],
    };
  });

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .onBegin(() => {
          cancelAnimation(stretch);
          cancelAnimation(swingAngle);
          startTimeMs.set(nowWorkletMs());
          maxMoved.set(0);
          wasArmed.set(false);
          gestureHandled.set(false);
        })
        .onUpdate((e) => {
          const dist = Math.hypot(e.translationX, e.translationY);
          if (dist > maxMoved.value) {
            maxMoved.set(dist);
          }

          if (!motionOn) {
            return;
          }

          const nextStretch = pullResistance(e.translationY);
          stretch.set(nextStretch);

          const verticalSpan = CORD_REST_LENGTH + Math.max(0, nextStretch);
          const rawAngle = Math.atan2(e.translationX, verticalSpan);
          swingAngle.set(
            Math.max(-CORD_SWING_LIMIT_RAD, Math.min(CORD_SWING_LIMIT_RAD, rawAngle))
          );

          const armedNow = isArmed(nextStretch);
          if (armedNow !== wasArmed.value) {
            wasArmed.set(armedNow);
            detentProgress.set(
              withTiming(armedNow ? 1 : 0, {
                duration: DETENT_MS,
              })
            );
            chipOpacity.set(
              withTiming(armedNow ? 1 : 0, {
                duration: CHIP_FADE_MS,
              })
            );
            if (armedNow) {
              runOnJS(triggerThresholdHaptic)();
            }
          }
        })
        .onEnd((e) => {
          if (gestureHandled.value) return;
          gestureHandled.set(true);

          const durationMs = nowWorkletMs() - startTimeMs.value;
          const outcome = releaseDecision({
            stretch: stretch.value,
            movedPx: maxMoved.value,
            durationMs,
          });

          wasArmed.set(false);
          detentProgress.set(withTiming(0, { duration: DETENT_MS }));
          chipOpacity.set(withTiming(0, { duration: CHIP_FADE_MS }));

          if (outcome === 'toggle') {
            if (motionOn) {
              stretch.set(
                withSpring(0, {
                  ...STRETCH_SPRING,
                  velocity: -320,
                })
              );
              swingAngle.set(
                withSpring(0, {
                  ...SWING_SPRING,
                  velocity: e.velocityX * 0.002,
                })
              );
            } else {
              stretch.set(0);
              swingAngle.set(0);
            }
            runOnJS(handleToggleTheme)();
          } else if (motionOn) {
            stretch.set(withSpring(0, STRETCH_SPRING));
            swingAngle.set(withSpring(0, SWING_SPRING));
          } else {
            stretch.set(0);
            swingAngle.set(0);
          }
        })
        .onFinalize(() => {
          if (gestureHandled.value) return;
          gestureHandled.set(true);
          wasArmed.set(false);
          detentProgress.set(withTiming(0, { duration: DETENT_MS }));
          chipOpacity.set(withTiming(0, { duration: CHIP_FADE_MS }));
          if (motionOn) {
            stretch.set(withSpring(0, STRETCH_SPRING));
            swingAngle.set(withSpring(0, SWING_SPRING));
          } else {
            stretch.set(0);
            swingAngle.set(0);
          }
        }),
    [
      chipOpacity,
      detentProgress,
      gestureHandled,
      handleToggleTheme,
      maxMoved,
      motionOn,
      startTimeMs,
      stretch,
      swingAngle,
      triggerThresholdHaptic,
      wasArmed,
    ]
  );

  return (
    <View pointerEvents="box-none" style={styles.container}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.cordCanvas}
      >
        <Canvas style={styles.cordCanvas}>
          <SkiaPath
            path={cordPath}
            color={theme.cord}
            style="stroke"
            strokeWidth={cordStrokeWidth}
            strokeCap="round"
          />
        </Canvas>
      </View>

      <Animated.View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.chip,
          {
            backgroundColor: theme.cordChipBg,
            borderColor: theme.cordHandleInk,
          },
          chipStyle,
        ]}
      >
        <Text style={[styles.chipText, { color: theme.cordChipText }]}>
          {targetMode === 'dark' ? 'Release for Dark' : 'Release for Light'}
        </Text>
      </Animated.View>

      <GestureDetector gesture={gesture}>
        <Animated.View
          accessible
          accessibilityRole="button"
          accessibilityLabel={
            targetMode === 'dark' ? 'Switch to dark mode' : 'Switch to light mode'
          }
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={handleAccessibilityAction}
          style={[styles.hitTarget, handleHitStyle]}
        >
          <View style={styles.capsuleWrap}>
            <View
              pointerEvents="none"
              style={[
                styles.capsuleShadow,
                { backgroundColor: theme.shadow },
              ]}
            />
            <View
              style={[
                styles.capsule,
                {
                  backgroundColor: theme.cordHandle,
                  borderColor: theme.cordHandleInk,
                },
              ]}
            >
              <Svg width={20} height={20} viewBox="-10 -10 20 20">
                {dots.map((dot, idx) => (
                  <Circle
                    key={idx}
                    cx={dot.cx}
                    cy={dot.cy}
                    r={dot.r}
                    fill={theme.cordHandleInk}
                  />
                ))}
              </Svg>
            </View>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: SVG_CANVAS_WIDTH,
    height: SVG_CANVAS_HEIGHT,
    zIndex: 50,
  },
  cordCanvas: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: SVG_CANVAS_WIDTH,
    height: SVG_CANVAS_HEIGHT,
  },
  hitTarget: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: HANDLE_HIT_WIDTH,
    height: HANDLE_HIT_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleWrap: {
    width: HANDLE_WIDTH,
    height: HANDLE_HEIGHT,
  },
  capsuleShadow: {
    position: 'absolute',
    top: SHADOWS.sm,
    left: SHADOWS.sm,
    width: HANDLE_WIDTH,
    height: HANDLE_HEIGHT,
    borderRadius: HANDLE_WIDTH * 0.5,
  },
  capsule: {
    width: HANDLE_WIDTH,
    height: HANDLE_HEIGHT,
    borderRadius: HANDLE_WIDTH * 0.5,
    borderWidth: HANDLE_BORDER_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    position: 'absolute',
    top: 0,
    left: 0,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: HANDLE_BORDER_WIDTH,
    borderRadius: 6,
  },
  chipText: {
    fontFamily: FONTS.sansBold,
    fontSize: 11,
    letterSpacing: 0.4,
  },
});
