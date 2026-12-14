import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import * as feedback from '../feedback/feedback';
import { initSound } from '../feedback/sound';
import {
  backupFilename,
  buildExportJSON,
  parseBackupText,
  type ParseImportResult,
} from '../logic/backup';
import type { ComicLevel } from '../logic/comic';
import { todayKey } from '../logic/dates';
import type { HabitFormValues } from '../logic/habitForm';
import { motionEnabled } from '../logic/motion';
import { allDoneToday, emptyStore } from '../logic/store';
import { handleForegroundNotification } from '../notifications/foreground';
import {
  getPermissionStatus,
  requestNotificationPermission,
  type NotificationPermissionStatus,
} from '../notifications/permission';
import { scheduleNotificationSync, syncNotifications } from '../notifications/scheduler';
import { hasPrevSnapshot } from '../storage/snapshot';
import {
  loadComicLevel,
  loadMotionEnabled,
  loadNudgesEnabled,
  loadSettings,
  loadSoundLevel,
  loadStore,
  saveComicLevel,
  saveMotionEnabled,
  saveNudgesEnabled,
  saveSoundLevel,
} from '../storage/storage';
import { useTheme, type ThemeColors } from '../theme';
import type { BackupFile, DateKey, Settings, Store } from '../types';
import {
  addCustomExerciseAction,
  addHabitAction,
  confirmRestoreAction,
  deleteHabitAction,
  repeatLastWorkoutAction,
  resetStatsAction,
  setDayExercisesAction,
  toggleHabitAction,
  undoResetAction,
  undoRestoreAction,
  updateHabitAction,
  updateSettingsAction,
} from './actions';

interface StoreContextValue {
  store: Store;
  settings: Settings;
  loaded: boolean;
  today: DateKey;
  hasLog: boolean;
  hasUndo: boolean;
  refreshHasUndo: () => Promise<void>;
  notificationStatus: NotificationPermissionStatus;
  refreshNotificationStatus: () => Promise<NotificationPermissionStatus>;
  requestNotifications: () => Promise<NotificationPermissionStatus>;
  nudgesEnabled: boolean;
  setNudgesEnabled: (enabled: boolean) => Promise<boolean>;
  soundLevel: feedback.SoundLevel;
  setSoundLevel: (level: feedback.SoundLevel) => Promise<boolean>;
  comicLevel: ComicLevel;
  setComicLevel: (level: ComicLevel) => Promise<boolean>;
  motionSetting: boolean;
  setMotionSetting: (enabled: boolean) => Promise<boolean>;
  motionOn: boolean;
  pendingBanner: string | null;
  setPendingBanner: (msg: string | null) => void;
  setSound: (on: boolean) => Promise<boolean>;
  setVibration: (on: boolean) => Promise<boolean>;
  exportBackupText: () => { filename: string; text: string };
  restoreFromText: (text: string) => ParseImportResult;
  confirmRestore: (parsed: BackupFile) => Promise<boolean>;
  undoRestore: () => Promise<boolean>;
  toggleHabit: (
    habitId: string,
    exerciseName?: string
  ) => Promise<{ ok: boolean; doneAfter: boolean }>;
  repeatLastWorkout: (habitId: string, dayKey?: DateKey) => Promise<boolean>;
  setDayExercises: (habitId: string, dayKey: DateKey, names: string[]) => Promise<boolean>;
  addCustomExercise: (
    group: string,
    rawName: string
  ) => Promise<{ ok: boolean; name?: string; reason?: string }>;
  addHabit: (values: HabitFormValues) => Promise<boolean>;
  updateHabit: (id: string, values: HabitFormValues) => Promise<boolean>;
  deleteHabit: (id: string) => Promise<boolean>;
  resetStats: () => Promise<boolean>;
  undoReset: () => Promise<boolean>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [store, setStore] = useState<Store>(() => emptyStore());
  const [settings, setSettings] = useState<Settings>({ sound: true, vibration: true });
  const [loaded, setLoaded] = useState(false);
  const [today, setToday] = useState<DateKey>(() => todayKey(new Date()));
  const [pendingBanner, setPendingBanner] = useState<string | null>(null);
  const [hasUndo, setHasUndo] = useState(false);
  const [notificationStatus, setNotificationStatus] =
    useState<NotificationPermissionStatus>('undetermined');
  const [nudgesEnabled, setNudgesEnabledState] = useState(true);
  const [soundLevel, setSoundLevelState] = useState<feedback.SoundLevel>('soft');
  const [comicLevel, setComicLevelState] = useState<ComicLevel>('light');
  const [motionSetting, setMotionSettingState] = useState(true);
  const reduceMotion = Boolean(useReducedMotion());
  const motionOn = motionEnabled(motionSetting, reduceMotion);

