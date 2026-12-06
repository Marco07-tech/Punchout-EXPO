import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { router, useFocusEffect } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useState } from 'react';
import {
  Alert,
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

import { TimedBanner, useTimedBanner } from '../components/TimedBanner';
import * as feedback from '../feedback/feedback';
import { MAX_IMPORT_BYTES } from '../logic/store';
import { useStore } from '../state/StoreContext';
import {
  BORDERS,
  COLORS,
  Card,
  FONTS,
  HabitIcon,
  HardShadow,
  PrimaryButton,
  SHADOWS,
  ScreenHeader,
  SquareIconButton,
} from '../theme';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const {
    settings,
    hasUndo,
    refreshHasUndo,
    notificationStatus,
    refreshNotificationStatus,
    requestNotifications,
    setSound,
    setVibration,
    exportBackupText,
    restoreFromText,
    confirmRestore,
    undoRestore,
  } = useStore();
  const { banner, showBanner, dismissBanner } = useTimedBanner();

  const [backupOpen, setBackupOpen] = useState(false);
  const [exportNote, setExportNote] = useState('');
  const [importText, setImportText] = useState('');
  const [importNote, setImportNote] = useState('');
  const [busy, setBusy] = useState(false);

  // Close collapsible sections and refresh undo/notification state each time Settings opens.
  useFocusEffect(
    useCallback(() => {
      setBackupOpen(false);
      void refreshHasUndo();
      void refreshNotificationStatus();
    }, [refreshHasUndo, refreshNotificationStatus])
  );

  const goBack = useCallback(() => {
    feedback.click();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, []);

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
    feedback.click();
  }, [setVibration, settings.vibration, showBanner]);

  const handleAllowNotifications = useCallback(async () => {
    feedback.click();
    await requestNotifications();
  }, [requestNotifications]);

  const handleOpenSystemSettings = useCallback(() => {
    feedback.click();
    void Linking.openSettings();
  }, []);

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
            <View style={styles.settingRow}>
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
                  <Text style={styles.toggleChipText}>{settings.sound ? 'ON' : 'OFF'}</Text>
                </Pressable>
              </HardShadow>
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
                  <Text style={styles.toggleChipText}>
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
                <Text style={styles.toggleChipText}>{reminderStatusLabel}</Text>
              </View>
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

            <View style={styles.divider} />

            <Pressable
              onPress={() => setBackupOpen((prev) => !prev)}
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
                  placeholderTextColor="#8B7664"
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

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.paper,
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
    color: COLORS.ink,
  },
  toggleChip: {
    minWidth: 68,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.paper,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleChipOn: {
    backgroundColor: COLORS.blue,
  },
  toggleChipText: {
    fontFamily: FONTS.sansBold,
    fontSize: 13,
    letterSpacing: 0.8,
    color: COLORS.ink,
  },
  pressed: {
    transform: [{ translateX: 2 }, { translateY: 2 }],
  },
  divider: {
    height: BORDERS.standard,
    backgroundColor: COLORS.divider,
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
    color: COLORS.ink,
  },
  accordionChevron: {
    fontFamily: FONTS.monoBold,
    fontSize: 18,
    color: COLORS.ink,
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
    color: COLORS.ink,
    textTransform: 'uppercase',
    marginTop: 8,
    minHeight: 16,
  },
  notePlaceholder: {
    minHeight: 16,
    marginTop: 8,
  },
  textArea: {
    marginTop: 8,
    minHeight: 74,
    maxHeight: 140,
    padding: 10,
    backgroundColor: COLORS.paper,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.ink,
  },
  undoBtn: {
    marginTop: 12,
  },
  closeBtn: {
    marginTop: 20,
  },
});
