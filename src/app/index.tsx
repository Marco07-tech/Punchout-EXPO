import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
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
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { BottomNav } from '../components/BottomNav';
import { HabitCard } from '../components/HabitCard';
import { RollingNumber } from '../components/RollingNumber';
import { TimedBanner } from '../components/TimedBanner';
import { HalftoneCorner, SpeedLines, StampBurst } from '../components/comic';
import * as feedback from '../feedback/feedback';
import { canOpenBill, shouldAutoOpenBill } from '../logic/bill';
import { billOpenDelay, effectsFor, stampWordFor } from '../logic/comic';
import { formatDayHeading } from '../logic/dates';
import { entrancePlayed, staggerDelay } from '../logic/motion';
import { floatingBarLayout, shouldHideBar } from '../logic/tabBar';
import {
  allDoneToday,
  countCompleteDays,
  dayEntry,
  dayExercises,
  isHabitDone,
  lastWorkoutNames,
  scheduledOn,
} from '../logic/store';
import { computeBestStreak, computeHabitStreak, computeStreak, restDaysUsed } from '../logic/streaks';
import { useStore } from '../state/StoreContext';
import {
  BORDERS,
  Card,
  Chip,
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
import {
  DURATIONS,
  EASINGS,
  ENTRANCE_OFFSET_PX,
  STAGGER_MAX_ITEMS,
  STAGGER_STEP_MS,
} from '../theme/motion';
import type { Habit } from '../types';

const RING_CIRCUMFERENCE = 238.8;

interface HabitEntranceWrapProps {
  index: number;
  animateMode: 'stagger' | 'fade' | 'none';
  children: React.ReactNode;
}

const HabitEntranceWrap = React.memo(function HabitEntranceWrap({
  index,
  animateMode,
  children,
}: HabitEntranceWrapProps) {
  const [initialMode] = useState(animateMode);
  const opacity = useSharedValue(initialMode === 'none' ? 1 : 0);
  const translateY = useSharedValue(initialMode === 'stagger' ? ENTRANCE_OFFSET_PX : 0);

  useEffect(() => {
    if (initialMode === 'none') {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }
    const delay =
      initialMode === 'stagger' ? staggerDelay(index, STAGGER_STEP_MS, STAGGER_MAX_ITEMS) : 0;
    opacity.value = withDelay(
      delay,
      withTiming(1, { duration: DURATIONS.base, easing: EASINGS.easeOut })
    );
    if (initialMode === 'stagger') {
      translateY.value = withDelay(
        delay,
        withTiming(0, { duration: DURATIONS.base, easing: EASINGS.easeOut })
      );
    }
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(translateY);
    };
  }, [index, initialMode, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={animStyle}>{children}</Animated.View>;
});

export default function TodayScreen() {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const barLayout = useMemo(
    () => floatingBarLayout({ bottom: insets.bottom }, screenWidth),
    [insets.bottom, screenWidth]
  );
  const {
    store,
    today,
    comicLevel,
    motionOn,
    pendingBanner,
    setPendingBanner,
    toggleHabit,
    repeatLastWorkout,
    deleteHabit,
  } = useStore();
  const reduceMotion = useReducedMotion();
  const effects = useMemo(
    () => effectsFor(comicLevel, Boolean(reduceMotion)),
    [comicLevel, reduceMotion]
  );

  const [banner, setBanner] = useState<string | null>(null);
  const [stampVisible, setStampVisible] = useState(false);
  const [tabBarVisible, setTabBarVisible] = useState(true);
  const lastScrollY = useRef(0);
  const stampScale = useSharedValue(1);
  const stampOpacity = useSharedValue(0);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const billTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const billOpeningRef = useRef(false);
  const togglingKeysRef = useRef<Set<string>>(new Set());

  const hideStamp = useCallback(() => {
    cancelAnimation(stampScale);
    cancelAnimation(stampOpacity);
    stampOpacity.set(0);
    setStampVisible(false);
  }, [stampScale, stampOpacity]);

  const clearBillTimer = useCallback(() => {
    if (billTimer.current !== null) {
      clearTimeout(billTimer.current);
      billTimer.current = null;
    }
    hideStamp();
  }, [hideStamp]);

  useEffect(() => {
    return () => {
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
      clearBillTimer();
    };
  }, [clearBillTimer]);

  // Cancel any pending auto-open when leaving Today, and reset open guard on return.
  useFocusEffect(
    useCallback(() => {
      billOpeningRef.current = false;
      setTabBarVisible(true);
      return () => {
        clearBillTimer();
      };
    }, [clearBillTimer])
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

  const showBanner = useCallback((msg: string, ms = 2500) => {
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    setBanner(msg);
    bannerTimer.current = setTimeout(() => setBanner(null), ms);
  }, []);

  useEffect(() => {
    if (!pendingBanner) return;
    const timer = setTimeout(() => {
      setPendingBanner(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [pendingBanner, setPendingBanner]);

  const openBill = useCallback(() => {
    clearBillTimer();
    if (billOpeningRef.current) return;
    billOpeningRef.current = true;
    router.push('/bill');
  }, [clearBillTimer]);

  const {
    scheduled,
    total,
    done,
    pct,
    ratio,
    allDone,
    streak,
    bestStreak,
    restUsed,
    orderNumber,
  } = useMemo(() => {
    const sched = scheduledOn(store, today);
    const tot = sched.length;
    const dn = sched.filter((h) => isHabitDone(store, h, today)).length;
    return {
      scheduled: sched,
      total: tot,
      done: dn,
      pct: tot > 0 ? Math.round((dn / tot) * 100) : 0,
      ratio: tot > 0 ? dn / tot : 0,
      allDone: canOpenBill(store, today),
      streak: computeStreak(store, today),
      bestStreak: computeBestStreak(store, today),
      restUsed: restDaysUsed(store, today),
      orderNumber: String(countCompleteDays(store)).padStart(4, '0'),
    };
  }, [store, today]);

  const handleToggle = useCallback(
    async (habitId: string, exerciseName?: string) => {
      const lockKey = `${habitId}:${exerciseName ?? ''}`;
      if (togglingKeysRef.current.has(lockKey)) return;
      togglingKeysRef.current.add(lockKey);
      try {
        clearBillTimer();
        const doneBefore = allDoneToday(store, today);
        const habit = store.habits.find((h) => h.id === habitId);
        const wasChecked = habit
          ? exerciseName
            ? Boolean(dayEntry(store, today, habit.id)?.[exerciseName])
            : isHabitDone(store, habit, today)
          : false;
        const { ok, doneAfter } = await toggleHabit(habitId, exerciseName);
        if (!ok) {
          feedback.error();
          showBanner('Storage is full. Changes could not be saved.', 5000);
          return;
        }
        feedback.tick(!wasChecked);
        if (shouldAutoOpenBill(doneBefore, doneAfter)) {
          feedback.dayComplete();
          if (effects.completionStamp) {
            AccessibilityInfo.announceForAccessibility('Day complete');
            setStampVisible(true);
            if (effects.animations && motionOn) {
              cancelAnimation(stampScale);
              cancelAnimation(stampOpacity);
              stampScale.set(0.3);
              stampOpacity.set(1);
              stampScale.set(withSpring(1, { damping: 10, stiffness: 220 }));
              stampOpacity.set(withDelay(680, withTiming(0, { duration: 200 })));
            } else {
              stampScale.set(1);
              stampOpacity.set(1);
            }
          }
          billTimer.current = setTimeout(() => {
            hideStamp();
            openBill();
          }, billOpenDelay(effects));
        }
      } finally {
        togglingKeysRef.current.delete(lockKey);
      }
    },
    [
      clearBillTimer,
      store,
      today,
      toggleHabit,
      showBanner,
      effects,
      motionOn,
      stampScale,
      stampOpacity,
      hideStamp,
      openBill,
    ]
  );

  const stampAnimStyle = useAnimatedStyle(() => ({
    opacity: stampOpacity.value,
    transform: [{ scale: stampScale.value }],
  }));

  const handleRepeat = useCallback(
    async (habitId: string) => {
      clearBillTimer();
      const ok = await repeatLastWorkout(habitId, today);
      if (!ok) {
        feedback.error();
        showBanner('Storage is full. Changes could not be saved.', 5000);
        return;
      }
      feedback.tap();
    },
    [clearBillTimer, repeatLastWorkout, today, showBanner]
  );

  const handleChooseItems = useCallback(
    (habitId: string) => {
      feedback.tap();
      router.push({ pathname: '/picker', params: { habitId, dayKey: today } });
    },
    [today]
  );

  const handleAdd = useCallback(() => {
    feedback.tap();
    router.push('/habit-form');
  }, []);

  const handleEdit = useCallback((habitId: string) => {
    feedback.tap();
    router.push({ pathname: '/habit-form', params: { id: habitId } });
  }, []);

  const handleDelete = useCallback(
    (habit: Habit) => {
      Alert.alert(`Delete "${habit.name}"?`, undefined, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const ok = await deleteHabit(habit.id);
              if (!ok) {
                feedback.error();
                showBanner('Storage is full. Changes could not be saved.', 5000);
                return;
              }
              feedback.remove();
            })();
          },
        },
      ]);
    },
    [deleteHabit, showBanner]
  );

  const [shouldPlayEntrance] = useState(() => !entrancePlayed.has('today') && motionOn);
  const [initialIds] = useState(() => new Set(scheduled.map((h) => h.id)));
  useEffect(() => {
    entrancePlayed.mark('today');
  }, []);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <TimedBanner message={banner ?? pendingBanner} topOffset={insets.top} />

      <ScreenHeader
        subtitle="Punchout"
        title="Today"
        background={
          effects.headerHalftone ? (
            <HalftoneCorner corner="tr" step={10} maxRadius={3.2} reach={140} />
          ) : undefined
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
        <View style={styles.metaRow}>
          <Text style={styles.metaDate}>{formatDayHeading(today)}</Text>
          <View style={styles.orderBadge}>
            <Text style={styles.orderText}>ORDER #{orderNumber}</Text>
          </View>
        </View>

        <HardShadow offset={SHADOWS.lg} style={styles.summaryShadow}>
          <View style={styles.summaryCard}>
            <View
              style={styles.ringBox}
              accessibilityLabel={`${pct} percent complete`}
              accessible
            >
              <Svg
                width="100%"
                height="100%"
                viewBox="0 0 100 100"
                style={styles.ringSvg}
              >
                <Circle
                  cx={50}
                  cy={50}
                  r={38}
                  fill="none"
                  stroke={theme.surfaceAlt}
                  strokeWidth={14}
                />
                <Circle
                  cx={50}
                  cy={50}
                  r={38}
                  fill="none"
                  stroke={theme.accent}
                  strokeWidth={14}
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={RING_CIRCUMFERENCE * (1 - ratio)}
                />
              </Svg>
              <View style={styles.pctOverlay}>
                <Text style={styles.pctValue}>{pct}%</Text>
                <Text style={styles.pctFrac}>
                  {done}/{total}
                </Text>
              </View>
            </View>

            <View style={styles.summaryInfo}>
              <Text style={styles.doneHeading}>
                {done} of {total} done
              </Text>
              <View style={styles.streakRowWrap}>
                <Text style={styles.streakTextBase}>Streak: </Text>
                <RollingNumber
                  value={streak}
                  motionOn={motionOn}
                  lineHeight={18}
                  style={styles.streakBlue}
                />
                <Text style={styles.streakTextBase}>
                  {' '}
                  {streak === 1 ? 'day' : 'days'}
                  {'  '}•{'  '}Best:{' '}
                  <Text style={styles.streakBlue}>
                    {bestStreak} {bestStreak === 1 ? 'day' : 'days'}
                  </Text>
                </Text>
              </View>
              <Chip label={`Rest days used: ${restUsed} of 2`} style={styles.restChip} />
              {allDone && (
                <PrimaryButton
                  label="Today's bill"
                  small
                  icon={<HabitIcon name="receipt" size={16} color={theme.onAccent} />}
                  onPress={openBill}
                  accessibilityLabel="Today's bill"
                  style={styles.billBtn}
                />
              )}
            </View>
          </View>
        </HardShadow>

        <View style={styles.manifestRow}>
          <Text style={styles.manifestLeft}>Daily manifest ({total} items)</Text>
          <Text style={styles.manifestRight}>Punch to register</Text>
        </View>

        {scheduled.length > 0 ? (
          scheduled.map((h, idx) => {
            const entry = dayEntry(store, today, h.id) ?? {};
            const items = dayExercises(store, today, h.id);
            const canRepeat = Boolean(lastWorkoutNames(store, h.id, today));
            const isInitial = initialIds.has(h.id);
            const animateMode: 'stagger' | 'fade' | 'none' = !motionOn
              ? 'none'
              : shouldPlayEntrance && isInitial
                ? 'stagger'
                : isInitial
                  ? 'none'
                  : 'fade';
            return (
              <HabitEntranceWrap key={h.id} index={idx} animateMode={animateMode}>
                <HabitCard
                  habit={h}
                  done={isHabitDone(store, h, today)}
                  streak={computeHabitStreak(store, h, today)}
                  items={items}
                  itemTicks={entry}
                  canRepeat={canRepeat}
                  effects={effects}
                  motionOn={motionOn}
                  onToggleNormal={handleToggle}
                  onToggleItem={handleToggle}
                  onChooseItems={handleChooseItems}
                  onRepeat={handleRepeat}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                />
              </HabitEntranceWrap>
            );
          })
        ) : (
          <Card style={styles.emptyCard}>
            {effects.headerHalftone && (
              <HalftoneCorner corner="br" step={10} maxRadius={2.6} reach={100} />
            )}
            {store.habits.length > 0 ? (
              <Text style={styles.emptyText}>
                No habits due today. {store.habits.length}{' '}
                {store.habits.length === 1 ? 'habit is' : 'habits are'} scheduled on other days.
              </Text>
            ) : (
              <>
                <Text style={styles.emptyText}>Tap + to add your first habit.</Text>
                <PrimaryButton
                  label="Add your first habit"
                  onPress={handleAdd}
                  accessibilityLabel="Add your first habit"
                  style={styles.emptyBtn}
                />
              </>
            )}
          </Card>
        )}

        <View style={styles.punchFooter}>
          <HabitIcon name="receipt" size={18} />
          <Text style={styles.punchLabel}>END OF DAY PUNCHOUT: 23:59</Text>
          <Text style={styles.punchPending}>{total - done} PENDING</Text>
        </View>
      </ScrollView>

      <BottomNav
        bottomInset={insets.bottom}
        activeTab="home"
        visible={tabBarVisible}
        onAdd={handleAdd}
        onStats={() => {
          feedback.tap();
          router.push('/stats');
        }}
      />

      {stampVisible && (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.stampOverlay, stampAnimStyle]}
        >
          {effects.animations && (
            <SpeedLines
              width={280}
              height={280}
              count={22}
              innerRadius={65}
              outerRadius={140}
              lineWidth={7}
              seed={today}
              style={styles.stampSpeedLines}
            />
          )}
          <StampBurst word={stampWordFor(today)} size={190} seed={today} />
        </Animated.View>
      )}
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
    metaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 14,
      gap: 8,
    },
    metaDate: {
      flex: 1,
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.7,
    },
    orderBadge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      backgroundColor: theme.accent,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    orderText: {
      fontFamily: FONTS.monoBold,
      fontSize: 12,
      color: theme.onAccent,
      letterSpacing: 1.2,
    },
    summaryShadow: {
      marginBottom: 4,
    },
    summaryCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      padding: 16,
      backgroundColor: theme.summaryBg,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    ringBox: {
      width: 92,
      height: 92,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      position: 'relative',
    },
    ringSvg: {
      transform: [{ rotate: '-90deg' }],
    },
    pctOverlay: {
      position: 'absolute',
      inset: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pctValue: {
      fontFamily: FONTS.sansBold,
      fontSize: 18,
      color: theme.text,
      lineHeight: 20,
    },
    pctFrac: {
      fontFamily: FONTS.monoBold,
      fontSize: 11,
      color: theme.textMuted,
    },
    summaryInfo: {
      flex: 1,
      minWidth: 0,
    },
    doneHeading: {
      fontFamily: FONTS.sansBold,
      fontSize: 22,
      color: theme.summaryText,
      textTransform: 'uppercase',
      letterSpacing: -0.3,
      lineHeight: 26,
    },
    streakRowWrap: {
      marginTop: 4,
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
    },
    streakTextBase: {
      fontFamily: FONTS.sans,
      fontSize: 13,
      lineHeight: 18,
      color: theme.summaryText,
    },
    streakLine: {
      marginTop: 4,
      fontFamily: FONTS.sans,
      fontSize: 13,
      color: theme.summaryText,
    },
    streakBlue: {
      fontFamily: FONTS.sansBold,
      color: theme.accent,
      textTransform: 'uppercase',
    },
    restChip: {
      marginTop: 8,
    },
    billBtn: {
      marginTop: 10,
      alignSelf: 'flex-start',
    },
    manifestRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 20,
      marginBottom: 12,
      paddingBottom: 8,
      borderBottomWidth: BORDERS.standard,
      borderBottomColor: theme.border,
    },
    manifestLeft: {
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.text,
      textTransform: 'uppercase',
      letterSpacing: 0.7,
    },
    manifestRight: {
      fontFamily: FONTS.sans,
      fontSize: 12,
      color: theme.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    emptyCard: {
      alignItems: 'center',
      marginBottom: 12,
      overflow: 'hidden',
    },
    emptyText: {
      fontFamily: FONTS.sansBold,
      fontSize: 14,
      color: theme.text,
      textTransform: 'uppercase',
      textAlign: 'center',
      letterSpacing: 0.6,
    },
    emptyBtn: {
      marginTop: 14,
      width: '100%',
    },
    punchFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 6,
      padding: 14,
      borderWidth: BORDERS.standard,
      borderStyle: 'dashed',
      borderColor: theme.border,
    },
    punchLabel: {
      flex: 1,
      fontFamily: FONTS.monoBold,
      fontSize: 11,
      color: theme.textMuted,
      letterSpacing: 0.4,
    },
    punchPending: {
      fontFamily: FONTS.monoBold,
      fontSize: 12,
      color: theme.text,
    },
    stampOverlay: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 90,
    },
    stampSpeedLines: {
      position: 'absolute',
    },
  });
}
