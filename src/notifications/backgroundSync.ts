import { Platform } from 'react-native';

import {
  loadMutedNudgesDate,
  loadNudgeFrequency,
  loadNudgeTone,
  loadStore,
} from '../storage/storage';
import { syncNotifications } from './scheduler';

export const PUNCHOUT_NOTIFICATION_REFILL_TASK = 'punchout-notification-refill';

let taskDefined = false;

function getTaskModules(): {
  BackgroundTask: typeof import('expo-background-task');
  TaskManager: typeof import('expo-task-manager');
} | null {
  if (Platform.OS === 'web' || process.env.NODE_ENV === 'test') {
    return null;
  }
  try {
    // Dynamic require prevents synchronous native module errors from crashing app launch.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const TaskManager = require('expo-task-manager') as typeof import('expo-task-manager');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const BackgroundTask = require('expo-background-task') as typeof import('expo-background-task');
    return { BackgroundTask, TaskManager };
  } catch {
    return null;
  }
}

function ensureTaskDefined(): boolean {
  if (taskDefined) return true;
  const mods = getTaskModules();
  if (!mods) return false;
  try {
    const { BackgroundTask, TaskManager } = mods;
    if (!TaskManager.isTaskDefined(PUNCHOUT_NOTIFICATION_REFILL_TASK)) {
      TaskManager.defineTask(PUNCHOUT_NOTIFICATION_REFILL_TASK, async () => {
        try {
          const now = new Date();
          const [store, frequency, mutedDate, tone] = await Promise.all([
            loadStore(now),
            loadNudgeFrequency(),
            loadMutedNudgesDate(),
            loadNudgeTone(),
          ]);
          await syncNotifications(store, { frequency, mutedDate, tone }, now);
          return BackgroundTask.BackgroundTaskResult.Success;
        } catch {
          return BackgroundTask.BackgroundTaskResult.Failed;
        }
      });
    }
    taskDefined = true;
    return true;
  } catch {
    return false;
  }
}

// Attempt top-level definition safely for headless background wakes; never throw on startup.
ensureTaskDefined();

/**
 * Register the periodic background task that refills the 7-day notification
 * schedule even if the user does not open the app for several days.
 */
export async function registerBackgroundNotificationRefill(): Promise<void> {
  if (!ensureTaskDefined()) return;
  const mods = getTaskModules();
  if (!mods) return;
  try {
    const { BackgroundTask, TaskManager } = mods;
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    const registered = await TaskManager.isTaskRegisteredAsync(
      PUNCHOUT_NOTIFICATION_REFILL_TASK
    );
    if (!registered) {
      await BackgroundTask.registerTaskAsync(PUNCHOUT_NOTIFICATION_REFILL_TASK, {
        minimumInterval: 60 * 12,
      });
    }
  } catch {
    // Background task registration is best-effort; foreground sync remains primary.
  }
}
