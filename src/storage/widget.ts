import { NativeModules, Platform } from 'react-native';

import {
  buildWidgetSnapshot,
  type PendingWidgetToggle,
} from '../logic/widget';
import type { DateKey, Store } from '../types';

interface PunchoutWidgetNative {
  updateWidget: (snapshotJson: string) => void;
  drainPendingToggles: () => Promise<string>;
}

function getWidgetModule(): PunchoutWidgetNative | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules.PunchoutWidget as PunchoutWidgetNative | undefined;
  if (!mod || typeof mod.updateWidget !== 'function') return null;
  return mod;
}

/** Push today's habit snapshot to the Android home screen widget (no-op if unavailable). */
export function syncWidgetSnapshot(store: Store, today: DateKey): void {
  const mod = getWidgetModule();
  if (!mod) return;
  try {
    const snapshot = buildWidgetSnapshot(store, today);
    mod.updateWidget(JSON.stringify(snapshot));
  } catch {
    // Ignore native bridge errors when widget is not mounted.
  }
}

/** Read and clear any habit ticks made from the Android home screen widget. */
export async function drainPendingWidgetToggles(): Promise<PendingWidgetToggle[]> {
  const mod = getWidgetModule();
  if (!mod || typeof mod.drainPendingToggles !== 'function') return [];
  try {
    const raw = await mod.drainPendingToggles();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingWidgetToggle =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as PendingWidgetToggle).habitId === 'string' &&
        typeof (item as PendingWidgetToggle).dateKey === 'string' &&
        typeof (item as PendingWidgetToggle).done === 'boolean'
    );
  } catch {
    return [];
  }
}
