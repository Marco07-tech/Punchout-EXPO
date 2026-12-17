import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import {
  loadMutedNudgesDate,
  loadNudgeFrequency,
  loadNudgeTone,
  loadStore,
} from '../storage/storage';
import { syncNotifications } from './scheduler';

export const PUNCHOUT_NOTIFICATION_REFILL_TASK = 'punchout-notification-refill';

if (Platform.OS !== 'web' && process.env.NODE_ENV !== 'test') {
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

/**
 * Register the periodic background task that refills the 7-day notification
 * schedule even if the user does not open the app for several days.
 */
export async function registerBackgroundNotificationRefill(): Promise<void> {
  if (Platform.OS === 'web' || process.env.NODE_ENV === 'test') return;
  try {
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
