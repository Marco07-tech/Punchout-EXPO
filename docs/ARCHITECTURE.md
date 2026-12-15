# Punchout Architecture

This document explains how Punchout is structured, how data flows through the app, and why key technical decisions were made.

## 1. Layers

1. **Logic (`src/logic/`)** — Pure TypeScript functions with zero React or device-API imports. Covers dates (`dates.ts`), store sanitization and helpers (`store.ts`), streak and rest-day math (`streaks.ts`), stats (`stats.ts`), habit form validation (`habitForm.ts`), exercise/topic picker (`picker.ts`), thermal receipt formatting (`receipt.ts`, `bill.ts`), backup validation (`backup.ts`), and reminder planning (`reminders.ts`, `reminderPlan.ts`).
2. **Storage (`src/storage/`)** — Persistence wrappers around `AsyncStorage` (`storage.ts` with `loadStore`, `saveStore`, `commitStore`, `loadSettings`, `saveSettings`, `migrateStoreData`; `snapshot.ts` for `habitStore.v1.prev` undo snapshots).
3. **State (`src/state/`)** — `actions.ts` coordinates logic + storage (`commitStore` rollbacks on write failure), and `StoreContext.tsx` (`StoreProvider`) holds the in-memory `store`, `settings`, `today`, `hasUndo`, `notificationStatus`, and side-effect subscriptions (app foreground/background, notification listeners).
4. **UI (`src/app/`, `src/components/`, `src/theme/`)** — Expo Router screens (`index.tsx` for Today, `habit-form.tsx`, `picker.tsx`, `bill.tsx`, `stats.tsx`, `settings.tsx`), reusable UI (`HabitCard.tsx`, `BottomNav.tsx`, `TimedBanner.tsx`, `ErrorBoundary.tsx`), and brutalist design tokens (`tokens.ts`, `HardShadow.tsx`, `HabitIcon.tsx`, `components.tsx`).
5. **Feedback (`src/feedback/`, `src/tools/synth.ts`)** — `synth.ts` generates deterministic 16-bit mono WAV files at build/script time into `assets/sounds/`. `sound.ts` preloads them via `expo-audio`, and `feedback.ts` + `billFeedback.ts` coordinate sound and `expo-haptics` according to user settings.
6. **Notifications (`src/notifications/`)** — `permission.ts` manages OS permission status and the Android `Reminders` channel. `scheduler.ts` debounces and serializes calls to `expo-notifications` using `planNotifications()`.

## 2. Data Flow Example: Ticking a Habit

When the user taps a habit checkbox on Today:

1. **UI (`src/app/index.tsx`)**: `HabitCard` calls `handleToggle(habitId)`.
2. **State (`src/state/StoreContext.tsx` -> `src/state/actions.ts`)**: `toggleHabit` calls `toggleHabitAction(store, today, habitId)`.
3. **Logic (`src/logic/store.ts`)**: `setDone` produces a new immutable `Store` with `log[today][habitId]` updated.
4. **Storage (`src/storage/storage.ts`)**: `commitStore` writes `habitStore.v1` to `AsyncStorage`. If writing fails, it returns `{ store: current, ok: false }` so the UI never shows unsaved state.
5. **Feedback (`src/feedback/feedback.ts`)**: `index.tsx` calls `feedback.tick(!wasChecked)` (plays `tick-on.wav` or `tick-off.wav` + medium haptic). If this tick completed all scheduled habits for today (`shouldAutoOpenBill`), it calls `feedback.dayComplete()` and schedules opening `/bill`.
6. **Notifications (`src/state/StoreContext.tsx` -> `src/notifications/scheduler.ts`)**: Because `store` updated, `scheduleNotificationSync(store)` debounces by 500 ms and runs `syncNotifications`, which cancels scheduled notifications and re-schedules the next 7 days — skipping today's remaining slots for the newly completed habit.

## 3. Streak and Gym Rest-Day Rules

- **Scheduled days**: Each habit stores `days` as weekday integers (`0` = Monday ... `6` = Sunday). Days where a habit is not scheduled do not break its streak.
- **Overall streak (`src/logic/streaks.ts`)**: Counts consecutive days ending on `today` (or `yesterday` if `today` is not yet complete) where all scheduled habits were completed.
- **Gym rest-day grace**: If a day has only a `Gym` habit missed (and all other scheduled habits were done), Punchout can treat that missed gym day as a rest day without breaking the streak, up to **2 rest days per ISO week (Monday–Sunday)**. Rest days are counted and shown as `restDaysUsed` (`0/2`..`2/2`).
- **Habit streak**: Counts consecutive scheduled days on which that individual habit was completed.

## 4. Testing Strategy

- **Pure unit tests (`src/logic/__tests__/`, `src/tools/__tests__/`)**: Fast Jest tests covering dates, streaks, gym rest days, stats, bill triggers, habit form validation, picker filtering, reminder planning, WAV synthesis, and all `validateImport` error messages.
- **Storage & state tests (`src/storage/__tests__/`, `src/state/__tests__/`)**: Mock `AsyncStorage` to test persistence round-trips, poison-key stripping, write-failure rollbacks, snapshot undo safety, schema migration, and worst-case performance (100 habits, 2000 log days).
- **Feedback & config tests (`src/feedback/__tests__/`, `src/__tests__/`)**: Mock `expo-audio` and `expo-haptics` to verify settings gating, and validate `app.json` identity and asset paths.

