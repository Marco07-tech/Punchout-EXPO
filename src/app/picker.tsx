import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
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
import { TimedBanner } from '../components/TimedBanner';
import { isDateKey } from '../logic/dates';
import * as feedback from '../feedback/feedback';
import {
  filterItems,
  groupItems,
  libraryFor,
  pickerTexts,
  slipCount,
  slipLines,
  tally,
  toggleName,
} from '../logic/picker';
import { dayExercises } from '../logic/store';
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
import type { DateKey, Habit } from '../types';

export default function PickerScreen() {
  const { habitId, dayKey: rawDayKey } = useLocalSearchParams<{
    habitId?: string;
    dayKey?: string;
  }>();
  const { store, today } = useStore();

  const habit = useMemo(
    () => (typeof habitId === 'string' ? store.habits.find((h) => h.id === habitId) ?? null : null),
    [habitId, store.habits]
  );

  const targetDayKey = isDateKey(rawDayKey) ? rawDayKey : today;

  // If the habit does not exist, go back to Today without crashing.
  useEffect(() => {
    if (!habit) {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/');
      }
    }
  }, [habit]);

  if (!habit) {
    return null;
  }

  return (
    <PickerContent
      key={`${habit.id}:${targetDayKey}`}
      habit={habit}
      targetDayKey={targetDayKey}
    />
  );
}

