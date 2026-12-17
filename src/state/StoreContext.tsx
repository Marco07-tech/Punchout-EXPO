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
import { todayKey } from '../logic/dates';
import type { HabitFormValues } from '../logic/habitForm';
import { motionEnabled } from '../logic/motion';
import { allDoneToday, emptyStore, isHabitDone, isHabitSkipped } from '../logic/store';
import { applyPendingWidgetToggles } from '../logic/widget';
import { handleForegroundNotification } from '../notifications/foreground';
import {
  ACTION_DISMISS,
  ACTION_MARK_DONE,
  ACTION_MUTE_TODAY,
  ACTION_SNOOZE_15M,
  ACTION_SNOOZE_5M,
  consumePendingResyncReason,
  getPermissionStatus,
  requestNotificationPermission,
  type NotificationPermissionStatus,
} from '../notifications/permission';
import {
  dismissDeliveredForHabit,
  scheduleNotificationSync,
  scheduleSnoozeNotification,
  syncNotifications,
} from '../notifications/scheduler';
import { hasPrevSnapshot } from '../storage/snapshot';
import {
  commitStore,
  loadMotionEnabled,
  loadMutedNudgesDate,
  loadNudgeFrequency,
  loadNudgeTone,
  loadSettings,
  loadStore,
  loadTourDone,
  saveMotionEnabled,
  saveMutedNudgesDate,
  saveNudgeFrequency,
  saveNudgeTone,
  saveTourDone,
  type NudgeFrequency,
  type NudgeTone,
} from '../storage/storage';
import { drainPendingWidgetToggles, syncWidgetSnapshot } from '../storage/widget';
import { useTheme, type ThemeColors } from '../theme';
import type { BackupFile, DateKey, Settings, Store } from '../types';
import {
  addCustomExerciseAction,
  addHabitAction,
  confirmRestoreAction,
  deleteHabitAction,
  moveHabitOrderAction,
  repeatLastWorkoutAction,
  resetStatsAction,
  setDayExercisesAction,
  setHabitArchivedAction,
  setHabitNoteAction,
  stepHabitCountAction,
  toggleHabitAction,
  toggleSkipAction,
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
  nudgeFrequency: NudgeFrequency;
  setNudgeFrequency: (frequency: NudgeFrequency) => Promise<boolean>;
  nudgeTone: NudgeTone;
  setNudgeTone: (tone: NudgeTone) => Promise<boolean>;
  motionSetting: boolean;
  setMotionSetting: (enabled: boolean) => Promise<boolean>;
  motionOn: boolean;
  tourDone: boolean;
  completeTour: () => Promise<void>;
  pendingBanner: string | null;
  setPendingBanner: (msg: string | null) => void;
  focusedHabitId: string | null;
  setFocusedHabitId: (id: string | null) => void;
  setSound: (on: boolean) => Promise<boolean>;
  setVibration: (on: boolean) => Promise<boolean>;
  exportBackupText: () => { filename: string; text: string };
  restoreFromText: (text: string) => ParseImportResult;
  confirmRestore: (parsed: BackupFile) => Promise<boolean>;
  undoRestore: () => Promise<boolean>;
  toggleHabit: (
    habitId: string,
    exerciseName?: string,
    dateKey?: DateKey
  ) => Promise<{ ok: boolean; doneAfter: boolean }>;
  stepHabitCount: (
    habitId: string,
    delta: number,
    dateKey?: DateKey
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
  setHabitArchived: (id: string, archived: boolean) => Promise<boolean>;
  toggleSkip: (habitId: string, dateKey?: DateKey) => Promise<{ ok: boolean; doneAfter: boolean }>;
  setHabitNote: (habitId: string, note: string, dateKey?: DateKey) => Promise<boolean>;
  moveHabitOrder: (habitId: string, direction: 'up' | 'down', dateKey?: DateKey) => Promise<boolean>;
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
  const [focusedHabitId, setFocusedHabitId] = useState<string | null>(null);
  const [hasUndo, setHasUndo] = useState(false);
  const [notificationStatus, setNotificationStatus] =
    useState<NotificationPermissionStatus>('undetermined');
  const [nudgeFrequency, setNudgeFrequencyState] = useState<NudgeFrequency>('light');
  const [nudgeTone, setNudgeToneState] = useState<NudgeTone>('hinglish');
  const [mutedNudgesDate, setMutedNudgesDate] = useState<DateKey | null>(null);
  const nudgesEnabled = nudgeFrequency !== 'off';
  const [motionSetting, setMotionSettingState] = useState(true);
  const [tourDone, setTourDone] = useState(true);
  const reduceMotion = Boolean(useReducedMotion());
  const motionOn = motionEnabled(motionSetting, reduceMotion);

  const storeRef = useRef(store);
  const todayRef = useRef(today);
  const settingsRef = useRef(settings);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const skipInitialSyncRef = useRef(true);

  const enqueueStoreMutation = useCallback(
    <T,>(
      fn: (
        latestStore: Store,
        latestToday: DateKey,
        latestSettings: Settings
      ) => Promise<{ store: Store; result: T }>
    ): Promise<T> => {
      const run = writeQueueRef.current.then(async () => {
        const { store: nextStore, result } = await fn(
          storeRef.current,
          todayRef.current,
          settingsRef.current
        );
        storeRef.current = nextStore;
        setStore(nextStore);
        return result;
      });
      writeQueueRef.current = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    },
    []
  );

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
      void syncNotifications(store, {
        frequency: nudgeFrequency,
        mutedDate: mutedNudgesDate,
        tone: nudgeTone,
      });
    }
    return status;
  }, [store, nudgeFrequency, mutedNudgesDate, nudgeTone]);

  const setNudgeFrequency = useCallback(
    async (frequency: NudgeFrequency): Promise<boolean> => {
      setNudgeFrequencyState(frequency);
      const ok = await saveNudgeFrequency(frequency);
      if (loaded) {
        scheduleNotificationSync(
          store,
          { frequency, mutedDate: mutedNudgesDate, tone: nudgeTone },
          0
        );
      }
      return ok;
    },
    [loaded, store, mutedNudgesDate, nudgeTone]
  );

  const setNudgeTone = useCallback(
    async (tone: NudgeTone): Promise<boolean> => {
      setNudgeToneState(tone);
      const ok = await saveNudgeTone(tone);
      if (loaded) {
        scheduleNotificationSync(
          store,
          { frequency: nudgeFrequency, mutedDate: mutedNudgesDate, tone },
          0
        );
      }
      return ok;
    },
    [loaded, store, nudgeFrequency, mutedNudgesDate]
  );

  const setNudgesEnabled = useCallback(
    (enabled: boolean): Promise<boolean> =>
      setNudgeFrequency(enabled ? 'normal' : 'off'),
    [setNudgeFrequency]
  );

  const setMotionSetting = useCallback(async (enabled: boolean): Promise<boolean> => {
    setMotionSettingState(enabled);
    return saveMotionEnabled(enabled);
  }, []);

  const completeTour = useCallback(async (): Promise<void> => {
    setTourDone(true);
    await saveTourDone();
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
        loadedFrequency,
        loadedTone,
        loadedMutedDate,
        loadedMotion,
        loadedTourDone,
        undoExists,
        permStatus,
      ] = await Promise.all([
        loadStore(),
        loadSettings(),
        loadNudgeFrequency(),
        loadNudgeTone(),
        loadMutedNudgesDate(),
        loadMotionEnabled(),
        loadTourDone(),
        hasPrevSnapshot(),
        getPermissionStatus(),
      ]);
      if (!active) return;
      feedback.configure(loadedSettings);
      const nextToday = todayKey(new Date());
      const widgetToggles = await drainPendingWidgetToggles();
      let initialStore = loadedStore;
      if (widgetToggles.length > 0) {
        const committed = await commitStore(loadedStore, (s) =>
          applyPendingWidgetToggles(s, widgetToggles, nextToday)
        );
        initialStore = committed.store;
      }
      if (!active) return;
      storeRef.current = initialStore;
      settingsRef.current = loadedSettings;
      todayRef.current = nextToday;
      setStore(initialStore);
      setSettings(loadedSettings);
      setNudgeFrequencyState(loadedFrequency);
      setNudgeToneState(loadedTone);
      setMutedNudgesDate(loadedMutedDate);
      setMotionSettingState(loadedMotion);
      setTourDone(loadedTourDone);
      setHasUndo(undoExists);
      setNotificationStatus(permStatus);
      setToday(nextToday);
      setLoaded(true);
      syncWidgetSnapshot(initialStore, nextToday);
      await consumePendingResyncReason();
      void syncNotifications(initialStore, {
        frequency: loadedFrequency,
        mutedDate: loadedMutedDate,
        tone: loadedTone,
      });
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  // Re-sync notifications whenever store data or nudges setting changes after initial load.
  useEffect(() => {
    if (!loaded) return;
    if (skipInitialSyncRef.current) {
      skipInitialSyncRef.current = false;
      return;
    }
    scheduleNotificationSync(store, {
      frequency: nudgeFrequency,
      mutedDate: mutedNudgesDate,
      tone: nudgeTone,
    });
  }, [loaded, store, nudgeFrequency, mutedNudgesDate, nudgeTone]);

  // Keep the Android home screen widget in sync with today's store and date.
  useEffect(() => {
    if (!loaded) return;
    syncWidgetSnapshot(store, today);
  }, [loaded, store, today]);

  // Listen for foreground reminders, alarms, and notification taps. Ignore nudges while app is open.
  useEffect(() => {
    storeRef.current = store;
  }, [store]);
  useEffect(() => {
    todayRef.current = today;
  }, [today]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const nudgeConfigRef = useRef({
    frequency: nudgeFrequency,
    mutedDate: mutedNudgesDate,
  });
  useEffect(() => {
    nudgeConfigRef.current = {
      frequency: nudgeFrequency,
      mutedDate: mutedNudgesDate,
    };
  }, [nudgeFrequency, mutedNudgesDate]);
  useEffect(() => {
    const handleResponse = (response: Notifications.NotificationResponse | null | undefined) => {
      if (!response) return;
      const actionId = response.actionIdentifier;
      const req = response.notification.request;
      const data = req.content.data as Record<string, unknown> | undefined;
      const habitId = typeof data?.habitId === 'string' && data.habitId.length > 0 ? data.habitId : null;
      const kind = data?.kind === 'alarm' ? 'alarm' : data?.kind === 'nudge' ? 'nudge' : 'habit';
      const channelId = typeof data?.channelId === 'string' ? data.channelId : null;

      if (actionId === ACTION_DISMISS) {
        if (typeof Notifications.dismissNotificationAsync === 'function') {
          void Notifications.dismissNotificationAsync(req.identifier);
        }
        return;
      }

      if (actionId === ACTION_MUTE_TODAY) {
        const muteKey = todayRef.current;
        setMutedNudgesDate(muteKey);
        void saveMutedNudgesDate(muteKey);
        void dismissDeliveredForHabit(null, true);
        scheduleNotificationSync(
          storeRef.current,
          { frequency: nudgeConfigRef.current.frequency, mutedDate: muteKey },
          0
        );
        setPendingBanner('Nudges muted for today');
        return;
      }

      if (actionId === ACTION_SNOOZE_15M || actionId === ACTION_SNOOZE_5M) {
        const minutes = actionId === ACTION_SNOOZE_5M ? 5 : 15;
        void scheduleSnoozeNotification({
          title: req.content.title ?? 'Punchout',
          body: req.content.body ?? 'Reminder',
          kind: kind === 'alarm' ? 'alarm' : 'habit',
          habitId,
          channelId,
          minutes,
        });
        if (typeof Notifications.dismissNotificationAsync === 'function') {
          void Notifications.dismissNotificationAsync(req.identifier);
        }
        setPendingBanner(`Snoozed for ${minutes}m`);
        return;
      }

      if (actionId === ACTION_MARK_DONE && habitId) {
        void enqueueStoreMutation(async (latestStore, latestToday) => {
          const target = latestStore.habits.find((h) => h.id === habitId);
          if (!target || isHabitDone(latestStore, target, latestToday)) {
            return { store: latestStore, result: false };
          }
          const res = await toggleHabitAction(latestStore, latestToday, habitId);
          if (res.ok) {
            const doneAll = allDoneToday(res.store, latestToday);
            void dismissDeliveredForHabit(habitId, doneAll);
            setPendingBanner(`Marked "${target.name}" done`);
          }
          return { store: res.store, result: res.ok };
        });
        return;
      }

      if (habitId) {
        setFocusedHabitId(habitId);
      }
      router.replace('/');
    };

    if (typeof Notifications.getLastNotificationResponse === 'function') {
      const last = Notifications.getLastNotificationResponse();
      if (last) {
        handleResponse(last);
        if (typeof Notifications.clearLastNotificationResponse === 'function') {
          Notifications.clearLastNotificationResponse();
        }
      }
    }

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
    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      handleResponse(response);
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
          void drainPendingWidgetToggles().then((toggles) => {
            if (toggles.length === 0) return;
            void enqueueStoreMutation(async (latestStore, latestToday) => {
              const res = await commitStore(latestStore, (s) =>
                applyPendingWidgetToggles(s, toggles, latestToday)
              );
              return { store: res.store, result: res.ok };
            });
          });
          scheduleNotificationSync(
            store,
            { frequency: nudgeFrequency, mutedDate: mutedNudgesDate, tone: nudgeTone },
            0
          );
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
  }, [loaded, store, nudgeFrequency, mutedNudgesDate, nudgeTone, refreshNotificationStatus]);

  const toggleHabit = useCallback(
    (
      habitId: string,
      exerciseName?: string,
      dateKey?: DateKey
    ): Promise<{ ok: boolean; doneAfter: boolean }> =>
      enqueueStoreMutation(async (latestStore, latestToday) => {
        const targetDate = dateKey ?? latestToday;
        const res = await toggleHabitAction(latestStore, targetDate, habitId, exerciseName);
        const doneAfter = res.ok ? allDoneToday(res.store, targetDate) : false;
        const target = res.store.habits.find((h) => h.id === habitId);
        if (
          res.ok &&
          targetDate === latestToday &&
          target &&
          isHabitDone(res.store, target, latestToday)
        ) {
          void dismissDeliveredForHabit(habitId, doneAfter);
        }
        return {
          store: res.store,
          result: {
            ok: res.ok,
            doneAfter,
          },
        };
      }),
    [enqueueStoreMutation]
  );

  const stepHabitCount = useCallback(
    (
      habitId: string,
      delta: number,
      dateKey?: DateKey
    ): Promise<{ ok: boolean; doneAfter: boolean }> =>
      enqueueStoreMutation(async (latestStore, latestToday) => {
        const targetDate = dateKey ?? latestToday;
        const res = await stepHabitCountAction(latestStore, targetDate, habitId, delta);
        const doneAfter = res.ok ? allDoneToday(res.store, targetDate) : false;
        const target = res.store.habits.find((h) => h.id === habitId);
        if (
          res.ok &&
          targetDate === latestToday &&
          target &&
          isHabitDone(res.store, target, latestToday)
        ) {
          void dismissDeliveredForHabit(habitId, doneAfter);
        }
        return {
          store: res.store,
          result: {
            ok: res.ok,
            doneAfter,
          },
        };
      }),
    [enqueueStoreMutation]
  );

  const repeatLastWorkout = useCallback(
    (habitId: string, dayKey?: DateKey): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore, latestToday) => {
        const res = await repeatLastWorkoutAction(latestStore, dayKey ?? latestToday, habitId);
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation]
  );

  const setDayExercises = useCallback(
    (habitId: string, dayKey: DateKey, names: string[]): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore) => {
        const res = await setDayExercisesAction(latestStore, habitId, dayKey, names);
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation]
  );

  const addCustomExercise = useCallback(
    (
      group: string,
      rawName: string
    ): Promise<{ ok: boolean; name?: string; reason?: string }> =>
      enqueueStoreMutation(async (latestStore) => {
        const res = await addCustomExerciseAction(latestStore, group, rawName);
        return {
          store: res.store,
          result: { ok: res.ok, name: res.name, reason: res.reason },
        };
      }),
    [enqueueStoreMutation]
  );

  const addHabit = useCallback(
    (values: HabitFormValues): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore, latestToday) => {
        const res = await addHabitAction(latestStore, latestToday, values);
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation]
  );

  const updateHabit = useCallback(
    (id: string, values: HabitFormValues): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore) => {
        const res = await updateHabitAction(latestStore, id, values);
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation]
  );

  const deleteHabit = useCallback(
    (id: string): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore) => {
        const res = await deleteHabitAction(latestStore, id);
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation]
  );

  const setHabitArchived = useCallback(
    (id: string, archived: boolean): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore) => {
        const res = await setHabitArchivedAction(latestStore, id, archived);
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation]
  );

  const toggleSkip = useCallback(
    (habitId: string, dateKey?: DateKey): Promise<{ ok: boolean; doneAfter: boolean }> =>
      enqueueStoreMutation(async (latestStore, latestToday) => {
        const targetDate = dateKey ?? latestToday;
        const res = await toggleSkipAction(latestStore, targetDate, habitId);
        const doneAfter = res.ok ? allDoneToday(res.store, targetDate) : false;
        const target = res.store.habits.find((h) => h.id === habitId);
        if (
          res.ok &&
          targetDate === latestToday &&
          target &&
          isHabitSkipped(res.store, target.id, latestToday)
        ) {
          void dismissDeliveredForHabit(habitId, doneAfter);
        }
        return {
          store: res.store,
          result: { ok: res.ok, doneAfter },
        };
      }),
    [enqueueStoreMutation]
  );

  const setHabitNote = useCallback(
    (habitId: string, note: string, dateKey?: DateKey): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore, latestToday) => {
        const res = await setHabitNoteAction(latestStore, dateKey ?? latestToday, habitId, note);
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation]
  );

  const moveHabitOrder = useCallback(
    (habitId: string, direction: 'up' | 'down', dateKey?: DateKey): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore, latestToday) => {
        const res = await moveHabitOrderAction(
          latestStore,
          dateKey ?? latestToday,
          habitId,
          direction
        );
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation]
  );

  const resetStats = useCallback(
    (): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore, _latestToday, latestSettings) => {
        const res = await resetStatsAction(latestStore, latestSettings);
        await refreshHasUndo();
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation, refreshHasUndo]
  );

  const undoReset = useCallback(
    (): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore, latestToday) => {
        const res = await undoResetAction(latestStore, latestToday);
        await refreshHasUndo();
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation, refreshHasUndo]
  );

  const setSound = useCallback(async (on: boolean): Promise<boolean> => {
    const res = await updateSettingsAction(settingsRef.current, { sound: on });
    settingsRef.current = res.settings;
    setSettings(res.settings);
    return res.ok;
  }, []);

  const setVibration = useCallback(async (on: boolean): Promise<boolean> => {
    const res = await updateSettingsAction(settingsRef.current, { vibration: on });
    settingsRef.current = res.settings;
    setSettings(res.settings);
    return res.ok;
  }, []);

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
    (parsed: BackupFile): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore, latestToday, latestSettings) => {
        const res = await confirmRestoreAction(latestStore, latestSettings, parsed, latestToday);
        await refreshHasUndo();
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation, refreshHasUndo]
  );

  const undoRestore = useCallback(
    (): Promise<boolean> =>
      enqueueStoreMutation(async (latestStore, latestToday) => {
        const res = await undoRestoreAction(latestStore, latestToday);
        await refreshHasUndo();
        return { store: res.store, result: res.ok };
      }),
    [enqueueStoreMutation, refreshHasUndo]
  );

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
        nudgeFrequency,
        setNudgeFrequency,
        nudgeTone,
        setNudgeTone,
        motionSetting,
        setMotionSetting,
        motionOn,
        tourDone,
        completeTour,
        pendingBanner,
        setPendingBanner,
        focusedHabitId,
        setFocusedHabitId,
        setSound,
        setVibration,
        exportBackupText,
        restoreFromText,
        confirmRestore,
        undoRestore,
        toggleHabit,
        stepHabitCount,
        repeatLastWorkout,
        setDayExercises,
        addCustomExercise,
        addHabit,
        updateHabit,
        deleteHabit,
        setHabitArchived,
        toggleSkip,
        setHabitNote,
        moveHabitOrder,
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