## 5. Key Design Decisions

- **Offline-first**: Zero network calls, zero accounts, zero servers. Data is always available and private on-device.
- **Pure logic layer**: Separating `src/logic/` from React and Expo APIs makes business rules deterministic, easy to port from the original web app, and testable in milliseconds.
- **Rolling 7-day notification schedule**: Android and iOS limit the number of pending local notifications (64 on iOS). Planning 7 days ahead capped at 60 items, refreshed on every change and foreground open, avoids OS limits while keeping interval reminders accurate when habits are ticked done.
- **Pre-rendered WAV sounds**: React Native does not ship the browser Web Audio API. Synthesizing the original tones/noise into `.wav` assets once and preloading them with `expo-audio` gives zero-latency, deterministic playback without runtime DSP overhead.
- **Native rewrite instead of a WebView**: A WebView wrapper suffers from unreliable background notification scheduling, non-native file/share pickers, and browser storage eviction. Rewriting in React Native + Expo gives real OS local notifications, native haptics, native share/document sheets, and reliable `AsyncStorage`.

## 6. Per-Habit Alarms & Android Channels

Fixed-time habits support an optional `alarm: boolean` field (default `false`; always `false` for interval categories `Water` and `Break from screen`). `alarmChannelFor(habit)` maps enabled alarms to versioned Android channels so channel sound/importance/audio-usage settings are immutable per channel ID:

| Channel ID | Name | Importance | Sound | Audio Usage | Vibration |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `reminders` | Reminders | `DEFAULT` | Default | Notification | Default |
| `nudges` | Nudges | `DEFAULT` | Default | Notification | Default |
| `alarm-loud-v1` | Alarms (Gym and Study) | `MAX` | `punchout_alarm.wav` | `ALARM` | `ALARM_VIBRATION_PATTERN` (~2.9 s) |
| `alarm-soft-v1` | Alarms (other habits) | `HIGH` | `punchout_alarm.wav` | `NOTIFICATION` | `ALARM_VIBRATION_PATTERN` (~2.9 s) |

- **Backup compatibility**: Backup `version` remains `1`. `alarm` is an optional boolean in `ALLOWED_HABIT_KEYS`: old backups without `alarm` import cleanly with `alarm = false`, while backups exported by this version include `"alarm"` and would be rejected by older app versions.

## 7. Pull Cord and Theme Reveal

Settings includes a tactile pull-cord switch (`src/components/PullCord/PullCord.tsx`) hanging from the top-right edge of the screen. Pure resistance, detent, spring conversion, curve, glyph, and reveal-radius math live in `src/logic/pullCord.ts`.

- **Libraries**: `react-native-gesture-handler` (`Pan` gesture on the UI thread with `GestureHandlerRootView` at the root), `react-native-reanimated` (UI-thread stretch/swing springs and reveal progress), `react-native-svg` (curved cord and 5x5 dot glyph), and `@shopify/react-native-skia` (`makeImageFromView` snapshot + inverted circular clip reveal in `src/components/PullCord/ThemeReveal.tsx`).
- **Reveal flow**: Before switching the theme, `ThemeRevealProvider` captures a snapshot of the root view (`collapsable={false}`), saves the explicit `'light'` or `'dark'` preference via `ThemeProvider` (turning `system` off), waits two animation frames for the new theme to render, and expands an inverted circular clip from the cord anchor over `700 ms` before unmounting and calling `image.dispose()`.
- **Fallbacks**: When `motionEnabled` is `false` (Motion Off or system Reduce Motion), the cord does not spring or swing and theme switches happen instantly without a reveal. If `makeImageFromView` throws, returns `null`, or exceeds `300 ms`, the error is logged to the in-memory `getRevealProblems()` buffer and the theme switches with a short `150 ms` cross-fade. If saving the theme preference fails, `ThemeContext` reverts the state, the overlay cancels, and Settings shows the storage error banner.

## 8. Android Home Screen Widget

An Expo Config Plugin ([plugins/withPunchoutWidget.js](plugins/withPunchoutWidget.js)) generates the native Android `AppWidgetProvider` (`PunchoutWidgetProvider`), XML layout/drawables, and `PunchoutWidgetModule` bridge during prebuild/EAS builds (not available in Expo Go).

- **Live sync**: `StoreContext` pushes a compact JSON snapshot (`buildWidgetSnapshot` in `src/logic/widget.ts`, up to 5 habits) to `SharedPreferences` via `syncWidgetSnapshot` (`src/storage/widget.ts`) whenever the store or date changes.
- **Interactive ticks**: Tapping a normal habit on the widget toggles it immediately in `SharedPreferences` and queues a pending toggle; when the app opens or resumes, `StoreContext` drains `pending_toggles` and commits them into `AsyncStorage` (`habitStore.v1`).
