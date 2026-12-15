import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Polygon } from 'react-native-svg';

import { HalftoneCorner, SpeedLines } from '../components/comic';
import * as billFeedback from '../feedback/billFeedback';
import { canOpenBill, PRINT_MS, PRINT_STEPS } from '../logic/bill';
import { effectsFor } from '../logic/comic';
import { buildReceiptData, formatReceiptAccessibleText } from '../logic/receipt';
import { useStore } from '../state/StoreContext';
import { BORDERS, COMIC_OPACITY, FONTS, HabitIcon, PrimaryButton, useTheme, type ThemeColors } from '../theme';

function buildZigzagPoints(): string {
  let pts = '0,0';
  for (let i = 0; i < 20; i++) {
    pts += ` ${i * 5 + 2.5},10 ${i * 5 + 5},0`;
  }
  return pts;
}

const ZIGZAG_POINTS = buildZigzagPoints();

export default function BillScreen() {
  const insets = useSafeAreaInsets();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const { theme, mode } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { store, settings, today, comicLevel } = useStore();
  const reducedMotion = useReducedMotion();
  const effects = useMemo(
    () => effectsFor(comicLevel, Boolean(reducedMotion)),
    [comicLevel, reducedMotion]
  );

  const [allowed] = useState(() => canOpenBill(store, today));
  // Build receipt once when the screen opens so updates do not restart animation.
  const [receipt] = useState(() => buildReceiptData(store, today));
  const [paperHeight, setPaperHeight] = useState(0);

  const startedRef = useRef(false);
  const stopLightsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const progress = useSharedValue(0);
  const lightOpacity = useSharedValue(1);
  const closeOpacity = useSharedValue(0);

  const cleanup = useCallback(() => {
    billFeedback.stop();
    if (stopLightsTimerRef.current !== null) {
      clearTimeout(stopLightsTimerRef.current);
      stopLightsTimerRef.current = null;
    }
    cancelAnimation(progress);
    cancelAnimation(lightOpacity);
    cancelAnimation(closeOpacity);
  }, [progress, lightOpacity, closeOpacity]);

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
    return {
      opacity: 1,
      transform: [{ translateY: -paperHeight * (1 - stepped) }],
    };
  }, [paperHeight]);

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
      {effects.billSpeedLines && (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
        >
          <HalftoneCorner
            width={winWidth}
            height={winHeight}
            corner="tr"
            step={12}
            maxRadius={3.2}
            reach={220}
          />
          <SpeedLines
            width={winWidth}
            height={winHeight}
            count={28}
            innerRadius={110}
            outerRadius={Math.max(winWidth, winHeight) * 0.75}
            lineWidth={8}
            seed="bill-bg"
            color={theme.receiptPaper}
            opacity={COMIC_OPACITY[mode].speedLine}
          />
        </View>
      )}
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
                        {item.done ? '✓' : ' '}
                      </Text>
                      <Text style={styles.receiptItemText}>
                        {item.name}
                        {subText}
                      </Text>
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
          </View>

          <Animated.View style={[styles.closeWrap, closeAnimatedStyle]}>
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
    receiptItemText: {
      flex: 1,
      fontFamily: FONTS.mono,
      fontSize: 12,
      lineHeight: 19,
      color: theme.receiptInk,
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
      marginTop: 26,
    },
  });
}
