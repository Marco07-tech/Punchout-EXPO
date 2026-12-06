import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';

import * as feedback from '../feedback/feedback';
import { initSound } from '../feedback/sound';
import {
  backupFilename,
  buildExportJSON,
  parseBackupText,
  type ParseImportResult,
} from '../logic/backup';
import { todayKey } from '../logic/dates';
import type { HabitFormValues } from '../logic/habitForm';
import { allDoneToday, emptyStore } from '../logic/store';
import {
  getPermissionStatus,
  requestNotificationPermission,
  type NotificationPermissionStatus,
} from '../notifications/permission';
import { scheduleNotificationSync, syncNotifications } from '../notifications/scheduler';
import { hasPrevSnapshot } from '../storage/snapshot';
import { loadSettings, loadStore } from '../storage/storage';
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
  const [store, setStore] = useState<Store>(() => emptyStore());
  const [settings, setSettings] = useState<Settings>({ sound: true, vibration: true });
  const [loaded, setLoaded] = useState(false);
  const [today, setToday] = useState<DateKey>(() => todayKey(new Date()));
  const [pendingBanner, setPendingBanner] = useState<string | null>(null);
  const [hasUndo, setHasUndo] = useState(false);
  const [notificationStatus, setNotificationStatus] =
    useState<NotificationPermissionStatus>('undetermined');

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
      void syncNotifications(store);
    }
    return status;
  }, [store]);

  // Configure feedback whenever settings change.
  useEffect(() => {
    feedback.configure(settings);
  }, [settings]);

  // Load persisted store, settings, sound players, and undo/notification status once on mount.
  useEffect(() => {
    let active = true;
    void initSound();
    async function init() {
      const [loadedStore, loadedSettings, undoExists, permStatus] = await Promise.all([
        loadStore(),
        loadSettings(),
        hasPrevSnapshot(),
        getPermissionStatus(),
      ]);
      if (!active) return;
      feedback.configure(loadedSettings);
      setStore(loadedStore);
      setSettings(loadedSettings);
      setHasUndo(undoExists);
      setNotificationStatus(permStatus);
      setToday(todayKey(new Date()));
      setLoaded(true);
      void syncNotifications(loadedStore);
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  // Re-sync notifications whenever store data changes after initial load.
  useEffect(() => {
    if (!loaded) return;
    scheduleNotificationSync(store);
  }, [loaded, store]);

  // Listen for foreground reminders and notification taps.
  useEffect(() => {
    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const title = notification.request.content.title;
      feedback.reminderFired();
      if (title) {
        setPendingBanner(`${title} reminder`);
      }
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
        if (loaded) {
          scheduleNotificationSync(store, 0);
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
  }, [loaded, store, refreshNotificationStatus]);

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
        <ActivityIndicator size="large" color="#3B2418" />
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

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: '#F2E8DA',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: '#3B2418',
  },
});