  const refreshHasUndo = useCallback(async () => {
    const exists = await hasPrevSnapshot();
    setHasUndo(exists);
  }, []);

  const refreshNotificationStatus = useCallback(async (): Promise<NotificationPermissionStatus> => {
    const status = await getPermissionStatus();
    setNotificationStatus(status);
    return status;
  }, []);

  const requestNotifications = useCallback(async (): Promise<NotificationPermissionStatus> => {
    const status = await requestNotificationPermission();
    setNotificationStatus(status);
    if (status === 'granted') {
      void syncNotifications(store, nudgesEnabled);
    }
    return status;
  }, [store, nudgesEnabled]);

  const setNudgesEnabled = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      setNudgesEnabledState(enabled);
      const ok = await saveNudgesEnabled(enabled);
      if (loaded) {
        scheduleNotificationSync(store, enabled, 0);
      }
      return ok;
    },
    [loaded, store]
  );

  const setSoundLevel = useCallback(async (level: feedback.SoundLevel): Promise<boolean> => {
    setSoundLevelState(level);
    feedback.setSoundLevel(level);
    return saveSoundLevel(level);
  }, []);

  const setComicLevel = useCallback(async (level: ComicLevel): Promise<boolean> => {
    setComicLevelState(level);
    return saveComicLevel(level);
  }, []);

  const setMotionSetting = useCallback(async (enabled: boolean): Promise<boolean> => {
    setMotionSettingState(enabled);
    return saveMotionEnabled(enabled);
  }, []);

  // Configure feedback whenever settings change.
  useEffect(() => {
    feedback.configure(settings);
  }, [settings]);

  // Load persisted store, settings, sound players, and undo/notification status once on mount.
  useEffect(() => {
    let active = true;
    void initSound();
    async function init() {
      const [
        loadedStore,
        loadedSettings,
        loadedNudges,
        loadedSoundLevel,
        loadedComicLevel,
        loadedMotion,
        undoExists,
        permStatus,
      ] = await Promise.all([
        loadStore(),
        loadSettings(),
        loadNudgesEnabled(),
        loadSoundLevel(),
        loadComicLevel(),
        loadMotionEnabled(),
        hasPrevSnapshot(),
        getPermissionStatus(),
      ]);
      if (!active) return;
      feedback.configure(loadedSettings);
      feedback.setSoundLevel(loadedSoundLevel);
      setStore(loadedStore);
      setSettings(loadedSettings);
      setNudgesEnabledState(loadedNudges);
      setSoundLevelState(loadedSoundLevel);
      setComicLevelState(loadedComicLevel);
      setMotionSettingState(loadedMotion);
      setHasUndo(undoExists);
      setNotificationStatus(permStatus);
      setToday(todayKey(new Date()));
      setLoaded(true);
      void syncNotifications(loadedStore, loadedNudges);
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  // Re-sync notifications whenever store data or nudges setting changes after initial load.
  useEffect(() => {
    if (!loaded) return;
    scheduleNotificationSync(store, nudgesEnabled);
  }, [loaded, store, nudgesEnabled]);

  const storeRef = useRef(store);
  const todayRef = useRef(today);
  useEffect(() => {
    storeRef.current = store;
  }, [store]);
  useEffect(() => {
    todayRef.current = today;
  }, [today]);

  // Listen for foreground reminders, alarms, and notification taps. Ignore nudges while app is open.
  useEffect(() => {
    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      handleForegroundNotification({
        kind: data?.kind,
        habitId: data?.habitId,
        title: notification.request.content.title,
        store: storeRef.current,
        today: todayRef.current,
        onBanner: setPendingBanner,
      });
    });
    const responseSub = Notifications.addNotificationResponseReceivedListener(() => {
      router.replace('/');
    });
    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, []);

  // Handle day rollover, background audio stop, and foreground notification/permission refresh.
  useEffect(() => {
    const checkDayRollover = () => {
      const next = todayKey(new Date());
      setToday((prev) => (prev === next ? prev : next));
    };

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkDayRollover();
        void refreshNotificationStatus();
        void feedback.onForeground();
        if (loaded) {
          scheduleNotificationSync(store, nudgesEnabled, 0);
        }
      } else if (state === 'background' || state === 'inactive') {
        feedback.stopAll();
      }
    });
    const interval = setInterval(checkDayRollover, 60_000);

    return () => {
      sub.remove();
      clearInterval(interval);
    };
  }, [loaded, store, nudgesEnabled, refreshNotificationStatus]);

  const toggleHabit = useCallback(
    async (
      habitId: string,
      exerciseName?: string
    ): Promise<{ ok: boolean; doneAfter: boolean }> => {
      const res = await toggleHabitAction(store, today, habitId, exerciseName);
      setStore(res.store);
      return {
        ok: res.ok,
        doneAfter: res.ok ? allDoneToday(res.store, today) : false,
      };
    },
    [store, today]
  );

  const repeatLastWorkout = useCallback(
    async (habitId: string, dayKey: DateKey = today): Promise<boolean> => {
      const res = await repeatLastWorkoutAction(store, dayKey, habitId);
      setStore(res.store);
      return res.ok;
    },
    [store, today]
  );

  const setDayExercises = useCallback(
    async (habitId: string, dayKey: DateKey, names: string[]): Promise<boolean> => {
      const res = await setDayExercisesAction(store, habitId, dayKey, names);
      setStore(res.store);
      return res.ok;
    },
    [store]
  );

  const addCustomExercise = useCallback(
    async (
      group: string,
      rawName: string
    ): Promise<{ ok: boolean; name?: string; reason?: string }> => {
      const res = await addCustomExerciseAction(store, group, rawName);
      setStore(res.store);
      return { ok: res.ok, name: res.name, reason: res.reason };
    },
    [store]
  );

  const addHabit = useCallback(
    async (values: HabitFormValues): Promise<boolean> => {
      const res = await addHabitAction(store, today, values);
      setStore(res.store);
      return res.ok;
    },
    [store, today]
  );

  const updateHabit = useCallback(
    async (id: string, values: HabitFormValues): Promise<boolean> => {
      const res = await updateHabitAction(store, id, values);
      setStore(res.store);
      return res.ok;
    },
    [store]
  );

  const deleteHabit = useCallback(
    async (id: string): Promise<boolean> => {
      const res = await deleteHabitAction(store, id);
      setStore(res.store);
      return res.ok;
    },
    [store]
  );

  const resetStats = useCallback(async (): Promise<boolean> => {
    const res = await resetStatsAction(store, settings);
    setStore(res.store);
    await refreshHasUndo();
    return res.ok;
  }, [store, settings, refreshHasUndo]);

  const undoReset = useCallback(async (): Promise<boolean> => {
    const res = await undoResetAction(store, today);
    setStore(res.store);
    await refreshHasUndo();
    return res.ok;
  }, [store, today, refreshHasUndo]);

  const setSound = useCallback(
    async (on: boolean): Promise<boolean> => {
      const res = await updateSettingsAction(settings, { sound: on });
      setSettings(res.settings);
      return res.ok;
    },
    [settings]
  );

  const setVibration = useCallback(
    async (on: boolean): Promise<boolean> => {
      const res = await updateSettingsAction(settings, { vibration: on });
      setSettings(res.settings);
      return res.ok;
    },
    [settings]
  );

  const exportBackupText = useCallback((): { filename: string; text: string } => {
    const now = new Date();
    const filename = backupFilename(today);
    const text = JSON.stringify(buildExportJSON(store, settings, now), null, 2);
    return { filename, text };
  }, [store, settings, today]);

  const restoreFromText = useCallback((text: string): ParseImportResult => {
    return parseBackupText(text);
  }, []);

  const confirmRestore = useCallback(
    async (parsed: BackupFile): Promise<boolean> => {
      const res = await confirmRestoreAction(store, settings, parsed, today);
      setStore(res.store);
      await refreshHasUndo();
      return res.ok;
    },
    [store, settings, today, refreshHasUndo]
  );

  const undoRestore = useCallback(async (): Promise<boolean> => {
    const res = await undoRestoreAction(store, today);
    setStore(res.store);
    await refreshHasUndo();
    return res.ok;
  }, [store, today, refreshHasUndo]);

  const hasLog = Object.keys(store.log).length > 0;

  if (!loaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={theme.text} />
        <Text style={styles.loadingText}>PUNCHOUT</Text>
      </View>
    );
  }

  return (
    <StoreContext.Provider
      value={{
        store,
        settings,
        loaded,
        today,
        hasLog,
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
        motionOn,
        pendingBanner,
        setPendingBanner,
        setSound,
        setVibration,
        exportBackupText,
        restoreFromText,
        confirmRestore,
        undoRestore,
        toggleHabit,
        repeatLastWorkout,
        setDayExercises,
        addCustomExercise,
        addHabit,
        updateHabit,
        deleteHabit,
        resetStats,
        undoReset,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

/** Read the Punchout store, settings, today key, and actions. */
export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used inside a StoreProvider');
  }
  return ctx;
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    loading: {
      flex: 1,
      backgroundColor: theme.bg,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    },
    loadingText: {
      fontSize: 16,
      fontWeight: '700',
      letterSpacing: 1.5,
      color: theme.text,
    },
  });
}
