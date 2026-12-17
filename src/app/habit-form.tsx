import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ShakeBox } from '../components/ShakeBox';
import * as feedback from '../feedback/feedback';
import { pad2 } from '../logic/dates';
import {
  getExactAlarmStatus,
  maybeAskPermissionOnFirstHabitSave,
} from '../notifications/permission';
import {
  loadExactAlarmBannerShown,
  saveExactAlarmBannerShown,
} from '../storage/storage';
import {
  applyCategoryChange,
  defaultFormValues,
  formFromHabit,
  savedMessage,
  validateHabitForm,
  type HabitFormValues,
} from '../logic/habitForm';
import { isIntervalCat } from '../logic/reminders';
import { catIcon } from '../logic/store';
import { useStore } from '../state/StoreContext';
import {
  BORDERS,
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
import type { Habit, HabitCategory, IntervalUnit } from '../types';
import { CATEGORIES } from '../types';

type TimeField = 'reminder' | 'windowFrom' | 'windowTo';

const DAY_LABELS = [
  { day: 0, short: 'M', full: 'Monday' },
  { day: 1, short: 'T', full: 'Tuesday' },
  { day: 2, short: 'W', full: 'Wednesday' },
  { day: 3, short: 'T', full: 'Thursday' },
  { day: 4, short: 'F', full: 'Friday' },
  { day: 5, short: 'S', full: 'Saturday' },
  { day: 6, short: 'S', full: 'Sunday' },
] as const;

function timeStringToDate(hhmm: string): Date {
  const [hh, mm] = hhmm.split(':').map(Number);
  const d = new Date(2026, 0, 1, Number.isFinite(hh) ? hh : 7, Number.isFinite(mm) ? mm : 15, 0);
  return d;
}

function dateToTimeString(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export default function HabitFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { store } = useStore();

  const isEditParam = typeof id === 'string' && id.length > 0;
  const editingHabit = useMemo(
    () => (isEditParam ? store.habits.find((h) => h.id === id) ?? null : null),
    [isEditParam, id, store.habits]
  );

  // If the edit route receives an ID that does not exist, go back without crashing.
  useEffect(() => {
    if (isEditParam && !editingHabit) {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/');
      }
    }
  }, [isEditParam, editingHabit]);

  if (isEditParam && !editingHabit) {
    return null;
  }

  return <HabitFormContent key={editingHabit ? editingHabit.id : 'new'} editingHabit={editingHabit} />;
}

