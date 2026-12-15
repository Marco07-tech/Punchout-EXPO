import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { router, useFocusEffect } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PullCord, useThemeReveal } from '../components/PullCord';
import { TimedBanner, useTimedBanner } from '../components/TimedBanner';
import * as feedback from '../feedback/feedback';
import { getAudioProblems, getLoadedPlayerCount, type AudioProblem } from '../feedback/sound';
import type { ComicLevel } from '../logic/comic';
import {
  firstItemDriftSeconds,
  formatDiagnosticLine,
  formatDiagnosticsReport,
  formatLocalDateTime,
  formatUtcOffset,
  getTimezoneName,
  type ScheduledDiagnosticItem,
} from '../logic/diagnostics';
import { planAll, type PlannedItem } from '../logic/nudges';
import { MAX_IMPORT_BYTES } from '../logic/store';
import {
  getExactAlarmStatus,
  openBatteryOptimizationSettings,
  openExactAlarmSettings,
  type ExactAlarmStatus,
} from '../notifications/permission';
import {
  getScheduledDiagnostics,
  getSyncDiagnostics,
  sendTestAlarm,
  sendTestNudge,
  sendTestReminder,
  syncNotifications,
  type SyncDiagnosticsSnapshot,
} from '../notifications/scheduler';
import { useStore } from '../state/StoreContext';
import type { SoundName } from '../tools/synth';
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
  type ThemeMode,
  type ThemePreference,
} from '../theme';

const APPEARANCE_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'SYSTEM' },
  { value: 'light', label: 'LIGHT' },
  { value: 'dark', label: 'DARK' },
];

const SOUND_LEVEL_OPTIONS: { value: feedback.SoundLevel; label: string }[] = [
  { value: 'soft', label: 'SOFT' },
  { value: 'normal', label: 'NORMAL' },
  { value: 'loud', label: 'LOUD' },
];

const COMIC_LEVEL_OPTIONS: { value: ComicLevel; label: string }[] = [
  { value: 'off', label: 'OFF' },
  { value: 'light', label: 'LIGHT' },
  { value: 'full', label: 'FULL' },
];

