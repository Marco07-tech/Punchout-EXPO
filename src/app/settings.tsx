import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { router, useFocusEffect } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PullCord, useThemeReveal } from '../components/PullCord';
import { TimedBanner, useTimedBanner } from '../components/TimedBanner';
import * as feedback from '../feedback/feedback';
import { MAX_IMPORT_BYTES } from '../logic/store';
import {
  getBatteryOptimizationStatus,
  getExactAlarmStatus,
  openBatteryOptimizationSettings,
  openExactAlarmSettings,
  type BatteryOptimizationStatus,
  type ExactAlarmStatus,
} from '../notifications/permission';
import {
  getSyncDiagnostics,
  scheduleTestNotification,
  syncNotifications,
  type SyncDiagnosticsSnapshot,
} from '../notifications/scheduler';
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
  type ThemeMode,
} from '../theme';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { theme, setPreference } = useTheme();
  const { triggerReveal } = useThemeReveal();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    store,
    settings,
    hasUndo,
    refreshHasUndo,
    notificationStatus,
    refreshNotificationStatus,
    requestNotifications,
    nudgeFrequency,
    setNudgeFrequency,
    nudgeTone,
    setNudgeTone,
    motionSetting,
    setMotionSetting,
    setSound,
    setVibration,
    setHabitArchived,
    exportBackupText,
    restoreFromText,
    confirmRestore,
    undoRestore,
  } = useStore();
  const { banner, showBanner, dismissBanner } = useTimedBanner();

  const [backupOpen, setBackupOpen] = useState(false);
  const [troubleOpen, setTroubleOpen] = useState(false);
  const [exactAlarmStatus, setExactAlarmStatus] = useState<ExactAlarmStatus>('UNKNOWN');
  const [batteryStatus, setBatteryStatus] = useState<BatteryOptimizationStatus>('UNKNOWN');
  const [resyncing, setResyncing] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [diagnostics, setDiagnostics] = useState<SyncDiagnosticsSnapshot>(() =>
    getSyncDiagnostics()
  );
  const [exportNote, setExportNote] = useState('');
  const [importNote, setImportNote] = useState('');
  const [busy, setBusy] = useState(false);

  const archivedHabits = useMemo(
    () => store.habits.filter((h) => h.archived === true),
    [store.habits]
  );

  const handleRestoreArchived = useCallback(
    async (habitId: string, name: string) => {
      const ok = await setHabitArchived(habitId, false);
      if (!ok) {
        feedback.error();
        showBanner('Storage is full. Changes could not be saved.', 4000);
        return;
      }
      feedback.confirm();
      showBanner(`Restored "${name}"`, 2500);
    },
    [setHabitArchived, showBanner]
  );

  const refreshExactAlarmStatus = useCallback(async () => {
    const [exact, battery] = await Promise.all([
      getExactAlarmStatus(),
      getBatteryOptimizationStatus(),
    ]);
    setExactAlarmStatus(exact);
    setBatteryStatus(battery);
  }, []);

  // Close collapsible sections and refresh undo/notification state each time Settings opens.
  useFocusEffect(
    useCallback(() => {
      setBackupOpen(false);
      setTroubleOpen(false);
      void refreshHasUndo();
      void refreshNotificationStatus();
      void refreshExactAlarmStatus();
    }, [refreshHasUndo, refreshNotificationStatus, refreshExactAlarmStatus])
  );

  // Refresh permission and exact-alarm status when returning from system Settings.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshNotificationStatus();
        void refreshExactAlarmStatus();
      }
    });
    return () => sub.remove();
  }, [refreshNotificationStatus, refreshExactAlarmStatus]);

  const goBack = useCallback(() => {
    feedback.tap();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, []);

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

  const handleToggleMotion = useCallback(async () => {
    const next = !motionSetting;
    const ok = await setMotionSetting(next);
    if (!ok) {
      feedback.error();
      showBanner('Storage is full. Changes could not be saved.', 4000);
      return;
    }
    feedback.tap();
  }, [motionSetting, setMotionSetting, showBanner]);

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

  const handleSelectNudgeFrequency = useCallback(
    async (freq: 'off' | 'light' | 'normal' | 'relentless') => {
      if (freq === nudgeFrequency) return;
      const ok = await setNudgeFrequency(freq);
      if (!ok) {
        feedback.error();
        showBanner('Storage is full. Changes could not be saved.', 4000);
        return;
      }
      feedback.tap();
    },
    [nudgeFrequency, setNudgeFrequency, showBanner]
  );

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
      await syncNotifications(store, { frequency: nudgeFrequency }, new Date());
      await refreshNotificationStatus();
      await refreshExactAlarmStatus();
      setDiagnostics(getSyncDiagnostics());
      showBanner('Reminders re-synced', 2500);
    } finally {
      setResyncing(false);
    }
  }, [
    resyncing,
    store,
    nudgeFrequency,
    refreshNotificationStatus,
    refreshExactAlarmStatus,
    showBanner,
  ]);

  const handleSendTestNotification = useCallback(async () => {
    if (sendingTest) return;
    feedback.tap();
    setSendingTest(true);
    try {
      const res = await scheduleTestNotification(5);
      if (res.ok) {
        setTroubleOpen(false);
        showBanner('Test notification scheduled for 5s', 3000);
      } else if (res.reason === 'permission_denied') {
        showBanner('Allow notifications first to test delivery.', 3000);
      } else {
        showBanner('Could not schedule test notification.', 3000);
      }
    } finally {
      setSendingTest(false);
    }
  }, [sendingTest, showBanner]);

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
    (rawText: string) => {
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
              setImportNote('Restore complete.');
              showBanner('Data restored');
            })();
          },
        },
      ]);
    },
    [restoreFromText, confirmRestore, showBanner]
  );

  const handleImportFile = useCallback(async () => {
    if (busy) return;
    setImportNote('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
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
      handleImportText(content);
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

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(28, insets.bottom + 16) },
        ]}
      >
        <Card style={styles.card}>
          <Text style={styles.noteLine}>
            Pull the top-right cord to switch between Light and Dark.
          </Text>

          <View style={[styles.settingRow, styles.settingRowSpaced]}>
            <Text style={styles.label}>MOTION</Text>
            <HardShadow offset={SHADOWS.sm}>
              <Pressable
                onPress={() => void handleToggleMotion()}
                hitSlop={4}
                accessibilityRole="switch"
                accessibilityLabel="Motion"
                accessibilityState={{ checked: motionSetting }}
                style={({ pressed }) => [
                  styles.toggleChip,
                  motionSetting && styles.toggleChipOn,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.toggleChipText,
                    motionSetting && styles.toggleChipTextOn,
                  ]}
                >
                  {motionSetting ? 'ON' : 'OFF'}
                </Text>
              </Pressable>
            </HardShadow>
          </View>

          <View style={[styles.settingRow, styles.settingRowSpaced]}>
            <Text style={styles.label}>SOUND</Text>
            <HardShadow offset={SHADOWS.sm}>
              <Pressable
                onPress={() => void handleToggleSound()}
                hitSlop={4}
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

          <View style={[styles.settingRow, styles.settingRowSpaced]}>
            <Text style={styles.label}>VIBRATION</Text>
            <HardShadow offset={SHADOWS.sm}>
              <Pressable
                onPress={() => void handleToggleVibration()}
                hitSlop={4}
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
            <Text style={styles.label}>NUDGES</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(
                [
                  ['off', 'OFF'],
                  ['light', 'LIGHT'],
                  ['normal', 'NORMAL'],
                  ['relentless', 'MAX'],
                ] as const
              ).map(([freq, label]) => {
                const active = nudgeFrequency === freq;
                return (
                  <Pressable
                    key={freq}
                    onPress={() => void handleSelectNudgeFrequency(freq)}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={`Nudges ${label}`}
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [
                      styles.toggleChip,
                      { minWidth: 52, paddingHorizontal: 10 },
                      active && styles.toggleChipOn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.toggleChipText,
                        active && styles.toggleChipTextOn,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <Text style={styles.noteLine}>
            {nudgeFrequency === 'off'
              ? 'Nudges are off.'
              : nudgeFrequency === 'light'
                ? '1–2 gentle nudges per day across 5 days (10 AM–10 PM).'
                : nudgeFrequency === 'normal'
                  ? '3–4 nudges per day across 4 days (10 AM–10 PM).'
                  : 'Frequent nudges every 40–60 min (10 AM–10 PM).'}
          </Text>

          {nudgeFrequency !== 'off' && (
            <View style={[styles.settingRow, styles.settingRowSpaced, { flexWrap: 'wrap', gap: 8 }]}>
              <Text style={styles.label}>NUDGE TONE</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(
                  [
                    ['hinglish', 'HINGLISH'],
                    ['english', 'ENGLISH'],
                  ] as const
                ).map(([tone, label]) => {
                  const active = nudgeTone === tone;
                  return (
                    <Pressable
                      key={tone}
                      onPress={() => {
                        if (active) return;
                        feedback.tap();
                        void setNudgeTone(tone);
                      }}
                      hitSlop={4}
                      accessibilityRole="button"
                      accessibilityLabel={`Nudge tone ${label}`}
                      accessibilityState={{ selected: active }}
                      style={({ pressed }) => [
                        styles.toggleChip,
                        { minWidth: 74, paddingHorizontal: 10 },
                        active && styles.toggleChipOn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.toggleChipText,
                          active && styles.toggleChipTextOn,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {notificationStatus === 'undetermined' && (
            <PrimaryButton
              label="Allow notifications"
              onPress={() => void handleAllowNotifications()}
              accessibilityLabel="Allow notifications"
              style={styles.sectionGap}
            />
          )}

          {notificationStatus === 'denied' && (
            <PrimaryButton
              label="Open system settings"
              onPress={handleOpenSystemSettings}
              accessibilityLabel="Open system settings"
              style={styles.sectionGap}
            />
          )}

          <Pressable
            onPress={() => {
              feedback.tap();
              void refreshNotificationStatus();
              void refreshExactAlarmStatus();
              setDiagnostics(getSyncDiagnostics());
              setTroubleOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Having trouble with reminders?"
            style={({ pressed }) => [styles.troubleLink, pressed && styles.pressed]}
          >
            <Text style={styles.troubleLinkText}>Having trouble with reminders?</Text>
          </Pressable>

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

              <PrimaryButton
                label="Import from file"
                onPress={() => void handleImportFile()}
                disabled={busy}
                accessibilityLabel="Import from file"
                style={styles.sectionGap}
              />
              <Text style={styles.noteLine}>Select a .json backup file.</Text>

              {importNote ? (
                <Text style={styles.noteLine} accessibilityLiveRegion="polite">
                  {importNote}
                </Text>
              ) : null}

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

          {archivedHabits.length > 0 && (
            <View style={styles.sectionGap}>
              <Text style={styles.label}>ARCHIVED HABITS ({archivedHabits.length})</Text>
              {archivedHabits.map((h) => (
                <View key={h.id} style={[styles.settingRow, styles.settingRowSpaced]}>
                  <Text style={[styles.noteLine, { flex: 1, marginRight: 12 }]} numberOfLines={1}>
                    {h.name}
                  </Text>
                  <HardShadow offset={SHADOWS.sm}>
                    <Pressable
                      onPress={() => void handleRestoreArchived(h.id, h.name)}
                      hitSlop={4}
                      accessibilityRole="button"
                      accessibilityLabel={`Restore ${h.name}`}
                      style={({ pressed }) => [styles.toggleChip, pressed && styles.pressed]}
                    >
                      <Text style={styles.toggleChipText}>RESTORE</Text>
                    </Pressable>
                  </HardShadow>
                </View>
              ))}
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

      <Modal
        visible={troubleOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setTroubleOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Card style={styles.modalCard}>
            <Text style={styles.modalTitle}>Reminder troubleshooting</Text>

            <View style={styles.settingRow}>
              <Text style={styles.label}>NOTIFICATIONS</Text>
              <View
                style={[
                  styles.statusBadge,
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
            </View>

            {notificationStatus === 'undetermined' && (
              <PrimaryButton
                label="Allow notifications"
                small
                onPress={() => void handleAllowNotifications()}
                accessibilityLabel="Allow notifications"
                style={styles.btnGap}
              />
            )}

            {notificationStatus === 'denied' && (
              <PrimaryButton
                label="Open system settings"
                small
                onPress={handleOpenSystemSettings}
                accessibilityLabel="Open system settings"
                style={styles.btnGap}
              />
            )}

            <View style={[styles.settingRow, styles.sectionGap]}>
              <Text style={styles.label}>EXACT ALARMS</Text>
              <View
                style={[
                  styles.statusBadge,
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
            </View>

            <PrimaryButton
              label="Allow exact alarms"
              small
              onPress={handleOpenExactAlarms}
              accessibilityLabel="Allow exact alarms"
              style={styles.btnGap}
            />

            <View style={[styles.settingRow, styles.sectionGap]}>
              <Text style={styles.label}>BATTERY</Text>
              <View
                style={[
                  styles.statusBadge,
                  batteryStatus === 'UNRESTRICTED' && styles.toggleChipOn,
                ]}
              >
                <Text
                  style={[
                    styles.toggleChipText,
                    batteryStatus === 'UNRESTRICTED' && styles.toggleChipTextOn,
                  ]}
                >
                  {batteryStatus}
                </Text>
              </View>
            </View>

            <PrimaryButton
              label="Battery settings"
              small
              onPress={handleOpenBatterySettings}
              accessibilityLabel="Battery settings"
              style={styles.btnGap}
            />
            <Text style={styles.noteLine}>
              Set Punchout to Unrestricted if your phone delays reminders.
            </Text>

            <PrimaryButton
              label={resyncing ? 'Re-syncing...' : 'Re-sync reminders'}
              small
              disabled={resyncing}
              onPress={() => void handleResyncNow()}
              accessibilityLabel="Re-sync reminders"
              style={styles.sectionGap}
            />

            <PrimaryButton
              label={sendingTest ? 'Scheduling test...' : 'Send test notification (5s)'}
              small
              disabled={sendingTest}
              onPress={() => void handleSendTestNotification()}
              accessibilityLabel="Send test notification"
              style={styles.btnGap}
            />

            <View style={styles.sectionGap}>
              <Text style={styles.label}>SYNC DIAGNOSTICS</Text>
              <Text style={styles.noteLine}>
                {diagnostics.lastSyncAt
                  ? `Last sync: ${diagnostics.lastSyncAt.toLocaleTimeString()} • Planned: ${diagnostics.lastPlannedCount} • Scheduled: ${diagnostics.lastScheduledCount}`
                  : 'No sync recorded yet.'}
              </Text>
              {diagnostics.syncProblems.slice(-2).map((prob, idx) => (
                <Text key={`${prob.time}-${idx}`} style={styles.noteLine}>
                  [{prob.time}] {prob.message}
                </Text>
              ))}
            </View>

            <PrimaryButton
              label="Close"
              onPress={() => setTroubleOpen(false)}
              accessibilityLabel="Close reminder troubleshooting"
              style={styles.closeBtn}
            />
          </Card>
        </View>
      </Modal>
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    flex: {
      flex: 1,
    },
    screen: {
      flex: 1,
      backgroundColor: theme.bg,
    },
    scrollContent: {
      padding: 16,
    },
    card: {
      padding: 16,
    },
    settingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 48,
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
    statusBadge: {
      minWidth: 68,
      paddingHorizontal: 12,
      paddingVertical: 8,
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
    troubleLink: {
      minHeight: 48,
      justifyContent: 'center',
      marginTop: 12,
    },
    troubleLinkText: {
      fontFamily: FONTS.sansBold,
      fontSize: 13,
      color: theme.text,
      textDecorationLine: 'underline',
    },
    divider: {
      height: BORDERS.standard,
      backgroundColor: theme.divider,
      marginVertical: 16,
    },
    accordionHeader: {
      minHeight: 48,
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
    noteLine: {
      fontFamily: FONTS.mono,
      fontSize: 11,
      lineHeight: 16,
      color: theme.textMuted,
      marginTop: 8,
    },
    undoBtn: {
      marginTop: 12,
    },
    closeBtn: {
      marginTop: 20,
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
      fontSize: 18,
      color: theme.text,
      marginBottom: 14,
    },
  });
}
