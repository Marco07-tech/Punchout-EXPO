import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomNav } from '../components/BottomNav';
import { TimedBanner, useTimedBanner } from '../components/TimedBanner';
import { CaptionLabel, HalftoneCorner } from '../components/comic';
import * as feedback from '../feedback/feedback';
import { effectsFor } from '../logic/comic';
import { entrancePlayed, staggerDelay } from '../logic/motion';
import { buildStats } from '../logic/stats';
import { floatingBarLayout, shouldHideBar } from '../logic/tabBar';
import { useStore } from '../state/StoreContext';
import {
  BORDERS,
  Card,
  FONTS,
  HabitIcon,
  HardShadow,
  PrimaryButton,
  SHADOWS,
  ScreenHeader,
  SquareIconButton,
  useTheme,
  type ThemeColors,
} from '../theme';
import { BAR_GROW_MS, DURATIONS, EASINGS, STAGGER_STEP_MS } from '../theme/motion';

interface AnimatedBarProps {
  index: number;
  barHeightPct: number;
  shouldAnimate: boolean;
  style: ReturnType<typeof createStyles>['barFill'];
}

const AnimatedStatBar = React.memo(function AnimatedStatBar({
  index,
  barHeightPct,
  shouldAnimate,
  style,
}: AnimatedBarProps) {
  const minScale = Math.min(1, 10 / Math.max(10, barHeightPct));
  const scaleY = useSharedValue(shouldAnimate ? minScale : 1);
  const measuredHeight = useSharedValue(0);

  useEffect(() => {
    if (!shouldAnimate) {
      scaleY.value = 1;
      return;
    }
    const delay = DURATIONS.base + staggerDelay(index, STAGGER_STEP_MS, 7);
    scaleY.value = withDelay(
      delay,
      withTiming(1, { duration: BAR_GROW_MS, easing: EASINGS.easeOut })
    );
    return () => {
      cancelAnimation(scaleY);
    };
  }, [index, shouldAnimate, scaleY]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: ((1 - scaleY.value) * measuredHeight.value) / 2 },
      { scaleY: scaleY.value },
    ],
  }));

  return (
    <Animated.View
      onLayout={(e) => {
        measuredHeight.value = e.nativeEvent.layout.height;
      }}
      style={[style, { height: `${barHeightPct}%` }, animStyle]}
    />
  );
});

