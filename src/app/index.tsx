import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { BottomNav } from '../components/BottomNav';
import { HabitCard } from '../components/HabitCard';
import { RollingNumber } from '../components/RollingNumber';
import { TimedBanner } from '../components/TimedBanner';
import * as feedback from '../feedback/feedback';
import { BILL_AUTO_OPEN_DELAY_MS, canOpenBill, shouldAutoOpenBill } from '../logic/bill';
import { formatDayHeading } from '../logic/dates';
import { entrancePlayed, staggerDelay } from '../logic/motion';
import { floatingBarLayout, shouldHideBar } from '../logic/tabBar';
import {
  MAX_NOTE_LENGTH,
  allDoneToday,
  countCompleteDays,
  dayEntry,
  dayExercises,
  habitNote,
  isHabitDone,
  isHabitHandled,
  isHabitSkipped,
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
    motionOn,
    tourDone,
    completeTour,
    pendingBanner,
    setPendingBanner,
    toggleHabit,
    toggleSkip,
    setHabitNote,
    moveHabitOrder,
    repeatLastWorkout,
    deleteHabit,
  } = useStore();

  const [banner, setBanner] = useState<string | null>(null);
  const [tabBarVisible, setTabBarVisible] = useState(true);
  const [reordering, setReordering] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [noteModalHabit, setNoteModalHabit] = useState<Habit | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const lastScrollY = useRef(0);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const billTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const billOpeningRef = useRef(false);
  const togglingKeysRef = useRef<Set<string>>(new Set());

  const clearBillTimer = useCallback(() => {
    if (billTimer.current !== null) {
      clearTimeout(billTimer.current);
      billTimer.current = null;
    }
  }, []);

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
          AccessibilityInfo.announceForAccessibility('Day complete');
          billTimer.current = setTimeout(() => {
            openBill();
          }, BILL_AUTO_OPEN_DELAY_MS);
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
      openBill,
    ]
  );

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

  const handleToggleSkip = useCallback(
    async (habitId: string) => {
      clearBillTimer();
      const doneBefore = allDoneToday(store, today);
      const wasSkipped = isHabitSkipped(store, habitId, today);
      const ok = await toggleSkip(habitId);
      if (!ok) {
        feedback.error();
        showBanner('Storage is full. Changes could not be saved.', 5000);
        return;
      }
      feedback.tap();
      if (!wasSkipped && !doneBefore) {
        const list = scheduledOn(store, today);
        const allHandledAfter =
          list.length > 0 &&
          list.every((h) => (h.id === habitId ? true : isHabitHandled(store, h, today)));
        if (allHandledAfter) {
          feedback.dayComplete();
          AccessibilityInfo.announceForAccessibility('Day complete');
          billTimer.current = setTimeout(() => {
            openBill();
          }, BILL_AUTO_OPEN_DELAY_MS);
        }
      }
    },
    [clearBillTimer, openBill, showBanner, store, today, toggleSkip]
  );

  const handleOpenNote = useCallback(
    (habit: Habit) => {
      feedback.tap();
      setNoteDraft(habitNote(store, habit.id, today));
      setNoteModalHabit(habit);
    },
    [store, today]
  );

  const handleSaveNote = useCallback(async () => {
    if (!noteModalHabit || savingNote) return;
    setSavingNote(true);
    try {
      const ok = await setHabitNote(noteModalHabit.id, noteDraft);
      if (!ok) {
        feedback.error();
        showBanner('Storage is full. Changes could not be saved.', 5000);
        return;
      }
      feedback.confirm();
      setNoteModalHabit(null);
      setNoteDraft('');
    } finally {
      setSavingNote(false);
    }
  }, [noteDraft, noteModalHabit, savingNote, setHabitNote, showBanner]);

  const handleMoveHabit = useCallback(
    async (habitId: string, direction: 'up' | 'down') => {
      const ok = await moveHabitOrder(habitId, direction);
      if (!ok) {
        feedback.error();
        showBanner('Storage is full. Changes could not be saved.', 5000);
        return;
      }
      feedback.tap();
    },
    [moveHabitOrder, showBanner]
  );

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
          {scheduled.length > 1 ? (
            <Pressable
              onPress={() => {
                feedback.tap();
                setReordering((prev) => !prev);
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={reordering ? 'Done reordering' : 'Reorder habits'}
            >
              <Text style={styles.reorderLink}>
                {reordering ? 'DONE' : 'REORDER'}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.manifestRight}>Punch to register</Text>
          )}
        </View>

        {scheduled.length > 0 ? (
          scheduled.map((h, idx) => {
            const entry = dayEntry(store, today, h.id) ?? {};
            const items = dayExercises(store, today, h.id);
            const canRepeat = Boolean(lastWorkoutNames(store, h.id, today));
            const skipped = isHabitSkipped(store, h.id, today);
            const note = habitNote(store, h.id, today);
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
                  skipped={skipped}
                  note={note}
                  streak={computeHabitStreak(store, h, today)}
                  items={items}
                  itemTicks={entry}
                  canRepeat={canRepeat}
                  reordering={reordering}
                  canMoveUp={idx > 0}
                  canMoveDown={idx < scheduled.length - 1}
                  motionOn={motionOn}
                  onToggleNormal={handleToggle}
                  onToggleItem={handleToggle}
                  onToggleSkip={(id) => void handleToggleSkip(id)}
                  onEditNote={handleOpenNote}
                  onMove={(id, dir) => void handleMoveHabit(id, dir)}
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

      {!tourDone && (
        <View pointerEvents="box-none" style={styles.tourOverlay}>
          <HardShadow
            offset={SHADOWS.md}
            style={[
              styles.tourCardWrap,
              tourStep === 0
                ? { bottom: barLayout.bottomOffset + barLayout.barHeight + 18 }
                : tourStep === 2
                  ? { top: insets.top + 68 }
                  : { top: insets.top + 220 },
            ]}
          >
            <View style={styles.tourCard}>
              <Text style={styles.tourArrow}>
                {tourStep === 0 ? '↓' : tourStep === 1 ? '↑' : '↗'}
              </Text>
              <Text style={styles.tourTitle}>
                {tourStep === 0
                  ? '1/3 • Add your first habit'
                  : tourStep === 1
                    ? '2/3 • Check off, skip, or add a note'
                    : '3/3 • Pull the cord for Dark mode'}
              </Text>
              <Text style={styles.tourBody}>
                {tourStep === 0
                  ? 'Tap the + button below to create a daily habit and set a reminder.'
                  : tourStep === 1
                    ? 'Tick habits here. Use Skip today to protect your streak, or + Note to print on your bill.'
                    : 'Open Settings (top right) and pull the hanging cord to switch Light and Dark.'}
              </Text>
              <View style={styles.tourActions}>
                <Pressable
                  onPress={() => {
                    feedback.tap();
                    void completeTour();
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Skip tour"
                  style={styles.tourSkipBtn}
                >
                  <Text style={styles.tourSkipText}>SKIP</Text>
                </Pressable>
                <PrimaryButton
                  label={tourStep < 2 ? 'Next' : 'Got it'}
                  small
                  onPress={() => {
                    feedback.tap();
                    if (tourStep < 2) {
                      setTourStep((s) => s + 1);
                    } else {
                      void completeTour();
                    }
                  }}
                  accessibilityLabel={tourStep < 2 ? 'Next tour step' : 'Finish tour'}
                />
              </View>
            </View>
          </HardShadow>
        </View>
      )}

      <Modal
        visible={noteModalHabit !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteModalHabit(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <Card style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {noteModalHabit ? `Note for ${noteModalHabit.name}` : 'Note'}
            </Text>
            <HardShadow offset={SHADOWS.sm}>
              <TextInput
                value={noteDraft}
                onChangeText={setNoteDraft}
                maxLength={MAX_NOTE_LENGTH}
                autoFocus
                placeholder="e.g. 5 km run or Chapter 4"
                placeholderTextColor={theme.textMuted}
                accessibilityLabel="Habit note"
                style={styles.noteInput}
              />
            </HardShadow>
            <View style={styles.modalActions}>
              <HardShadow offset={SHADOWS.sm} style={styles.flex1}>
                <Pressable
                  onPress={() => setNoteModalHabit(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel note"
                  style={styles.cancelBtn}
                >
                  <Text style={styles.cancelBtnText}>CANCEL</Text>
                </Pressable>
              </HardShadow>
              <PrimaryButton
                label="Save"
                disabled={savingNote}
                onPress={() => void handleSaveNote()}
                accessibilityLabel="Save note"
                style={styles.flex1}
              />
            </View>
          </Card>
        </KeyboardAvoidingView>
      </Modal>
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
    reorderLink: {
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.text,
      letterSpacing: 0.7,
      textDecorationLine: 'underline',
    },
    tourOverlay: {
      ...StyleSheet.absoluteFill,
      zIndex: 85,
      paddingHorizontal: 16,
    },
    tourCardWrap: {
      position: 'absolute',
      left: 16,
      right: 16,
    },
    tourCard: {
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      padding: 14,
    },
    tourArrow: {
      fontFamily: FONTS.sansBold,
      fontSize: 20,
      color: theme.text,
      marginBottom: 4,
    },
    tourTitle: {
      fontFamily: FONTS.sansBold,
      fontSize: 15,
      color: theme.text,
    },
    tourBody: {
      fontFamily: FONTS.mono,
      fontSize: 12,
      lineHeight: 17,
      color: theme.textMuted,
      marginTop: 4,
    },
    tourActions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
    },
    tourSkipBtn: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    tourSkipText: {
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.textMuted,
      letterSpacing: 0.8,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: theme.overlay,
      justifyContent: 'center',
      padding: 20,
    },
    modalCard: {
      padding: 18,
    },
    modalTitle: {
      fontFamily: FONTS.sansBold,
      fontSize: 16,
      color: theme.text,
      marginBottom: 12,
    },
    noteInput: {
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 12,
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      fontFamily: FONTS.sansBold,
      fontSize: 15,
      color: theme.text,
    },
    modalActions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 14,
    },
    flex1: {
      flex: 1,
    },
    cancelBtn: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    cancelBtnText: {
      fontFamily: FONTS.sansBold,
      fontSize: 14,
      color: theme.text,
    },
  });
}