function HabitFormContent({ editingHabit }: { editingHabit: Habit | null }) {
  const insets = useSafeAreaInsets();
  const { theme, mode } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    store,
    today,
    addHabit,
    updateHabit,
    setHabitArchived,
    setPendingBanner,
    refreshNotificationStatus,
    motionOn,
  } = useStore();

  const [values, setValues] = useState<HabitFormValues>(() =>
    editingHabit ? formFromHabit(editingHabit) : defaultFormValues()
  );
  const [lastAutoName, setLastAutoName] = useState<string>(() =>
    editingHabit ? editingHabit.name : 'Water'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorShakeKey, setErrorShakeKey] = useState(0);
  const [activeTimeField, setActiveTimeField] = useState<TimeField | null>(null);
  const [saving, setSaving] = useState(false);

  const isEditing = Boolean(editingHabit);
  const intervalMode = isIntervalCat(values.category);

  const handleSelectCategory = (cat: HabitCategory) => {
    const res = applyCategoryChange(values, cat, lastAutoName);
    setValues(res.values);
    setLastAutoName(res.lastAutoName);
    setErrorMsg(null);
  };

  const toggleDay = (day: number) => {
    setValues((prev) => {
      const exists = prev.days.includes(day);
      const nextDays = exists
        ? prev.days.filter((d) => d !== day)
        : [...prev.days, day].sort((a, b) => a - b);
      return { ...prev, days: nextDays };
    });
    setErrorMsg(null);
  };

  const handleTimeChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    const field = activeTimeField;
    if (Platform.OS === 'android') {
      setActiveTimeField(null);
    }
    if (event.type === 'dismissed' || !selectedDate || !field) return;
    const formatted = dateToTimeString(selectedDate);
    setValues((prev) => ({ ...prev, [field]: formatted }));
  };

  const handleSave = async () => {
    if (saving) return;
    const err = validateHabitForm(values, store.habits.length, isEditing);
    if (err) {
      setErrorMsg(err);
      setErrorShakeKey((k) => k + 1);
      feedback.error();
      return;
    }

    setSaving(true);
    try {
      const ok = isEditing && editingHabit
        ? await updateHabit(editingHabit.id, values)
        : await addHabit(values);

      if (!ok) {
        setErrorMsg('Storage is full. Changes could not be saved.');
        setErrorShakeKey((k) => k + 1);
        feedback.error();
        return;
      }

      feedback.confirm();

      const isFirstHabit = !isEditing && store.habits.length === 0;
      const perm = await maybeAskPermissionOnFirstHabitSave();
      await refreshNotificationStatus();
      if (perm.deniedNow) {
        setPendingBanner('Notifications are off. Reminders will not appear.');
      } else if (isFirstHabit && perm.status === 'granted') {
        const exactStatus = await getExactAlarmStatus();
        const alreadyShown = await loadExactAlarmBannerShown();
        if (exactStatus !== 'ALLOWED' && !alreadyShown) {
          await saveExactAlarmBannerShown();
          setPendingBanner('Allow exact alarms in Settings so reminders arrive on time.');
        } else {
          const msg = savedMessage(values.days, today);
          if (msg) {
            setPendingBanner(msg);
          }
        }
      } else {
        const msg = savedMessage(values.days, today);
        if (msg) {
          setPendingBanner(msg);
        }
      }

      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!editingHabit || saving) return;
    setSaving(true);
    try {
      const nextArchived = !editingHabit.archived;
      const ok = await setHabitArchived(editingHabit.id, nextArchived);
      if (!ok) {
        setErrorMsg('Storage is full. Changes could not be saved.');
        setErrorShakeKey((k) => k + 1);
        feedback.error();
        return;
      }
      feedback.confirm();
      setPendingBanner(nextArchived ? `Archived "${editingHabit.name}"` : `Restored "${editingHabit.name}"`);
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScreenHeader
        subtitle="Punchout"
        title={isEditing ? 'Edit habit' : 'New habit'}
        left={
          <SquareIconButton
            icon={<HabitIcon name="back" size={20} />}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            accessibilityLabel="Back to Today"
          />
        }
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 36 + insets.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.statusRow}>
          <Text style={styles.statusCode}>ITEM REGISTRATION // MOD. 0042</Text>
          <View style={styles.statusTag}>
            <Text style={styles.statusTagText}>
              {isEditing ? 'STATUS: EDITING' : 'STATUS: NEW ENTRY'}
            </Text>
          </View>
        </View>

        <View style={styles.labelRow}>
          <Text style={styles.label}>HABIT NAME</Text>
          <Text style={styles.labelSub}>REQ*</Text>
        </View>
        <HardShadow offset={SHADOWS.sm}>
          <TextInput
            value={values.name}
            onChangeText={(text) => {
              setValues((prev) => ({ ...prev, name: text }));
              setErrorMsg(null);
            }}
            maxLength={100}
            placeholder="e.g. Read for 30 minutes"
            placeholderTextColor={theme.textMuted}
            accessibilityLabel="Habit name"
            style={styles.input}
          />
        </HardShadow>

        <View style={styles.labelRow}>
          <Text style={styles.label}>CHOOSE CATEGORY</Text>
        </View>
        <View style={styles.catGrid}>
          {CATEGORIES.map((cat) => {
            const selected = values.category === cat;
            return (
              <HardShadow key={cat} offset={SHADOWS.sm} style={styles.catTileWrap}>
                <Pressable
                  onPress={() => handleSelectCategory(cat)}
                  accessibilityRole="radio"
                  accessibilityLabel={`Category ${cat}`}
                  accessibilityState={{ checked: selected }}
                  style={[styles.catTile, selected && styles.selectedBg]}
                >
                  <HabitIcon
                    name={catIcon(cat)}
                    size={20}
                    color={selected ? theme.onAccent : theme.text}
                  />
                  <Text
                    style={[styles.catLabel, selected && styles.selectedText]}
                    maxFontSizeMultiplier={1.3}
                    numberOfLines={2}
                  >
                    {cat}
                  </Text>
                </Pressable>
              </HardShadow>
            );
          })}
        </View>

        <View style={styles.labelRow}>
          <Text style={styles.label}>SELECT DAYS</Text>
          <Text style={styles.labelSub}>TAP TO TURN ON OR OFF</Text>
        </View>
        <View style={styles.presetRow}>
          <HardShadow offset={SHADOWS.sm}>
            <Pressable
              onPress={() => {
                setValues((prev) => ({ ...prev, days: [0, 1, 2, 3, 4, 5, 6] }));
                setErrorMsg(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Select every day"
              style={styles.presetChip}
            >
              <Text style={styles.presetText}>EVERY DAY</Text>
            </Pressable>
          </HardShadow>
          <HardShadow offset={SHADOWS.sm}>
            <Pressable
              onPress={() => {
                setValues((prev) => ({ ...prev, days: [0, 1, 2, 3, 4] }));
                setErrorMsg(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Select weekdays"
              style={styles.presetChip}
            >
              <Text style={styles.presetText}>WEEKDAYS</Text>
            </Pressable>
          </HardShadow>
          <HardShadow offset={SHADOWS.sm}>
            <Pressable
              onPress={() => {
                setValues((prev) => ({ ...prev, days: [] }));
                setErrorMsg(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear selected days"
              style={styles.presetChip}
            >
              <Text style={styles.presetText}>CLEAR</Text>
            </Pressable>
          </HardShadow>
        </View>

        <View style={styles.daysGrid}>
          {DAY_LABELS.map(({ day, short, full }) => {
            const selected = values.days.includes(day);
            return (
              <HardShadow key={day} offset={SHADOWS.sm} style={styles.dayWrap}>
                <Pressable
                  onPress={() => toggleDay(day)}
                  accessibilityRole="checkbox"
                  accessibilityLabel={full}
                  accessibilityState={{ checked: selected }}
                  style={[styles.dayChip, selected && styles.selectedBg]}
                >
                  <Text style={[styles.dayText, selected && styles.selectedText]}>{short}</Text>
                </Pressable>
              </HardShadow>
            );
          })}
        </View>

        {values.category !== 'Gym' && values.category !== 'Study' && (
          <View>
            <View style={styles.labelRow}>
              <Text style={styles.label}>DAILY TARGET</Text>
              <Text style={styles.labelSub}>1 = CHECKBOX • 2+ = COUNTER</Text>
            </View>
            <View style={styles.presetRow}>
              {['1', '2', '3', '5', '8'].map((n) => {
                const selected = (values.targetCount || '1') === n;
                return (
                  <HardShadow key={n} offset={SHADOWS.sm}>
                    <Pressable
                      onPress={() => {
                        feedback.tap();
                        setValues((prev) => ({ ...prev, targetCount: n }));
                      }}
                      accessibilityRole="radio"
                      accessibilityLabel={`Daily target ${n}`}
                      accessibilityState={{ checked: selected }}
                      style={[styles.presetChip, selected && styles.selectedBg]}
                    >
                      <Text style={[styles.presetText, selected && styles.selectedText]}>
                        {n === '1' ? '1 (CHECK)' : `${n}x`}
                      </Text>
                    </Pressable>
                  </HardShadow>
                );
              })}
            </View>
          </View>
        )}

        <View>
          <View style={styles.labelRow}>
            <Text style={styles.label}>WEEKLY GOAL</Text>
            <Text style={styles.labelSub}>OPTIONAL FLEXIBLE TARGET</Text>
          </View>
          <View style={styles.presetRow}>
            {([undefined, 2, 3, 4, 5, 6] as const).map((goal) => {
              const selected = values.weeklyGoal === goal;
              return (
                <HardShadow key={goal ?? 'all'} offset={SHADOWS.sm}>
                  <Pressable
                    onPress={() => {
                      feedback.tap();
                      setValues((prev) => ({ ...prev, weeklyGoal: goal }));
                    }}
                    accessibilityRole="radio"
                    accessibilityLabel={goal ? `${goal} times per week` : 'Every scheduled day'}
                    accessibilityState={{ checked: selected }}
                    style={[styles.presetChip, selected && styles.selectedBg]}
                  >
                    <Text style={[styles.presetText, selected && styles.selectedText]}>
                      {goal ? `${goal}/WK` : 'ALL'}
                    </Text>
                  </Pressable>
                </HardShadow>
              );
            })}
          </View>
        </View>

        {values.category === 'Gym' && (
          <HardShadow offset={SHADOWS.md} style={styles.noteWrap}>
            <View style={styles.noteBox}>
              <HabitIcon name="info" size={18} />
              <Text style={styles.noteText}>
                Gym habits allow a maximum of 2 rest days per week before the streak resets.
              </Text>
            </View>
          </HardShadow>
        )}

        {intervalMode ? (
          <View>
            <View style={styles.labelRow}>
              <Text style={styles.label}>REMIND ME EVERY</Text>
            </View>
            <View style={styles.row2}>
              <HardShadow offset={SHADOWS.sm} style={styles.flex1}>
                <TextInput
                  value={values.intervalNum}
                  onChangeText={(text) => {
                    setValues((prev) => ({ ...prev, intervalNum: text.replace(/[^0-9]/g, '') }));
                    setErrorMsg(null);
                  }}
                  keyboardType="number-pad"
                  accessibilityLabel="Interval amount"
                  style={styles.input}
                />
              </HardShadow>
              <View style={styles.unitToggle}>
                {(['minutes', 'hours'] as const).map((unit: IntervalUnit) => {
                  const selected = values.intervalUnit === unit;
                  return (
                    <HardShadow key={unit} offset={SHADOWS.sm} style={styles.flex1}>
                      <Pressable
                        onPress={() => {
                          setValues((prev) => ({ ...prev, intervalUnit: unit }));
                          setErrorMsg(null);
                        }}
                        accessibilityRole="radio"
                        accessibilityLabel={`Interval unit ${unit}`}
                        accessibilityState={{ checked: selected }}
                        style={[styles.unitBtn, selected && styles.selectedBg]}
                      >
                        <Text style={[styles.unitText, selected && styles.selectedText]}>
                          {unit.toUpperCase()}
                        </Text>
                      </Pressable>
                    </HardShadow>
                  );
                })}
              </View>
            </View>

            <View style={styles.labelRow}>
              <Text style={styles.label}>TIME WINDOW</Text>
            </View>
            <View style={styles.row2}>
              <HardShadow offset={SHADOWS.sm} style={styles.flex1}>
                <Pressable
                  onPress={() => setActiveTimeField('windowFrom')}
                  accessibilityRole="button"
                  accessibilityLabel={`Reminder start time ${values.windowFrom}`}
                  style={styles.timeBtn}
                >
                  <Text style={styles.timeCaption}>FROM</Text>
                  <Text style={styles.timeValue}>{values.windowFrom}</Text>
                </Pressable>
              </HardShadow>
              <HardShadow offset={SHADOWS.sm} style={styles.flex1}>
                <Pressable
                  onPress={() => setActiveTimeField('windowTo')}
                  accessibilityRole="button"
                  accessibilityLabel={`Reminder end time ${values.windowTo}`}
                  style={styles.timeBtn}
                >
                  <Text style={styles.timeCaption}>TO</Text>
                  <Text style={styles.timeValue}>{values.windowTo}</Text>
                </Pressable>
              </HardShadow>
            </View>
          </View>
        ) : (
          <View>
            <View style={styles.labelRow}>
              <Text style={styles.label}>REMINDER TIME</Text>
            </View>
            <HardShadow offset={SHADOWS.sm}>
              <Pressable
                onPress={() => setActiveTimeField('reminder')}
                accessibilityRole="button"
                accessibilityLabel={`Reminder time ${values.reminder}`}
                style={styles.timeBtn}
              >
                <Text style={styles.timeValue}>{values.reminder}</Text>
              </Pressable>
            </HardShadow>

            <View style={styles.alarmRow}>
              <Text style={styles.label}>ALARM</Text>
              <HardShadow offset={SHADOWS.sm}>
                <Pressable
                  onPress={() => {
                    feedback.tap();
                    setValues((prev) => ({ ...prev, alarm: !prev.alarm }));
                  }}
                  accessibilityRole="switch"
                  accessibilityLabel="Alarm"
                  accessibilityState={{ checked: values.alarm }}
                  style={[styles.alarmChip, values.alarm && styles.selectedBg]}
                >
                  <Text style={[styles.alarmChipText, values.alarm && styles.selectedText]}>
                    {values.alarm ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>
              </HardShadow>
            </View>
            <Text style={styles.alarmHint}>
              {Platform.OS === 'ios'
                ? 'Plays an alarm sound at the reminder time when your iPhone is not muted or in Focus mode.'
                : 'Rings for about 4 seconds at the reminder time. Gym and Study alarms also ring when the phone is silent. Other alarms vibrate strongly when the phone is on vibrate.'}
            </Text>
          </View>
        )}

        {activeTimeField !== null && (
          <View style={styles.pickerContainer}>
            <DateTimePicker
              value={timeStringToDate(values[activeTimeField])}
              mode="time"
              is24Hour
              themeVariant={mode}
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={handleTimeChange}
            />
            {Platform.OS === 'ios' && (
              <PrimaryButton
                label="Done"
                small
                onPress={() => setActiveTimeField(null)}
                accessibilityLabel="Done picking time"
              />
            )}
          </View>
        )}

        {errorMsg && (
          <ShakeBox shakeKey={errorShakeKey} motionOn={motionOn} style={styles.noteWrap}>
            <HardShadow offset={SHADOWS.md}>
              <View style={styles.errorBox} accessibilityLiveRegion="polite">
                <HabitIcon name="info" color={theme.danger} size={18} />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            </HardShadow>
          </ShakeBox>
        )}

        <PrimaryButton
          label={isEditing ? 'Save changes' : 'Save habit'}
          icon={<HabitIcon name="receipt" size={20} color={theme.onAccent} />}
          disabled={saving}
          onPress={() => void handleSave()}
          accessibilityLabel={isEditing ? 'Save changes' : 'Save habit'}
          style={styles.saveBtn}
        />

        {isEditing && editingHabit && (
          <Pressable
            onPress={() => void handleToggleArchive()}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel={editingHabit.archived ? 'Restore habit' : 'Archive habit'}
            style={({ pressed }) => [styles.archiveBtn, pressed && styles.archiveBtnPressed]}
          >
            <Text style={styles.archiveBtnText}>
              {editingHabit.archived ? 'RESTORE HABIT' : 'ARCHIVE HABIT (KEEP HISTORY)'}
            </Text>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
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
    statusRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
    },
    statusCode: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      color: theme.textMuted,
      letterSpacing: 0.6,
    },
    statusTag: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.tag,
      borderColor: theme.border,
    },
    statusTagText: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      color: theme.text,
      letterSpacing: 0.5,
    },
    labelRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 20,
      marginBottom: 8,
    },
    label: {
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.text,
      letterSpacing: 0.7,
    },
    labelSub: {
      fontFamily: FONTS.sans,
      fontSize: 11,
      color: theme.textMuted,
      letterSpacing: 0.5,
    },
    input: {
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 12,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      fontFamily: FONTS.sansBold,
      fontSize: 16,
      color: theme.text,
    },
    catGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    catTileWrap: {
      width: '23%',
      minWidth: 74,
    },
    catTile: {
      minHeight: 68,
      paddingHorizontal: 4,
      paddingVertical: 10,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    selectedBg: {
      backgroundColor: theme.accent,
    },
    selectedText: {
      color: theme.onAccent,
    },
    catLabel: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      color: theme.text,
      textTransform: 'uppercase',
      textAlign: 'center',
    },
    presetRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 8,
    },
    presetChip: {
      minHeight: 44,
      paddingHorizontal: 12,
      justifyContent: 'center',
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    presetText: {
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.text,
      letterSpacing: 0.6,
    },
    daysGrid: {
      flexDirection: 'row',
      gap: 4,
    },
    dayWrap: {
      flex: 1,
    },
    dayChip: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    dayText: {
      fontFamily: FONTS.sansBold,
      fontSize: 15,
      color: theme.text,
    },
    noteWrap: {
      marginTop: 14,
    },
    noteBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      padding: 12,
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    noteText: {
      flex: 1,
      fontFamily: FONTS.sans,
      fontSize: 13,
      color: theme.text,
      lineHeight: 18,
    },
    row2: {
      flexDirection: 'row',
      gap: 10,
      alignItems: 'center',
    },
    flex1: {
      flex: 1,
    },
    unitToggle: {
      flex: 1.5,
      flexDirection: 'row',
      gap: 8,
    },
    unitBtn: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      paddingHorizontal: 6,
    },
    unitText: {
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.text,
      letterSpacing: 0.5,
    },
    timeBtn: {
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    timeCaption: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      color: theme.textMuted,
      letterSpacing: 0.6,
    },
    timeValue: {
      fontFamily: FONTS.monoBold,
      fontSize: 16,
      color: theme.text,
    },
    pickerContainer: {
      marginTop: 12,
      padding: 8,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      backgroundColor: theme.dangerBg,
      borderWidth: BORDERS.standard,
      borderColor: theme.danger,
    },
    errorText: {
      flex: 1,
      fontFamily: FONTS.sansBold,
      fontSize: 13,
      color: theme.danger,
    },
    saveBtn: {
      marginTop: 24,
    },
    archiveBtn: {
      marginTop: 12,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    archiveBtnPressed: {
      opacity: 0.75,
    },
    archiveBtnText: {
      fontFamily: FONTS.monoBold,
      fontSize: 12,
      letterSpacing: 0.8,
      color: theme.textMuted,
    },
    alarmRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 18,
      minHeight: 44,
    },
    alarmChip: {
      minWidth: 68,
      minHeight: 44,
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    alarmChipText: {
      fontFamily: FONTS.sansBold,
      fontSize: 13,
      letterSpacing: 0.8,
      color: theme.text,
    },
    alarmHint: {
      fontFamily: FONTS.mono,
      fontSize: 11,
      lineHeight: 16,
      color: theme.textMuted,
      marginTop: 8,
    },
  });
}
