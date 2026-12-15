import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Polygon } from 'react-native-svg';

import * as billFeedback from '../feedback/billFeedback';
import * as feedback from '../feedback/feedback';
import { canOpenBill, PRINT_MS, PRINT_STEPS } from '../logic/bill';
import { buildReceiptData, formatReceiptAccessibleText } from '../logic/receipt';
import { useStore } from '../state/StoreContext';
import { BORDERS, FONTS, HabitIcon, PrimaryButton, useTheme, type ThemeColors } from '../theme';
import { SPRINGS } from '../theme/motion';

function buildZigzagPoints(): string {
  let pts = '0,0';
  for (let i = 0; i < 20; i++) {
    pts += ` ${i * 5 + 2.5},10 ${i * 5 + 5},0`;
  }
  return pts;
}

const ZIGZAG_POINTS = buildZigzagPoints();
const TEAR_THRESHOLD = 85;

export default function BillScreen() {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { store, settings, today } = useStore();
  const reducedMotion = useReducedMotion();

  const [allowed] = useState(() => canOpenBill(store, today));
  // Build receipt once when the screen opens so updates do not restart animation.
  const [receipt] = useState(() => buildReceiptData(store, today));
  const [paperHeight, setPaperHeight] = useState(0);

  const startedRef = useRef(false);
  const stopLightsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [tornOut, setTornOut] = useState(false);

  const progress = useSharedValue(0);
  const lightOpacity = useSharedValue(1);
  const closeOpacity = useSharedValue(0);
  const tearY = useSharedValue(0);
  const tearCrossed = useSharedValue(false);
  const tearingOut = useSharedValue(false);

  const cleanup = useCallback(() => {
    billFeedback.stop();
    if (stopLightsTimerRef.current !== null) {
      clearTimeout(stopLightsTimerRef.current);
      stopLightsTimerRef.current = null;
    }
    cancelAnimation(progress);
    cancelAnimation(lightOpacity);
    cancelAnimation(closeOpacity);
    cancelAnimation(tearY);
  }, [progress, lightOpacity, closeOpacity, tearY]);

  const handleClose = useCallback(() => {
    cleanup();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [cleanup]);

  // Redirect back if opened when the day is not complete.
  useEffect(() => {
    if (!allowed) {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/');
      }
      return;
    }
    AccessibilityInfo.announceForAccessibility('Today’s bill');
  }, [allowed]);

  // Handle Android hardware back button.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleClose();
      return true;
    });
    return () => sub.remove();
  }, [handleClose]);

  // Clean up all timers, animations, and haptics on unmount (including swipe-back).
  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  // Start the print animation once the paper height is measured.
  useEffect(() => {
    if (!allowed || paperHeight <= 0 || startedRef.current) return;
    startedRef.current = true;

    if (reducedMotion) {
      progress.set(1);
      lightOpacity.set(1);
      closeOpacity.set(1);
      billFeedback.start(PRINT_MS, PRINT_STEPS, {
        vibration: settings.vibration,
        reducedMotion: true,
      });
      return;
    }

    progress.set(0);
    progress.set(
      withTiming(1, {
        duration: PRINT_MS,
        easing: Easing.linear,
      })
    );

    lightOpacity.set(
      withRepeat(
        withSequence(
          withTiming(0.2, { duration: 105, easing: Easing.linear }),
          withTiming(1, { duration: 105, easing: Easing.linear })
        ),
        -1,
        false
      )
    );

    stopLightsTimerRef.current = setTimeout(() => {
      cancelAnimation(lightOpacity);
      lightOpacity.set(1);
    }, PRINT_MS + 60);

    closeOpacity.set(
      withDelay(
        PRINT_MS + 60,
        withTiming(1, { duration: 400 })
      )
    );

    billFeedback.start(PRINT_MS, PRINT_STEPS, {
      vibration: settings.vibration,
      reducedMotion: false,
    });
  }, [
    allowed,
    paperHeight,
    reducedMotion,
    settings.vibration,
    progress,
    lightOpacity,
    closeOpacity,
  ]);

  const paperAnimatedStyle = useAnimatedStyle(() => {
    if (paperHeight <= 0) {
      return { opacity: 0 };
    }
    const clamped = Math.max(0, Math.min(1, progress.value));
    const stepped = Math.floor(clamped * PRINT_STEPS) / PRINT_STEPS;
    const baseY = -paperHeight * (1 - stepped);
    return {
      opacity: 1,
      transform: [
        { translateY: baseY + tearY.value },
        { rotateZ: `${tearY.value * 0.025}deg` },
      ],
    };
  }, [paperHeight]);

  useEffect(() => {
    if (!tornOut) return;
    feedback.confirm();
    if (reducedMotion) {
      handleClose();
      return;
    }
    tearY.set(
      withTiming(Math.max(paperHeight + 120, 320), {
        duration: 220,
        easing: Easing.in(Easing.cubic),
      })
    );
    const timer = setTimeout(() => {
      handleClose();
    }, 230);
    return () => clearTimeout(timer);
  }, [tornOut, reducedMotion, paperHeight, tearY, handleClose]);

  const fireTearHaptic = useCallback(() => {
    feedback.tap();
  }, []);

  const triggerTearOut = useCallback(() => {
    setTornOut(true);
  }, []);

  const tearGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([12, 999])
        .failOffsetX([-20, 20])
        .onUpdate((e) => {
          if (progress.get() < 0.99 || tearingOut.get()) return;
          const dy = Math.max(0, e.translationY);
          const damped =
            dy <= TEAR_THRESHOLD
              ? dy
              : TEAR_THRESHOLD + (dy - TEAR_THRESHOLD) * 0.35;
          tearY.set(damped);
          const crossed = damped >= TEAR_THRESHOLD;
          if (crossed && !tearCrossed.get()) {
            tearCrossed.set(true);
            runOnJS(fireTearHaptic)();
          } else if (!crossed && tearCrossed.get()) {
            tearCrossed.set(false);
          }
        })
        .onEnd(() => {
          if (progress.get() < 0.99 || tearingOut.get()) return;
          tearCrossed.set(false);
          if (tearY.get() >= TEAR_THRESHOLD) {
            tearingOut.set(true);
            runOnJS(triggerTearOut)();
          } else {
            tearY.set(reducedMotion ? 0 : withSpring(0, SPRINGS.snappy));
          }
        }),
    [progress, tearingOut, tearY, tearCrossed, reducedMotion, fireTearHaptic, triggerTearOut]
  );

  const lightAnimatedStyle = useAnimatedStyle(() => ({
    opacity: lightOpacity.value,
  }));

  const closeAnimatedStyle = useAnimatedStyle(() => ({
    opacity: closeOpacity.value,
  }));

  const accessibleReceiptLabel = useMemo(
    () => formatReceiptAccessibleText(receipt),
    [receipt]
  );

  if (!allowed) {
    return null;
  }

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: Math.max(24, insets.top + 12), paddingBottom: Math.max(24, insets.bottom) },
      ]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.printer}>
          {/* Printer Head */}
          <View style={styles.printerOuterRing}>
            <View style={styles.printerBar}>
              <Animated.View style={[styles.light, lightAnimatedStyle]} />
              <View style={styles.slot} />
              <Animated.View style={[styles.light, lightAnimatedStyle]} />
            </View>
          </View>

          {/* Paper Window */}
          <View style={styles.paperWindow}>
            <GestureDetector gesture={tearGesture}>
              <Animated.View
                onLayout={(e) => {
                  const h = e.nativeEvent.layout.height;
                  if (h > 0 && paperHeight === 0) {
                    setPaperHeight(h);
                  }
                }}
                style={[styles.paperWrap, paperAnimatedStyle]}
              >
              <View
                accessible
                accessibilityLabel={accessibleReceiptLabel}
                style={styles.paper}
              >
                <Text style={styles.receiptTitle}>{receipt.title}</Text>
                <Text style={styles.receiptDate}>{receipt.dateLine}</Text>

                <View style={styles.dashRule} />

                {receipt.items.map((item) => {
                  const subText =
                    item.items.length > 0 ? ` — ${item.items.join(', ')}` : '';
                  return (
                    <View key={item.id} style={styles.receiptRow}>
                      <Text style={styles.tickGlyph}>
                        {item.done ? '✓' : item.skipped ? '—' : ' '}
                      </Text>
                      <View style={styles.receiptItemCol}>
                        <Text style={styles.receiptItemText}>
                          {item.name}
                          {item.skipped ? ' (skipped)' : subText}
                        </Text>
                        {item.note ? (
                          <Text style={styles.receiptNoteText}>{item.note}</Text>
                        ) : null}
                      </View>
                    </View>
                  );
                })}

                <View style={styles.dashRule} />

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryText}>{receipt.doneSummary}</Text>
                  <Text style={styles.summaryText}>{receipt.streakText}</Text>
                </View>

                <Text style={styles.receiptFooter}>{receipt.footer}</Text>
              </View>

              {/* Zigzag torn edge */}
              <View style={styles.zigWrap}>
                <Svg
                  width="100%"
                  height={11}
                  viewBox="0 0 100 10"
                  preserveAspectRatio="none"
                >
                  <Polygon
                    points={ZIGZAG_POINTS}
                    fill={theme.receiptPaper}
                    stroke={theme.receiptInk}
                    strokeWidth={3}
                  />
                </Svg>
              </View>
            </Animated.View>
            </GestureDetector>
          </View>

          <Animated.View style={[styles.closeWrap, closeAnimatedStyle]}>
            <Text style={styles.tearHint}>↓ PULL RECEIPT TO TEAR</Text>
            <PrimaryButton
              label="Close"
              icon={<HabitIcon name="back" size={18} color={theme.onAccent} />}
              onPress={handleClose}
              accessibilityLabel="Close"
            />
          </Animated.View>
        </View>
      </ScrollView>
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.billBackground,
      paddingHorizontal: 16,
    },
    scrollContent: {
      alignItems: 'center',
      paddingBottom: 40,
    },
    printer: {
      width: '100%',
      maxWidth: 350,
    },
    printerOuterRing: {
      zIndex: 2,
      borderWidth: 3,
      borderColor: theme.receiptPaper,
    },
    printerBar: {
      height: 46,
      backgroundColor: theme.printerBody,
      borderWidth: BORDERS.standard,
      borderColor: theme.receiptInk,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      position: 'relative',
    },
    light: {
      width: 10,
      height: 10,
      backgroundColor: theme.receiptInk,
    },
    slot: {
      position: 'absolute',
      left: 14,
      right: 14,
      bottom: 8,
      height: 8,
      backgroundColor: theme.receiptInk,
    },
    paperWindow: {
      zIndex: 1,
      marginTop: -6,
      marginHorizontal: 14,
      paddingBottom: 14,
      overflow: 'hidden',
    },
    paperWrap: {
      position: 'relative',
    },
    paper: {
      paddingVertical: 22,
      paddingHorizontal: 16,
      backgroundColor: theme.receiptPaper,
      borderWidth: BORDERS.standard,
      borderBottomWidth: 0,
      borderColor: theme.receiptInk,
    },
    receiptTitle: {
      textAlign: 'center',
      fontFamily: FONTS.monoBold,
      fontSize: 15,
      color: theme.receiptInk,
      letterSpacing: 1.5,
    },
    receiptDate: {
      textAlign: 'center',
      fontFamily: FONTS.mono,
      fontSize: 12,
      lineHeight: 19,
      color: theme.receiptInk,
    },
    dashRule: {
      borderTopWidth: 2,
      borderStyle: 'dashed',
      borderColor: theme.receiptInk,
      marginVertical: 10,
    },
    receiptRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      marginVertical: 1,
    },
    tickGlyph: {
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      lineHeight: 19,
      color: theme.receiptInk,
      width: 12,
    },
    receiptItemCol: {
      flex: 1,
    },
    receiptItemText: {
      fontFamily: FONTS.mono,
      fontSize: 12,
      lineHeight: 19,
      color: theme.receiptInk,
    },
    receiptNoteText: {
      fontFamily: FONTS.mono,
      fontSize: 11,
      lineHeight: 16,
      color: theme.receiptInk,
      opacity: 0.75,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 10,
    },
    summaryText: {
      fontFamily: FONTS.monoBold,
      fontSize: 12,
      lineHeight: 19,
      color: theme.receiptInk,
    },
    receiptFooter: {
      textAlign: 'center',
      fontFamily: FONTS.mono,
      fontSize: 12,
      lineHeight: 19,
      color: theme.receiptInk,
      marginTop: 8,
    },
    zigWrap: {
      marginTop: -1,
      height: 11,
    },
    closeWrap: {
      marginTop: 18,
      alignItems: 'center',
      gap: 12,
    },
    tearHint: {
      fontFamily: FONTS.monoBold,
      fontSize: 11,
      letterSpacing: 1.1,
      color: theme.summaryText,
      opacity: 0.75,
    },
  });
}
