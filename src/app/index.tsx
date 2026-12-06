import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { BottomNav } from '../components/BottomNav';
import { HabitCard } from '../components/HabitCard';
import { TimedBanner } from '../components/TimedBanner';
import * as feedback from '../feedback/feedback';
import {
  BILL_AUTO_OPEN_DELAY_MS,
  canOpenBill,
  shouldAutoOpenBill,
} from '../logic/bill';
import { formatDayHeading } from '../logic/dates';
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
  COLORS,
  Card,
  Chip,
  FONTS,
  HabitIcon,
  HardShadow,
  PrimaryButton,
  SHADOWS,
  ScreenHeader,
  SquareIconButton,
} from '../theme';
import type { Habit } from '../types';

const RING_CIRCUMFERENCE = 238.8;

export default function TodayScreen() {
  const insets = useSafeAreaInsets();
  const {
    store,
    today,
    pendingBanner,
    setPendingBanner,
    toggleHabit,
    repeatLastWorkout,
    deleteHabit,
  } = useStore();
  const [banner, setBanner] = useState<string | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const billTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const billOpeningRef = useRef(false);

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
      return () => {
        clearBillTimer();
      };
    }, [clearBillTimer])
  );

  const showBanner = useCallback((msg: string, ms = 2500) => {
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    setBanner(msg);
    bannerTimer.current = setTimeout(() => setBanner(null), ms);
  }, []);

  useEffect(() => {
    if (pendingBanner) {
      showBanner(pendingBanner, 5000);
      setPendingBanner(null);
    }
  }, [pendingBanner, setPendingBanner, showBanner]);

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
        billTimer.current = setTimeout(() => {
          openBill();
        }, BILL_AUTO_OPEN_DELAY_MS);
      }
    },
    [clearBillTimer, store, today, toggleHabit, showBanner, openBill]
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
      feedback.click();
    },
    [clearBillTimer, repeatLastWorkout, today, showBanner]
  );

  const handleChooseItems = useCallback(
    (habitId: string) => {
      feedback.click();
      router.push({ pathname: '/picker', params: { habitId, dayKey: today } });
    },
    [today]
  );

  const handleAdd = useCallback(() => {
    feedback.click();
    router.push('/habit-form');
  }, []);

  const handleEdit = useCallback((habitId: string) => {
    feedback.click();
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

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <TimedBanner message={banner} topOffset={insets.top} />

      <ScreenHeader
        subtitle="Punchout"
        title="Today"
        right={
          <SquareIconButton
            dark
            icon={<HabitIcon name="user" color={COLORS.paper} size={20} />}
            onPress={() => {
              feedback.click();
              router.push('/settings');
            }}
            accessibilityLabel="Settings"
          />
        }
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 110 + insets.bottom },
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
                  stroke={COLORS.paper}
                  strokeWidth={14}
                />
                <Circle
                  cx={50}
                  cy={50}
                  r={38}
                  fill="none"
                  stroke={COLORS.blue}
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
              <Text style={styles.streakLine}>
                Streak:{' '}
                <Text style={styles.streakBlue}>
                  {streak} {streak === 1 ? 'day' : 'days'}
                </Text>
                {'  '}•{'  '}Best:{' '}
                <Text style={styles.streakBlue}>
                  {bestStreak} {bestStreak === 1 ? 'day' : 'days'}
                </Text>
              </Text>
              <Chip label={`Rest days used: ${restUsed} of 2`} style={styles.restChip} />
              {allDone && (
                <PrimaryButton
                  label="Today's bill"
                  small
                  icon={<HabitIcon name="receipt" size={16} />}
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
          scheduled.map((h) => {
            const entry = dayEntry(store, today, h.id) ?? {};
            const items = dayExercises(store, today, h.id);
            const canRepeat = Boolean(lastWorkoutNames(store, h.id, today));
            return (
              <HabitCard
                key={h.id}
                habit={h}
                done={isHabitDone(store, h, today)}
                streak={computeHabitStreak(store, h, today)}
                items={items}
                itemTicks={entry}
                canRepeat={canRepeat}
                onToggleNormal={() => void handleToggle(h.id)}
                onToggleItem={(itemName) => void handleToggle(h.id, itemName)}
                onChooseItems={() => handleChooseItems(h.id)}
                onRepeat={() => void handleRepeat(h.id)}
                onEdit={() => handleEdit(h.id)}
                onDelete={() => handleDelete(h)}
              />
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
        onAdd={handleAdd}
        onStats={() => {
          feedback.click();
          router.push('/stats');
        }}
        onSettings={() => {
          feedback.click();
          router.push('/settings');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.paper,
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
    color: COLORS.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  orderBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: COLORS.blue,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
  },
  orderText: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    color: COLORS.ink,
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
    backgroundColor: COLORS.ink,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
  },
  ringBox: {
    width: 92,
    height: 92,
    backgroundColor: COLORS.white,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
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
    color: COLORS.ink,
    lineHeight: 20,
  },
  pctFrac: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    color: COLORS.ink,
  },
  summaryInfo: {
    flex: 1,
    minWidth: 0,
  },
  doneHeading: {
    fontFamily: FONTS.sansBold,
    fontSize: 22,
    color: COLORS.paper,
    textTransform: 'uppercase',
    letterSpacing: -0.3,
    lineHeight: 26,
  },
  streakLine: {
    marginTop: 4,
    fontFamily: FONTS.sans,
    fontSize: 13,
    color: COLORS.paper,
  },
  streakBlue: {
    fontFamily: FONTS.sansBold,
    color: COLORS.blue,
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
    borderBottomColor: COLORS.ink,
  },
  manifestLeft: {
    fontFamily: FONTS.sansBold,
    fontSize: 12,
    color: COLORS.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  manifestRight: {
    fontFamily: FONTS.sans,
    fontSize: 12,
    color: COLORS.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  emptyCard: {
    alignItems: 'center',
    marginBottom: 12,
  },
  emptyText: {
    fontFamily: FONTS.sansBold,
    fontSize: 14,
    color: COLORS.ink,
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
    borderColor: COLORS.ink,
  },
  punchLabel: {
    flex: 1,
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    color: COLORS.ink,
    letterSpacing: 0.4,
  },
  punchPending: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    color: COLORS.ink,
  },
});