export default function StatsScreen() {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const barLayout = useMemo(
    () => floatingBarLayout({ bottom: insets.bottom }, screenWidth),
    [insets.bottom, screenWidth]
  );
  const [tabBarVisible, setTabBarVisible] = useState(true);
  const lastScrollY = useRef(0);
  const { store, today, comicLevel, motionOn, hasLog, resetStats, undoReset } = useStore();
  const reduceMotion = useReducedMotion();
  const effects = useMemo(
    () => effectsFor(comicLevel, Boolean(reduceMotion)),
    [comicLevel, reduceMotion]
  );
  const { banner, showBanner, dismissBanner } = useTimedBanner();

  const [shouldPlayEntrance] = useState(() => !entrancePlayed.has('stats') && motionOn);
  const kpiOpacity = useSharedValue(shouldPlayEntrance ? 0 : 1);
  const rowsOpacity = useSharedValue(shouldPlayEntrance ? 0 : 1);

  useEffect(() => {
    entrancePlayed.mark('stats');
    if (!shouldPlayEntrance) {
      kpiOpacity.value = 1;
      rowsOpacity.value = 1;
      return;
    }
    kpiOpacity.value = withTiming(1, { duration: DURATIONS.base, easing: EASINGS.easeOut });
    const rowsDelay = DURATIONS.base + 6 * STAGGER_STEP_MS + BAR_GROW_MS;
    rowsOpacity.value = withDelay(
      rowsDelay,
      withTiming(1, { duration: DURATIONS.base, easing: EASINGS.easeOut })
    );
    return () => {
      cancelAnimation(kpiOpacity);
      cancelAnimation(rowsOpacity);
    };
  }, [shouldPlayEntrance, kpiOpacity, rowsOpacity]);

  const kpiAnimStyle = useAnimatedStyle(() => ({ opacity: kpiOpacity.value }));
  const rowsAnimStyle = useAnimatedStyle(() => ({ opacity: rowsOpacity.value }));

  useFocusEffect(
    useCallback(() => {
      setTabBarVisible(true);
    }, [])
  );

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const currentY = Math.max(0, contentOffset.y);
    const isAtTop = currentY <= 4;
    const isAtBottom =
      contentSize.height <= layoutMeasurement.height ||
      currentY + layoutMeasurement.height >= contentSize.height - 16;
    const next = shouldHideBar(lastScrollY.current, currentY, 10, isAtTop, isAtBottom);
    if (next !== null) {
      setTabBarVisible(!next);
      lastScrollY.current = currentY;
    } else if (isAtTop || isAtBottom) {
      lastScrollY.current = currentY;
    }
  }, []);

  const stats = useMemo(() => buildStats(store, today), [store, today]);

  const goBackHome = useCallback(() => {
    feedback.tap();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, []);

  const handleUndo = useCallback(async () => {
    const ok = await undoReset();
    if (!ok) {
      feedback.error();
      showBanner('Could not undo last restore.', 4000);
    } else {
      feedback.confirm();
    }
  }, [undoReset, showBanner]);

  const handleReset = useCallback(() => {
    if (!hasLog) return;
    Alert.alert('Clear all completion history? All streaks will also reset.', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const ok = await resetStats();
            if (!ok) {
              feedback.error();
              showBanner('Storage is full. Changes could not be saved.', 5000);
              return;
            }
            feedback.remove();
            showBanner('Stats reset', 6000, {
              label: 'Undo',
              onPress: () => {
                void handleUndo();
              },
            });
          })();
        },
      },
    ]);
  }, [hasLog, resetStats, showBanner, handleUndo]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <TimedBanner
        message={banner?.message ?? null}
        action={banner?.action}
        onDismiss={dismissBanner}
        topOffset={insets.top}
      />

      <ScreenHeader
        subtitle="Punchout"
        title="Stats"
        left={
          <SquareIconButton
            icon={<HabitIcon name="back" size={20} />}
            onPress={goBackHome}
            accessibilityLabel="Back to Today"
          />
        }
        right={
          <SquareIconButton
            dark
            icon={<HabitIcon name="settings" color={theme.summaryText} size={20} />}
            onPress={() => {
              feedback.tap();
              router.push('/settings');
            }}
            accessibilityLabel="Settings"
          />
        }
      />

      <ScrollView
        style={styles.scroll}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: barLayout.contentPaddingBottom },
        ]}
      >
        {!stats.hasHabits ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>Tap + to add your first habit.</Text>
          </Card>
        ) : (
          <>
            <Animated.View style={[styles.kpiRow, kpiAnimStyle]}>
              <HardShadow offset={SHADOWS.md} style={styles.kpiWrap}>
                <View
                  style={styles.kpiCard}
                  accessible
                  accessibilityLabel={`Best streak ${stats.bestStreak}`}
                >
                  {effects.cardHalftone && (
                    <HalftoneCorner corner="tr" step={9} maxRadius={2.5} reach={85} />
                  )}
                  <Text style={styles.kpiLabel}>BEST STREAK</Text>
                  <Text style={styles.kpiValue}>{stats.bestStreak}</Text>
                </View>
              </HardShadow>

              <HardShadow offset={SHADOWS.md} style={styles.kpiWrap}>
                <View
                  style={styles.kpiCard}
                  accessible
                  accessibilityLabel={`Today ${stats.todayPct} percent`}
                >
                  <Text style={styles.kpiLabel}>TODAY</Text>
                  <Text style={styles.kpiValue}>{stats.todayPct}%</Text>
                </View>
              </HardShadow>
            </Animated.View>

            <Card style={styles.chartCard}>
              {effects.captionLabels ? (
                <CaptionLabel label="LAST 7 DAYS" />
              ) : (
                <Text style={styles.chartTitle}>LAST 7 DAYS</Text>
              )}
              <View style={styles.chartRow}>
                {stats.last7.map((day, idx) => (
                  <View
                    key={day.key}
                    style={styles.barCol}
                    accessible
                    accessibilityLabel={`${day.dayLabel}: ${day.pct} percent`}
                  >
                    <View style={styles.barTrack}>
                      <AnimatedStatBar
                        index={idx}
                        barHeightPct={day.barHeightPct}
                        shouldAnimate={shouldPlayEntrance}
                        style={styles.barFill}
                      />
                    </View>
                    <Text style={styles.barDay}>{day.dayLabel}</Text>
                  </View>
                ))}
              </View>
            </Card>

            <Animated.View style={[styles.rowsList, rowsAnimStyle]}>
              {effects.captionLabels && (
                <CaptionLabel label="HABIT BREAKDOWN" style={styles.rowsCaption} />
              )}
              {stats.habitRows.map((row) => (
                <View
                  key={row.id}
                  style={styles.habitRow}
                  accessible
                  accessibilityLabel={`${row.name}, ${row.streak} day streak, ${row.rate30} percent`}
                >
                  <Text
                    style={styles.habitRowName}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {row.name}
                  </Text>
                  <View style={styles.habitRowStreak}>
                    <HabitIcon name="flame" size={14} />
                    <Text style={styles.habitRowMono}>{row.streak}</Text>
                  </View>
                  <Text style={[styles.habitRowMono, styles.habitRowRate]}>
                    {row.rate30}%
                  </Text>
                </View>
              ))}
            </Animated.View>

            {hasLog && (
              <PrimaryButton
                label="Reset stats"
                onPress={handleReset}
                accessibilityLabel="Reset stats"
                style={styles.resetBtn}
              />
            )}
          </>
        )}
      </ScrollView>

      <BottomNav
        bottomInset={insets.bottom}
        activeTab="stats"
        visible={tabBarVisible}
        onHome={goBackHome}
        onAdd={() => {
          feedback.tap();
          router.push('/habit-form');
        }}
      />
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.bg,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: 16,
      paddingTop: 14,
    },
    emptyCard: {
      alignItems: 'center',
    },
    emptyText: {
      fontFamily: FONTS.sansBold,
      fontSize: 14,
      color: theme.text,
      textTransform: 'uppercase',
      textAlign: 'center',
      letterSpacing: 0.6,
    },
    kpiRow: {
      flexDirection: 'row',
      gap: 12,
      marginBottom: 14,
    },
    kpiWrap: {
      flex: 1,
    },
    kpiCard: {
      overflow: 'hidden',
      padding: 12,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    kpiLabel: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      color: theme.textMuted,
      letterSpacing: 0.6,
    },
    kpiValue: {
      fontFamily: FONTS.monoBold,
      fontSize: 18,
      color: theme.text,
    },
    chartCard: {
      marginBottom: 12,
    },
    chartTitle: {
      fontFamily: FONTS.sansBold,
      fontSize: 14,
      color: theme.text,
      letterSpacing: 0.7,
    },
    chartRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 6,
      height: 120,
      marginTop: 12,
    },
    barCol: {
      flex: 1,
      height: '100%',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: 4,
    },
    barTrack: {
      flex: 1,
      width: '100%',
      justifyContent: 'flex-end',
    },
    barFill: {
      width: '100%',
      backgroundColor: theme.accent,
      borderWidth: BORDERS.tag,
      borderColor: theme.border,
    },
    barDay: {
      fontFamily: FONTS.mono,
      fontSize: 11,
      color: theme.textMuted,
    },
    rowsList: {
      marginTop: 4,
    },
    rowsCaption: {
      marginBottom: 4,
    },
    habitRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 8,
      paddingVertical: 8,
      paddingHorizontal: 10,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    habitRowName: {
      flex: 1,
      minWidth: 0,
      fontFamily: FONTS.sansBold,
      fontSize: 14,
      color: theme.text,
    },
    habitRowStreak: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    habitRowMono: {
      fontFamily: FONTS.mono,
      fontSize: 13,
      color: theme.textMuted,
    },
    habitRowRate: {
      minWidth: 36,
      textAlign: 'right',
    },
    resetBtn: {
      marginTop: 24,
    },
  });
}