const SOUND_CHECK_ITEMS: { name: SoundName; label: string }[] = [
  { name: 'tick-on', label: 'Tick on' },
  { name: 'tick-off', label: 'Tick off' },
  { name: 'confirm', label: 'Confirm' },
  { name: 'delete', label: 'Delete' },
  { name: 'error', label: 'Error' },
  { name: 'bill-ding', label: 'Bill ding' },
];

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { theme, preference, setPreference } = useTheme();
  const { triggerReveal, cancelReveal } = useThemeReveal();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    store,
    settings,
    hasUndo,
    refreshHasUndo,
    notificationStatus,
    refreshNotificationStatus,
    requestNotifications,
    nudgesEnabled,
    setNudgesEnabled,
    soundLevel,
    setSoundLevel,
    comicLevel,
    setComicLevel,
    motionSetting,
    setMotionSetting,
    setSound,
    setVibration,
    exportBackupText,
    restoreFromText,
    confirmRestore,
    undoRestore,
  } = useStore();
  const { banner, showBanner, dismissBanner } = useTimedBanner();

  const [backupOpen, setBackupOpen] = useState(false);
  const [soundCheckOpen, setSoundCheckOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [exactAlarmStatus, setExactAlarmStatus] = useState<ExactAlarmStatus>('UNKNOWN');
  const [plannedDiag, setPlannedDiag] = useState<PlannedItem[]>([]);
  const [scheduledDiag, setScheduledDiag] = useState<ScheduledDiagnosticItem[]>([]);
  const [syncDiag, setSyncDiag] = useState<SyncDiagnosticsSnapshot>(() => getSyncDiagnostics());
  const [resyncing, setResyncing] = useState(false);
  const [loadedPlayers, setLoadedPlayers] = useState(() => getLoadedPlayerCount());
  const [audioProblems, setAudioProblems] = useState<readonly AudioProblem[]>(() =>
    getAudioProblems()
  );
  const [exportNote, setExportNote] = useState('');
  const [importText, setImportText] = useState('');
  const [importNote, setImportNote] = useState('');
  const [busy, setBusy] = useState(false);

  const refreshSoundDiagnostics = useCallback(() => {
    setLoadedPlayers(getLoadedPlayerCount());
    setAudioProblems(getAudioProblems());
  }, []);

  const refreshReminderDiagnostics = useCallback(async () => {
    const now = new Date();
    const [exact, scheduled] = await Promise.all([
      getExactAlarmStatus(),
      getScheduledDiagnostics(),
    ]);
    setExactAlarmStatus(exact);
    setPlannedDiag(planAll(store, now, nudgesEnabled));
    setScheduledDiag(scheduled);
    setSyncDiag(getSyncDiagnostics());
  }, [store, nudgesEnabled]);

  // Close collapsible sections and refresh undo/notification state each time Settings opens.
  useFocusEffect(
    useCallback(() => {
      setBackupOpen(false);
      setSoundCheckOpen(false);
      setDiagnosticsOpen(false);
      refreshSoundDiagnostics();
      void refreshHasUndo();
      void refreshNotificationStatus();
      void refreshReminderDiagnostics();
    }, [
      refreshHasUndo,
      refreshNotificationStatus,
      refreshSoundDiagnostics,
      refreshReminderDiagnostics,
    ])
  );

  // Refresh exact-alarm status and diagnostics when returning from system Settings.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshNotificationStatus();
        void refreshReminderDiagnostics();
      }
    });
    return () => sub.remove();
  }, [refreshNotificationStatus, refreshReminderDiagnostics]);

  const goBack = useCallback(() => {
    feedback.tap();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, []);

  const handleSelectPreference = useCallback(
    async (next: ThemePreference) => {
      feedback.tap();
      cancelReveal();
      const ok = await setPreference(next);
      if (!ok) {
        feedback.error();
        showBanner('Storage is full. Changes could not be saved.', 4000);
      }
    },
    [cancelReveal, setPreference, showBanner]
  );

  const handleCordToggle = useCallback(
    async (anchor: { x: number; y: number }, nextMode: ThemeMode): Promise<boolean> => {
      let saveFailed = false;
      const ok = await triggerReveal(anchor, async () => {
        const saved = await setPreference(nextMode);
        if (!saved) {
          saveFailed = true;
        }
        return saved;
      });
      if (saveFailed) {
        feedback.error();
        showBanner('Storage is full. Changes could not be saved.', 4000);
      }
      return ok;
    },
    [setPreference, showBanner, triggerReveal]
  );

  const handleToggleSound = useCallback(async () => {
    const next = !settings.sound;
    const ok = await setSound(next);
    if (!ok) {
      feedback.error();
      showBanner('Storage is full. Changes could not be saved.', 4000);
      return;
    }
    if (next) {
      feedback.click();
    }
  }, [setSound, settings.sound, showBanner]);

  const handleToggleVibration = useCallback(async () => {
    const next = !settings.vibration;
    const ok = await setVibration(next);
    if (!ok) {
      feedback.error();
      showBanner('Storage is full. Changes could not be saved.', 4000);
      return;
    }
    feedback.tap();
  }, [setVibration, settings.vibration, showBanner]);

  const handleAllowNotifications = useCallback(async () => {
    feedback.tap();
    await requestNotifications();
  }, [requestNotifications]);

  const handleOpenSystemSettings = useCallback(() => {
    feedback.tap();
    void Linking.openSettings();
  }, []);

  const handleOpenExactAlarms = useCallback(() => {
    feedback.tap();
    void openExactAlarmSettings();
  }, []);

  const handleOpenBatterySettings = useCallback(() => {
    feedback.tap();
    void openBatteryOptimizationSettings();
  }, []);

  const handleResyncNow = useCallback(async () => {
    if (resyncing) return;
    feedback.tap();
    setResyncing(true);
    try {
      await syncNotifications(store, nudgesEnabled, new Date());
      await refreshReminderDiagnostics();
      showBanner('Reminders re-synced', 2500);
    } finally {
      setResyncing(false);
    }
  }, [resyncing, store, nudgesEnabled, refreshReminderDiagnostics, showBanner]);

  const timezoneName = useMemo(() => getTimezoneName(), []);
  const utcOffset = useMemo(() => formatUtcOffset(new Date()), []);
  const driftSeconds = useMemo(
    () => firstItemDriftSeconds(plannedDiag, scheduledDiag),
    [plannedDiag, scheduledDiag]
  );

  const handleCopyDiagnostics = useCallback(async () => {
    feedback.tap();
    const report = formatDiagnosticsReport({
      notificationStatus,
      exactAlarmStatus,
      timezoneName,
      utcOffset,
      lastSyncAt: syncDiag.lastSyncAt,
      lastPlannedCount: syncDiag.lastPlannedCount,
      lastScheduledCount: syncDiag.lastScheduledCount,
      syncProblems: syncDiag.syncProblems,
      planned: plannedDiag,
      scheduled: scheduledDiag,
    });
    try {
      const copied = await Clipboard.setStringAsync(report);
      showBanner(copied ? 'Diagnostics copied to clipboard' : 'Could not copy diagnostics', 2500);
    } catch {
      showBanner('Could not copy diagnostics', 2500);
    }
  }, [
    notificationStatus,
    exactAlarmStatus,
    timezoneName,
    utcOffset,
    syncDiag,
    plannedDiag,
    scheduledDiag,
    showBanner,
  ]);

  const handleToggleNudges = useCallback(async () => {
    const next = !nudgesEnabled;
    const ok = await setNudgesEnabled(next);
    if (!ok) {
      feedback.error();
      showBanner('Storage is full. Changes could not be saved.', 4000);
      return;
    }
    feedback.tap();
  }, [nudgesEnabled, setNudgesEnabled, showBanner]);

  const handleTestReminder = useCallback(async () => {
    feedback.tap();
    const ok = await sendTestReminder(store);
    await refreshNotificationStatus();
    if (!ok) {
      showBanner('Enable notifications to send a test.', 3000);
      return;
    }
    showBanner('Test reminder arriving in 5s', 2500);
  }, [store, refreshNotificationStatus, showBanner]);

  const handleTestNudge = useCallback(async () => {
    feedback.tap();
    const ok = await sendTestNudge();
    await refreshNotificationStatus();
    if (!ok) {
      showBanner('Enable notifications to send a test.', 3000);
      return;
    }
    showBanner('Test nudge arriving in 5s', 2500);
  }, [refreshNotificationStatus, showBanner]);

  const handleTestAlarm = useCallback(
    async (loud: boolean) => {
      feedback.tap();
      const ok = await sendTestAlarm(store, loud);
      await refreshNotificationStatus();
      if (!ok) {
        showBanner('Enable notifications to send a test.', 3000);
        return;
      }
      showBanner('Test alarm arriving in 5s', 2500);
    },
    [store, refreshNotificationStatus, showBanner]
  );

  const reminderStatusLabel =
    notificationStatus === 'granted'
      ? 'ON'
      : notificationStatus === 'denied'
        ? 'OFF'
        : 'NOT ASKED';

  const handleExport = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setExportNote('');
    const { filename, text } = exportBackupText();
    const tempFile = new File(Paths.cache, filename);

    try {
      try {
        if (tempFile.exists) {
          tempFile.delete();
        }
        tempFile.create();
        await tempFile.write(text);
      } catch {
        setExportNote('Export failed. Please try again.');
        return;
      }

      let copied = false;
      try {
        copied = await Clipboard.setStringAsync(text);
      } catch {
        copied = false;
      }

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        if (copied) {
          setExportNote(
            'Copied backup to clipboard. File sharing is not available on this device.'
          );
        } else {
          setExportNote('File sharing is not available and clipboard was blocked.');
        }
        return;
      }

      await Sharing.shareAsync(tempFile.uri, {
        mimeType: 'application/json',
        dialogTitle: filename,
        UTI: 'public.json',
      });

      if (copied) {
        setExportNote(`Exported ${filename} and copied to clipboard.`);
      } else {
        setExportNote(
          `Exported ${filename}. The clipboard was blocked, so use the saved file.`
        );
      }
    } catch {
      setExportNote('Export failed. Please try again.');
    } finally {
      try {
        if (tempFile.exists) {
          tempFile.delete();
        }
      } catch {
        // Ignore temp file cleanup errors.
      }
      setBusy(false);
    }
  }, [busy, exportBackupText]);

  const handleImportText = useCallback(
    (rawText: string, clearInputOnSuccess: boolean) => {
      setImportNote('');
      const result = restoreFromText(rawText);
      if (!result.ok) {
        setImportNote(result.msg);
        return;
      }

      Alert.alert('This replaces all data on this device. Continue?', undefined, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const ok = await confirmRestore(result.parsed);
              if (!ok) {
                setImportNote('Storage is full. Restore failed.');
                return;
              }
              if (clearInputOnSuccess) {
                setImportText('');
              }
              setImportNote('Restore complete.');
            })();
          },
        },
      ]);
    },
    [restoreFromText, confirmRestore]
  );

  const handleImportFile = useCallback(async () => {
    if (busy) return;
    setImportNote('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets || picked.assets.length === 0) {
        return;
      }
      const asset = picked.assets[0];
      if (typeof asset.size === 'number' && asset.size > MAX_IMPORT_BYTES) {
        setImportNote('Backup file is too large (max 512 KB).');
        return;
      }
      const file = new File(asset.uri);
      const content = await file.text();
      handleImportText(content, false);
    } catch {
      setImportNote('Could not read the selected file.');
    }
  }, [busy, handleImportText]);

  const handleUndoRestore = useCallback(async () => {
    const ok = await undoRestore();
    if (ok) {
      setImportNote('Undone last restore.');
    } else {
      setImportNote('Could not undo last restore.');
    }
  }, [undoRestore]);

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
        title="Settings"
        left={
          <SquareIconButton
            icon={<HabitIcon name="back" size={20} />}
            onPress={goBack}
            accessibilityLabel="Close settings"
          />
        }
      />

      <PullCord onToggle={handleCordToggle} />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(28, insets.bottom + 16) },
          ]}
        >
          <Card style={styles.card}>
            <View style={styles.appearanceBlock}>
              <Text style={styles.label}>APPEARANCE</Text>
              <View style={styles.appearanceRow}>
                {APPEARANCE_OPTIONS.map((opt) => {
                  const selected = preference === opt.value;
                  return (
                    <HardShadow key={opt.value} offset={SHADOWS.sm} style={styles.appearanceWrap}>
                      <Pressable
                        onPress={() => void handleSelectPreference(opt.value)}
                        accessibilityRole="button"
                        accessibilityLabel={`Appearance ${opt.label}`}
                        accessibilityState={{ selected }}
                        style={({ pressed }) => [
                          styles.appearanceChip,
                          selected && styles.toggleChipOn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.toggleChipText,
                            selected && styles.toggleChipTextOn,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    </HardShadow>
                  );
                })}
              </View>
              <Text style={styles.appearanceNote}>
                Pull the cord to switch between Light and Dark. This sets Light or Dark and turns System off.
              </Text>
            </View>

            <View style={[styles.appearanceBlock, styles.settingRowSpaced]}>
              <Text style={styles.label}>COMIC EFFECTS</Text>
              <View style={styles.appearanceRow}>
                {COMIC_LEVEL_OPTIONS.map((opt) => {
                  const selected = comicLevel === opt.value;
                  return (
                    <HardShadow key={opt.value} offset={SHADOWS.sm} style={styles.appearanceWrap}>
                      <Pressable
                        onPress={() => {
                          feedback.tap();
                          void setComicLevel(opt.value);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Comic effects ${opt.label}`}
                        accessibilityState={{ selected }}
                        style={({ pressed }) => [
                          styles.appearanceChip,
                          selected && styles.toggleChipOn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.toggleChipText,
                            selected && styles.toggleChipTextOn,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    </HardShadow>
                  );
                })}
              </View>
              <Text style={styles.appearanceNote}>
                Pull the cord to switch between Light and Dark. This sets Light or Dark and turns System off.
              </Text>
            </View>
            <Text style={styles.noteLine}>
              Decorations are only drawn behind headers and backgrounds, never behind text. Choose Off for a calm look.
            </Text>

            <View style={[styles.appearanceBlock, styles.settingRowSpaced]}>
              <Text style={styles.label}>MOTION</Text>
              <View style={styles.appearanceRow}>
                {[
                  { value: true, label: 'ON' },
                  { value: false, label: 'OFF' },
                ].map((opt) => {
                  const selected = motionSetting === opt.value;
                  return (
                    <HardShadow key={opt.label} offset={SHADOWS.sm} style={styles.appearanceWrap}>
                      <Pressable
                        onPress={() => {
                          feedback.tap();
                          void setMotionSetting(opt.value);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Motion ${opt.label}`}
                        accessibilityState={{ selected }}
                        style={({ pressed }) => [
                          styles.appearanceChip,
                          selected && styles.toggleChipOn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.toggleChipText,
                            selected && styles.toggleChipTextOn,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    </HardShadow>
                  );
                })}
              </View>
              <Text style={styles.appearanceNote}>
                Pull the cord to switch between Light and Dark. This sets Light or Dark and turns System off.
              </Text>
            </View>
            <Text style={styles.noteLine}>
              Smooth movement. Turns off automatically when the phone&apos;s Reduce Motion setting is on.
            </Text>

            <View style={[styles.settingRow, styles.settingRowSpaced]}>
              <Text style={styles.label}>SOUND</Text>
              <HardShadow offset={SHADOWS.sm}>
                <Pressable
                  onPress={() => void handleToggleSound()}
                  accessibilityRole="switch"
                  accessibilityLabel="Sound"
                  accessibilityState={{ checked: settings.sound }}
                  style={({ pressed }) => [
                    styles.toggleChip,
                    settings.sound && styles.toggleChipOn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.toggleChipText,
                      settings.sound && styles.toggleChipTextOn,
                    ]}
                  >
                    {settings.sound ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>
              </HardShadow>
            </View>

            <View style={[styles.appearanceBlock, styles.settingRowSpaced]}>
              <Text style={styles.label}>SOUND LEVEL</Text>
              <View style={styles.appearanceRow}>
                {SOUND_LEVEL_OPTIONS.map((opt) => {
                  const selected = soundLevel === opt.value;
                  return (
                    <HardShadow key={opt.value} offset={SHADOWS.sm} style={styles.appearanceWrap}>
                      <Pressable
                        onPress={() => {
                          void setSoundLevel(opt.value);
                          feedback.confirm();
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Sound level ${opt.label}`}
                        accessibilityState={{ selected }}
                        style={({ pressed }) => [
                          styles.appearanceChip,
                          selected && styles.toggleChipOn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.toggleChipText,
                            selected && styles.toggleChipTextOn,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    </HardShadow>
                  );
                })}
              </View>
              <Text style={styles.appearanceNote}>
                Pull the cord to switch between Light and Dark. This sets Light or Dark and turns System off.
              </Text>
            </View>

            <View style={[styles.settingRow, styles.settingRowSpaced]}>
              <Text style={styles.label}>VIBRATION</Text>
              <HardShadow offset={SHADOWS.sm}>
                <Pressable
                  onPress={() => void handleToggleVibration()}
                  accessibilityRole="switch"
                  accessibilityLabel="Vibration"
                  accessibilityState={{ checked: settings.vibration }}
                  style={({ pressed }) => [
                    styles.toggleChip,
                    settings.vibration && styles.toggleChipOn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.toggleChipText,
                      settings.vibration && styles.toggleChipTextOn,
                    ]}
                  >
                    {settings.vibration ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>
              </HardShadow>
            </View>

            <View style={[styles.settingRow, styles.settingRowSpaced]}>
              <Text style={styles.label}>REMINDERS</Text>
              <View
                accessibilityLabel={`Reminders ${reminderStatusLabel}`}
                style={[
                  styles.toggleChip,
                  notificationStatus === 'granted' && styles.toggleChipOn,
                ]}
              >
                <Text
                  style={[
                    styles.toggleChipText,
                    notificationStatus === 'granted' && styles.toggleChipTextOn,
                  ]}
                >
                  {reminderStatusLabel}
                </Text>
              </View>
              <Text style={styles.appearanceNote}>
                Pull the cord to switch between Light and Dark. This sets Light or Dark and turns System off.
              </Text>
            </View>

            {notificationStatus === 'undetermined' && (
              <PrimaryButton
                label="Allow notifications"
                onPress={() => void handleAllowNotifications()}
                accessibilityLabel="Allow notifications"
                style={styles.btnGap}
              />
            )}

            {notificationStatus === 'denied' && (
              <PrimaryButton
                label="Open system settings"
                onPress={handleOpenSystemSettings}
                accessibilityLabel="Open system settings"
                style={styles.btnGap}
              />
            )}

            <Text style={styles.noteLine}>
              Reminders are scheduled for the next 7 days and refresh whenever you open the app.
            </Text>

            <View style={[styles.settingRow, styles.settingRowSpaced]}>
              <Text style={styles.label}>EXACT ALARMS</Text>
              <View
                accessibilityLabel={`Exact alarms ${exactAlarmStatus}`}
                style={[
                  styles.toggleChip,
                  exactAlarmStatus === 'ALLOWED' && styles.toggleChipOn,
                ]}
              >
                <Text
                  style={[
                    styles.toggleChipText,
                    exactAlarmStatus === 'ALLOWED' && styles.toggleChipTextOn,
                  ]}
                >
                  {exactAlarmStatus}
                </Text>
              </View>
              <Text style={styles.appearanceNote}>
                Pull the cord to switch between Light and Dark. This sets Light or Dark and turns System off.
              </Text>
            </View>

            <PrimaryButton
              label="Allow exact alarms"
              onPress={handleOpenExactAlarms}
              accessibilityLabel="Allow exact alarms"
              style={styles.btnGap}
            />

            {exactAlarmStatus !== 'ALLOWED' && (
              <Text style={styles.noteLine}>
                Without this permission Android may deliver reminders a few minutes late.
              </Text>
            )}

            <PrimaryButton
              label="Battery settings"
              onPress={handleOpenBatterySettings}
              accessibilityLabel="Battery settings"
              style={styles.sectionGap}
            />
            <Text style={styles.noteLine}>
              Some phones delay reminders to save battery. If reminders are late, set Punchout to Unrestricted or No restrictions.
            </Text>

            <View style={styles.testBtnRow}>
              <PrimaryButton
                label="Test alarm (Gym or Study)"
                small
                onPress={() => void handleTestAlarm(true)}
                accessibilityLabel="Test alarm for Gym or Study"
              />
              <PrimaryButton
                label="Test alarm (other habits)"
                small
                onPress={() => void handleTestAlarm(false)}
                accessibilityLabel="Test alarm for other habits"
              />
            </View>
            <Text style={styles.noteLine}>
              The Sound and Vibration switches above control only sounds inside the app. Alarms outside the app follow the phone&apos;s own settings.
            </Text>
            <Text style={styles.noteLine}>
              Do Not Disturb can block alarms from non-Gym and non-Study habits.
            </Text>

            <View style={[styles.settingRow, styles.settingRowSpaced]}>
              <Text style={styles.label}>NUDGES</Text>
              <HardShadow offset={SHADOWS.sm}>
                <Pressable
                  onPress={() => void handleToggleNudges()}
                  accessibilityRole="switch"
                  accessibilityLabel="Nudges"
                  accessibilityState={{ checked: nudgesEnabled }}
                  style={({ pressed }) => [
                    styles.toggleChip,
                    nudgesEnabled && styles.toggleChipOn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.toggleChipText,
                      nudgesEnabled && styles.toggleChipTextOn,
                    ]}
                  >
                    {nudgesEnabled ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>
              </HardShadow>
            </View>

            <Text style={styles.noteLine}>
              Random messages every 40 to 60 minutes between 10 AM and 10 PM, planned for the next 24 hours. Turn off to keep only your habit reminders.
            </Text>

            <View style={styles.testBtnRow}>
              <PrimaryButton
                label="Send test reminder"
                small
                onPress={() => void handleTestReminder()}
                accessibilityLabel="Send test reminder"
              />
              <PrimaryButton
                label="Send test nudge"
                small
                onPress={() => void handleTestNudge()}
                accessibilityLabel="Send test nudge"
              />
            </View>

            <View style={styles.divider} />

            <Pressable
              onPress={() => {
                feedback.tap();
                void refreshReminderDiagnostics();
                setDiagnosticsOpen((prev) => !prev);
              }}
              accessibilityRole="button"
              accessibilityLabel="Reminder diagnostics"
              accessibilityState={{ expanded: diagnosticsOpen }}
              style={styles.accordionHeader}
            >
              <Text style={styles.accordionTitle}>Reminder diagnostics</Text>
              <Text style={styles.accordionChevron}>{diagnosticsOpen ? '−' : '+'}</Text>
            </Pressable>

            {diagnosticsOpen && (
              <View style={styles.backupBody}>
                <Text style={styles.noteLine}>
                  Notification permission: {notificationStatus}
                </Text>
                <Text style={styles.noteLine}>Exact alarms: {exactAlarmStatus}</Text>
                <Text style={styles.noteLine}>
                  Time zone: {timezoneName} ({utcOffset})
                </Text>
                <Text style={styles.noteLine}>
                  Last sync:{' '}
                  {syncDiag.lastSyncAt ? formatLocalDateTime(syncDiag.lastSyncAt) : 'Never'} (
                  {syncDiag.lastScheduledCount} scheduled / {syncDiag.lastPlannedCount} planned)
                </Text>

                {driftSeconds !== null && driftSeconds > 60 && (
                  <Text style={styles.warningLine}>
                    First planned and scheduled items differ by {driftSeconds}s (&gt; 60s).
                  </Text>
                )}

                {syncDiag.syncProblems.length > 0 && (
                  <>
                    <Text style={[styles.label, styles.sectionGap]}>SYNC PROBLEMS</Text>
                    {syncDiag.syncProblems.map((p, idx) => (
                      <Text key={`${p.time}-${idx}`} style={styles.warningLine}>
                        [{p.time}] {p.message}
                      </Text>
                    ))}
                  </>
                )}

                <Text style={[styles.label, styles.sectionGap]}>PLANNED BY THE APP (NEXT 10)</Text>
                {plannedDiag.length === 0 ? (
                  <Text style={styles.noteLine}>None</Text>
                ) : (
                  plannedDiag.slice(0, 10).map((item) => (
                    <Text key={item.id} style={styles.diagLine}>
                      {formatDiagnosticLine(
                        item.fireAt,
                        item.kind,
                        item.title,
                        item.kind === 'alarm' ? item.channelId : null
                      )}
                    </Text>
                  ))
                )}

                <Text style={[styles.label, styles.sectionGap]}>
                  SCHEDULED IN THE SYSTEM (NEXT 10)
                </Text>
                {scheduledDiag.length === 0 ? (
                  <Text style={styles.noteLine}>None</Text>
                ) : (
                  [...scheduledDiag]
                    .sort((a, b) => {
                      if (!a.fireAt && !b.fireAt) return 0;
                      if (!a.fireAt) return 1;
                      if (!b.fireAt) return -1;
                      return a.fireAt.getTime() - b.fireAt.getTime();
                    })
                    .slice(0, 10)
                    .map((item) => (
                      <Text key={item.id} style={styles.diagLine}>
                        {formatDiagnosticLine(item.fireAt, item.kind, item.title, item.channelId)}
                      </Text>
                    ))
                )}

                <View style={styles.testBtnRow}>
                  <PrimaryButton
                    label={resyncing ? 'Re-syncing...' : 'Re-sync now'}
                    small
                    disabled={resyncing}
                    onPress={() => void handleResyncNow()}
                    accessibilityLabel="Re-sync now"
                  />
                  <PrimaryButton
                    label="Copy diagnostics"
                    small
                    onPress={() => void handleCopyDiagnostics()}
                    accessibilityLabel="Copy diagnostics"
                  />
                </View>
              </View>
            )}

            <View style={styles.divider} />

            <Pressable
              onPress={() => {
                feedback.tap();
                refreshSoundDiagnostics();
                setSoundCheckOpen((prev) => !prev);
              }}
              accessibilityRole="button"
              accessibilityLabel="Sound check"
              accessibilityState={{ expanded: soundCheckOpen }}
              style={styles.accordionHeader}
            >
              <Text style={styles.accordionTitle}>Sound check</Text>
              <Text style={styles.accordionChevron}>{soundCheckOpen ? '−' : '+'}</Text>
            </Pressable>

            {soundCheckOpen && (
              <View style={styles.backupBody}>
                <View style={styles.testBtnRow}>
                  {SOUND_CHECK_ITEMS.map((item) => (
                    <PrimaryButton
                      key={item.name}
                      label={item.label}
                      small
                      onPress={() => {
                        feedback.preview(item.name);
                        setTimeout(refreshSoundDiagnostics, 50);
                      }}
                      accessibilityLabel={`Play ${item.label}`}
                    />
                  ))}
                </View>
                <Text style={styles.noteLine}>Loaded players: {loadedPlayers}</Text>
                <Text style={styles.noteLine}>
                  {audioProblems.length === 0
                    ? 'Audio log: No problems'
                    : `Audio log (${audioProblems.length}): ${audioProblems
                        .slice(-5)
                        .map((p) => `[${p.time}] ${p.sound}: ${p.message}`)
                        .join(' | ')}`}
                </Text>
                <Text style={styles.noteLine}>
                  If you hear nothing, check the phone’s media volume (play a video and press the volume button).
                </Text>
              </View>
            )}

            <View style={styles.divider} />

            <Pressable
              onPress={() => {
                feedback.tap();
                void refreshReminderDiagnostics();
                setDiagnosticsOpen((prev) => !prev);
              }}
              accessibilityRole="button"
              accessibilityLabel="Reminder diagnostics"
              accessibilityState={{ expanded: diagnosticsOpen }}
              style={styles.accordionHeader}
            >
              <Text style={styles.accordionTitle}>Reminder diagnostics</Text>
              <Text style={styles.accordionChevron}>{diagnosticsOpen ? '−' : '+'}</Text>
            </Pressable>

            {diagnosticsOpen && (
              <View style={styles.backupBody}>
                <Text style={styles.noteLine}>
                  Notification permission: {notificationStatus}
                </Text>
                <Text style={styles.noteLine}>Exact alarms: {exactAlarmStatus}</Text>
                <Text style={styles.noteLine}>
                  Time zone: {timezoneName} ({utcOffset})
                </Text>
                <Text style={styles.noteLine}>
                  Last sync:{' '}
                  {syncDiag.lastSyncAt ? formatLocalDateTime(syncDiag.lastSyncAt) : 'Never'} (
                  {syncDiag.lastScheduledCount} scheduled / {syncDiag.lastPlannedCount} planned)
                </Text>

                {driftSeconds !== null && driftSeconds > 60 && (
                  <Text style={styles.warningLine}>
                    First planned and scheduled items differ by {driftSeconds}s (&gt; 60s).
                  </Text>
                )}

                {syncDiag.syncProblems.length > 0 && (
                  <>
                    <Text style={[styles.label, styles.sectionGap]}>SYNC PROBLEMS</Text>
                    {syncDiag.syncProblems.map((p, idx) => (
                      <Text key={`${p.time}-${idx}`} style={styles.warningLine}>
                        [{p.time}] {p.message}
                      </Text>
                    ))}
                  </>
                )}

                <Text style={[styles.label, styles.sectionGap]}>PLANNED BY THE APP (NEXT 10)</Text>
                {plannedDiag.length === 0 ? (
                  <Text style={styles.noteLine}>None</Text>
                ) : (
                  plannedDiag.slice(0, 10).map((item) => (
                    <Text key={item.id} style={styles.diagLine}>
                      {formatDiagnosticLine(
                        item.fireAt,
                        item.kind,
                        item.title,
                        item.kind === 'alarm' ? item.channelId : null
                      )}
                    </Text>
                  ))
                )}

                <Text style={[styles.label, styles.sectionGap]}>
                  SCHEDULED IN THE SYSTEM (NEXT 10)
                </Text>
                {scheduledDiag.length === 0 ? (
                  <Text style={styles.noteLine}>None</Text>
                ) : (
                  [...scheduledDiag]
                    .sort((a, b) => {
                      if (!a.fireAt && !b.fireAt) return 0;
                      if (!a.fireAt) return 1;
                      if (!b.fireAt) return -1;
                      return a.fireAt.getTime() - b.fireAt.getTime();
                    })
                    .slice(0, 10)
                    .map((item) => (
                      <Text key={item.id} style={styles.diagLine}>
                        {formatDiagnosticLine(item.fireAt, item.kind, item.title, item.channelId)}
                      </Text>
                    ))
                )}

                <View style={styles.testBtnRow}>
                  <PrimaryButton
                    label={resyncing ? 'Re-syncing...' : 'Re-sync now'}
                    small
                    disabled={resyncing}
                    onPress={() => void handleResyncNow()}
                    accessibilityLabel="Re-sync now"
                  />
                  <PrimaryButton
                    label="Copy diagnostics"
                    small
                    onPress={() => void handleCopyDiagnostics()}
                    accessibilityLabel="Copy diagnostics"
                  />
                </View>
              </View>
            )}

            <View style={styles.divider} />

            <Pressable
              onPress={() => {
                feedback.tap();
                setBackupOpen((prev) => !prev);
              }}
              accessibilityRole="button"
              accessibilityLabel="Backup"
              accessibilityState={{ expanded: backupOpen }}
              style={styles.accordionHeader}
            >
              <Text style={styles.accordionTitle}>Backup</Text>
              <Text style={styles.accordionChevron}>{backupOpen ? '−' : '+'}</Text>
            </Pressable>

            {backupOpen && (
              <View style={styles.backupBody}>
                <PrimaryButton
                  label="Export my data"
                  onPress={() => void handleExport()}
                  disabled={busy}
                  accessibilityLabel="Export my data"
                />
                <Text style={styles.noteLine} accessibilityLiveRegion="polite">
                  {exportNote || 'Saves a .json backup and copies it to clipboard.'}
                </Text>

                <Text style={[styles.label, styles.sectionGap]}>IMPORT FROM FILE</Text>
                <PrimaryButton
                  label="Import from file"
                  onPress={() => void handleImportFile()}
                  disabled={busy}
                  accessibilityLabel="Import from file"
                  style={styles.btnGap}
                />
                <Text style={styles.noteLine}>Select a .json backup file.</Text>

                <Text style={[styles.label, styles.sectionGap]}>IMPORT FROM TEXT</Text>
                <TextInput
                  value={importText}
                  onChangeText={setImportText}
                  multiline
                  numberOfLines={3}
                  placeholder="Paste backup JSON here..."
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textAlignVertical="top"
                  accessibilityLabel="Import from text"
                  style={styles.textArea}
                />
                <PrimaryButton
                  label="Restore"
                  onPress={() => handleImportText(importText, true)}
                  accessibilityLabel="Restore"
                  style={styles.btnGap}
                />
                {importNote ? (
                  <Text style={styles.noteLine} accessibilityLiveRegion="polite">
                    {importNote}
                  </Text>
                ) : (
                  <View style={styles.notePlaceholder} />
                )}

                {hasUndo && (
                  <PrimaryButton
                    label="Undo last restore"
                    onPress={() => void handleUndoRestore()}
                    accessibilityLabel="Undo last restore"
                    style={styles.undoBtn}
                  />
                )}
              </View>
            )}

            <PrimaryButton
              label="Close"
              onPress={goBack}
              accessibilityLabel="Close settings"
              style={styles.closeBtn}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.bg,
    },
    flex: {
      flex: 1,
    },
    scrollContent: {
      padding: 16,
    },
    card: {
      padding: 16,
    },
    appearanceBlock: {
      gap: 10,
      marginBottom: 4,
    },
    appearanceRow: {
      flexDirection: 'row',
      gap: 8,
    },
    appearanceWrap: {
      flex: 1,
    },
    appearanceNote: {
      fontFamily: FONTS.mono,
      fontSize: 11,
      lineHeight: 16,
      color: theme.textMuted,
      marginTop: 2,
    },
    appearanceChip: {
      minHeight: 44,
      paddingHorizontal: 8,
      paddingVertical: 10,
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    settingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 44,
    },
    settingRowSpaced: {
      marginTop: 12,
    },
    label: {
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      letterSpacing: 1,
      color: theme.text,
    },
    toggleChip: {
      minWidth: 68,
      minHeight: 44,
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    toggleChipOn: {
      backgroundColor: theme.accent,
    },
    toggleChipText: {
      fontFamily: FONTS.sansBold,
      fontSize: 13,
      letterSpacing: 0.8,
      color: theme.text,
    },
    toggleChipTextOn: {
      color: theme.onAccent,
    },
    pressed: {
      transform: [{ translateX: 2 }, { translateY: 2 }],
    },
    divider: {
      height: BORDERS.standard,
      backgroundColor: theme.divider,
      marginVertical: 16,
    },
    accordionHeader: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 6,
    },
    accordionTitle: {
      fontFamily: FONTS.sansBold,
      fontSize: 16,
      color: theme.text,
    },
    accordionChevron: {
      fontFamily: FONTS.monoBold,
      fontSize: 18,
      color: theme.text,
    },
    backupBody: {
      marginTop: 10,
    },
    sectionGap: {
      marginTop: 16,
    },
    btnGap: {
      marginTop: 8,
    },
    testBtnRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 10,
    },
    noteLine: {
      fontFamily: FONTS.mono,
      fontSize: 11,
      lineHeight: 16,
      color: theme.textMuted,
      textTransform: 'uppercase',
      marginTop: 8,
      minHeight: 16,
    },
    notePlaceholder: {
      minHeight: 16,
      marginTop: 8,
    },
    warningLine: {
      fontFamily: FONTS.monoBold,
      fontSize: 11,
      lineHeight: 16,
      color: theme.danger,
      marginTop: 8,
    },
    diagLine: {
      fontFamily: FONTS.mono,
      fontSize: 11,
      lineHeight: 16,
      color: theme.text,
      marginTop: 4,
    },
    textArea: {
      marginTop: 8,
      minHeight: 74,
      maxHeight: 140,
      padding: 10,
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      fontFamily: FONTS.mono,
      fontSize: 11,
      color: theme.text,
    },
    undoBtn: {
      marginTop: 12,
    },
    closeBtn: {
      marginTop: 20,
    },
  });
}
