import * as feedback from '../feedback/feedback';
import { isHabitDone } from '../logic/store';
import type { DateKey, Store } from '../types';

export interface ForegroundNotificationInput {
  kind: unknown;
  habitId: unknown;
  title: string | null | undefined;
  store: Store;
  today: DateKey;
  onBanner: (msg: string) => void;
}

/**
 * Handle a notification received while the app is in the foreground.
 * Nudges are ignored; alarms play the 4s chime + vibration unless the habit
 * is already done today; normal reminders play the short confirm chime.
 */
export function handleForegroundNotification({
  kind,
  habitId,
  title,
  store,
  today,
  onBanner,
}: ForegroundNotificationInput): void {
  if (kind === 'nudge') {
    return;
  }

  if (kind === 'test') {
    feedback.reminderFired();
    onBanner('Test notification received');
    return;
  }

  if (kind === 'alarm') {
    if (typeof habitId === 'string') {
      const habit = store.habits.find((h) => h.id === habitId);
      if (habit && isHabitDone(store, habit, today)) {
        return;
      }
    }
    feedback.alarmFired();
    if (title) {
      onBanner(`${title} reminder`);
    }
    return;
  }

  feedback.reminderFired();
  if (title) {
    onBanner(`${title} reminder`);
  }
}