function PickerContent({ habit, targetDayKey }: { habit: Habit; targetDayKey: DateKey }) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { store, setDayExercises, addCustomExercise, motionOn } = useStore();

  const library = useMemo(() => libraryFor(habit), [habit]);
  const groupNames = useMemo(() => Object.keys(library), [library]);
  const isStudy = Boolean(habit.category === 'Study' || habit.type === 'items');
  const texts = useMemo(() => pickerTexts(isStudy), [isStudy]);

  const [activeGroup, setActiveGroup] = useState<string>(() => groupNames[0] ?? '');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>(() =>
    dayExercises(store, targetDayKey, habit.id)
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalShakeKey, setModalShakeKey] = useState(0);
  const [saving, setSaving] = useState(false);

  const [banner, setBanner] = useState<string | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
    };
  }, []);

  const visibleItems = filterItems(
    groupItems(library, store.customExercises, activeGroup),
    search
  );

  const handleToggleItem = (name: string) => {
    const willBeChecked = !selected.includes(name);
    setSelected((prev) => toggleName(prev, name));
    feedback.tick(willBeChecked);
  };

  const handleConfirm = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const ok = await setDayExercises(habit.id, targetDayKey, selected);
      if (!ok) {
        feedback.error();
        if (bannerTimer.current) clearTimeout(bannerTimer.current);
        setBanner('Storage is full. Changes could not be saved.');
        bannerTimer.current = setTimeout(() => setBanner(null), 5000);
        return;
      }
      feedback.confirm();
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/');
      }
    } finally {
      setSaving(false);
    }
  };

  const openCustomModal = () => {
    setCustomDraft('');
    setModalError(null);
    setModalOpen(true);
  };

  const handleAddCustom = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await addCustomExercise(activeGroup, customDraft);
      if (!res.ok) {
        setModalError(res.reason ?? 'Could not add item.');
        setModalShakeKey((k) => k + 1);
        return;
      }
      if (res.name) {
        const addedName = res.name;
        setSelected((prev) => (prev.includes(addedName) ? prev : [...prev, addedName]));
      }
      setModalOpen(false);
      setCustomDraft('');
      setModalError(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <TimedBanner message={banner} topOffset={insets.top} />

      <ScreenHeader
        subtitle="Punchout"
        title={texts.title}
        left={
          <SquareIconButton
            icon={<HabitIcon name="back" size={20} />}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            accessibilityLabel="Back to Today"
          />
        }
        right={
          <View style={styles.headerBadge}>
            <HabitIcon name={isStudy ? 'book' : 'gym'} size={20} color={theme.onAccent} />
          </View>
        }
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 36 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
      >
        <Card shadowOffset={SHADOWS.md} style={styles.helperCard}>
          <Text style={styles.helperTitle}>{texts.helper}</Text>
          <Text style={styles.helperSub}>
            Items register to your daily checklist upon checkout.
          </Text>
        </Card>

        <Text style={styles.sectionLabel}>{texts.groupLabel}</Text>
        <View style={styles.chipWrap}>
          {groupNames.map((g) => {
            const isSelected = g === activeGroup;
            return (
              <HardShadow key={g} offset={SHADOWS.sm}>
                <Pressable
                  onPress={() => setActiveGroup(g)}
                  accessibilityRole="button"
                  accessibilityLabel={g}
                  accessibilityState={{ selected: isSelected }}
                  style={[styles.chip, isSelected && styles.groupChipSelected]}
                >
                  <Text
                    style={[styles.chipText, isSelected && styles.groupChipSelectedText]}
                  >
                    {g}
                  </Text>
                </Pressable>
              </HardShadow>
            );
          })}
        </View>

        <HardShadow offset={SHADOWS.sm} style={styles.searchWrap}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={texts.searchPlaceholder}
            placeholderTextColor={theme.textMuted}
            accessibilityLabel={texts.searchPlaceholder}
            style={styles.searchInput}
          />
        </HardShadow>

        <Text style={styles.sectionLabel}>[2] Available items ({activeGroup})</Text>
        <View style={styles.chipWrap}>
          {visibleItems.map((name) => {
            const isSelected = selected.includes(name);
            return (
              <HardShadow key={name} offset={SHADOWS.sm}>
                <Pressable
                  onPress={() => handleToggleItem(name)}
                  accessibilityRole="checkbox"
                  accessibilityLabel={name}
                  accessibilityState={{ checked: isSelected, selected: isSelected }}
                  style={[styles.chip, isSelected && styles.itemChipSelected]}
                >
                  <Text style={[styles.chipText, isSelected && styles.itemChipSelectedText]}>
                    {name}
                  </Text>
                </Pressable>
              </HardShadow>
            );
          })}
          <Pressable
            onPress={openCustomModal}
            accessibilityRole="button"
            accessibilityLabel="Add custom item"
            style={styles.dashedChip}
          >
            <Text style={styles.dashedChipText}>+ Add custom</Text>
          </Pressable>
        </View>

        <Card style={styles.slipCard}>
          <View style={styles.slipHeader}>
            <Text style={styles.slipTitle}>REGISTER SLIP TAPE</Text>
            <Chip label={slipCount(selected)} />
          </View>
          <View style={styles.dashRule} />
          {slipLines(selected).map((line) => (
            <View key={line} style={styles.slipRow}>
              <Text style={styles.slipLineText}>{line}</Text>
              <View style={styles.loggedBadge}>
                <Text style={styles.loggedText}>LOGGED</Text>
              </View>
            </View>
          ))}
          <View style={styles.tallyRow}>
            <Text style={styles.tallyText}>TOTAL ITEM TALLY:</Text>
            <Text style={styles.tallyText}>{tally(selected)}</Text>
          </View>
        </Card>

        <PrimaryButton
          label={texts.confirmLabel}
          disabled={saving}
          onPress={() => void handleConfirm()}
          accessibilityLabel={texts.confirmLabel}
          style={styles.confirmBtn}
        />

        <Text style={styles.policyFooter}>{texts.policyFooter}</Text>
      </ScrollView>

      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <Card style={styles.modalCard}>
            <Text style={styles.modalTitle}>{texts.addCustomPromptTitle}</Text>
            <HardShadow offset={SHADOWS.sm}>
              <TextInput
                value={customDraft}
                onChangeText={(t) => {
                  setCustomDraft(t);
                  setModalError(null);
                }}
                maxLength={40}
                autoFocus
                placeholder="Name (max 40 chars)"
                placeholderTextColor={theme.textMuted}
                accessibilityLabel={texts.addCustomPromptTitle}
                style={styles.searchInput}
              />
            </HardShadow>
            {modalError && (
              <ShakeBox shakeKey={modalShakeKey} motionOn={motionOn}>
                <Text style={styles.modalError}>{modalError}</Text>
              </ShakeBox>
            )}
            <View style={styles.modalActions}>
              <HardShadow offset={SHADOWS.sm} style={styles.flex1}>
                <Pressable
                  onPress={() => setModalOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  style={styles.cancelBtn}
                >
                  <Text style={styles.cancelBtnText}>CANCEL</Text>
                </Pressable>
              </HardShadow>
              <PrimaryButton
                label="Add"
                disabled={saving}
                onPress={() => void handleAddCustom()}
                accessibilityLabel="Add custom item"
                style={styles.flex1}
              />
            </View>
          </Card>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.bg,
    },
    headerBadge: {
      width: 44,
      height: 44,
      backgroundColor: theme.accent,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: 16,
      paddingTop: 14,
    },
    helperCard: {
      marginBottom: 4,
    },
    helperTitle: {
      fontFamily: FONTS.sansBold,
      fontSize: 15,
      color: theme.text,
    },
    helperSub: {
      marginTop: 4,
      fontFamily: FONTS.mono,
      fontSize: 12,
      color: theme.textMuted,
    },
    sectionLabel: {
      marginTop: 20,
      marginBottom: 10,
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.text,
      textTransform: 'uppercase',
      letterSpacing: 0.7,
    },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    chip: {
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      justifyContent: 'center',
    },
    groupChipSelected: {
      backgroundColor: theme.summaryBg,
    },
    itemChipSelected: {
      backgroundColor: theme.accent,
    },
    chipText: {
      fontFamily: FONTS.sansBold,
      fontSize: 13,
      color: theme.text,
      textTransform: 'uppercase',
    },
    groupChipSelectedText: {
      color: theme.summaryText,
    },
    itemChipSelectedText: {
      color: theme.onAccent,
    },
    dashedChip: {
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderStyle: 'dashed',
      borderColor: theme.border,
      justifyContent: 'center',
    },
    dashedChipText: {
      fontFamily: FONTS.sansBold,
      fontSize: 13,
      color: theme.text,
    },
    searchWrap: {
      marginTop: 18,
    },
    searchInput: {
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 12,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      fontFamily: FONTS.sansBold,
      fontSize: 15,
      color: theme.text,
    },
    slipCard: {
      marginTop: 20,
    },
    slipHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    slipTitle: {
      fontFamily: FONTS.sansBold,
      fontSize: 13,
      color: theme.text,
      letterSpacing: 0.7,
    },
    dashRule: {
      marginVertical: 10,
      borderTopWidth: 2,
      borderStyle: 'dashed',
      borderColor: theme.border,
    },
    slipRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 5,
    },
    slipLineText: {
      flex: 1,
      fontFamily: FONTS.mono,
      fontSize: 13,
      color: theme.text,
    },
    loggedBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      backgroundColor: theme.summaryBg,
    },
    loggedText: {
      fontFamily: FONTS.monoBold,
      fontSize: 11,
      color: theme.accent,
    },
    tallyRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 10,
      paddingTop: 10,
      borderTopWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    tallyText: {
      fontFamily: FONTS.monoBold,
      fontSize: 13,
      color: theme.text,
    },
    confirmBtn: {
      marginTop: 20,
    },
    policyFooter: {
      marginTop: 14,
      textAlign: 'center',
      fontFamily: FONTS.mono,
      fontSize: 11,
      color: theme.textMuted,
      letterSpacing: 0.8,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: theme.overlay,
      justifyContent: 'center',
      paddingHorizontal: 20,
    },
    modalCard: {
      width: '100%',
    },
    modalTitle: {
      marginBottom: 12,
      fontFamily: FONTS.sansBold,
      fontSize: 16,
      color: theme.text,
      textTransform: 'uppercase',
    },
    modalError: {
      marginTop: 8,
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.danger,
    },
    modalActions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 16,
    },
    flex1: {
      flex: 1,
    },
    cancelBtn: {
      minHeight: 48,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelBtnText: {
      fontFamily: FONTS.sansBold,
      fontSize: 15,
      color: theme.text,
      letterSpacing: 0.7,
    },
  });
}
