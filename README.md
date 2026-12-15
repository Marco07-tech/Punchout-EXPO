# Punchout

An offline-first habit tracker for Android and iOS built with Expo, React Native, and TypeScript. Punchout pairs a tactile brutalist paper-and-ink UI with a thermal-receipt completion celebration, workout/study checklists, local reminders, and portable JSON backups.

## Features

- **Today screen**: Shows today's scheduled habits, completion progress ring, overall streak, best streak, gym rest days used, and quick tick/repeat/edit/delete actions.
- **Categories & checklists**: Supports `Water`, `Gym` (exercise checklist + "Repeat last workout"), `Study` (topic checklist + "Repeat last topics"), `Code`, `Break from screen`, `No social media`, and `Custom` habits.
- **Thermal bill receipt**: Completing all scheduled habits for the day opens an animated thermal receipt (`ORDER #NNNN`) with stepped printer progress, sound effects, and haptics.
- **Stats**: 30-day completion rate, overall streak, best streak, rest days used, 30-day heatmap, per-habit breakdown, and reset with one-step Undo.
- **Local reminders & per-habit alarms**: Rolling 7-day notification schedule (up to 60 upcoming slots) with interval reminders for `Water` and `Break from screen`, optional 4-second alarms for fixed-time habits (`Gym`/`Study` ring even in silent/vibrate mode; other habits follow ringer mode), plus in-app foreground banners and alarm playback.
- **Backup & restore**: Export to a `.json` file and clipboard, import from file or pasted text with strict schema validation, and undo the last restore.
- **Settings**: Sound toggle, Vibration toggle, Reminders permission status, and Backup controls.

## Screenshots

_Screenshots placeholder — add device captures here before store submission._

## Tech Stack

- **Framework**: Expo (SDK 58), React Native, Expo Router, TypeScript (strict mode)
- **Persistence**: `@react-native-async-storage/async-storage`
- **Feedback**: `expo-audio` (pre-rendered 16-bit PCM WAVs), `expo-haptics`
- **Notifications**: `expo-notifications`
- **Backup I/O**: `expo-file-system`, `expo-sharing`, `expo-clipboard`, `expo-document-picker`
- **Tests**: Jest + `ts-jest`

## Getting Started

```bash
npm install
npx expo start
```

To regenerate the `.wav` sound assets in `assets/sounds/`:

```bash
npm run sounds
```

## Testing & Type Checking

```bash
npm test
npx tsc --noEmit
```

## Building an Android APK (EAS)

```bash
npx eas-cli@latest login
npx eas-cli@latest build:configure
npx eas-cli@latest build -p android --profile preview
```

See [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md) for the full release workflow.

## Data and Privacy

- **100% offline**: Punchout makes no network requests and has no user accounts, analytics, or cloud sync.
- **Local storage**: All habits, completion logs, custom exercises, and settings stay on your device under `AsyncStorage` (`habitStore.v1`, `habitSettings.v1`, `habitStore.v1.prev`).
- **User-controlled backups**: Exporting creates a plain JSON file you can save or share anywhere.

## Backup Format

```json
{
  "app": "punchout",
  "version": 1,
  "exportedAt": "2026-11-09T12:00:00.000Z",
  "data": {
    "habits": [],
    "log": {},
    "customExercises": {}
  },
  "settings": {
    "sound": true,
    "vibration": true
  }
}
```

- `app` must be `"punchout"` and `version` must be `1`.
- `data.habits` holds up to `100` habits; `data.log` holds up to `2000` date keys (`YYYY-MM-DD`).
- Habits include an optional `alarm` boolean (`false` by default and always `false` for interval categories). Old backups without `alarm` import cleanly; backups exported by this version include `"alarm"`, so older app versions would reject them.
- `settings` is validated on import and intentionally not applied during restore (only `habits`, `log`, and `customExercises` are replaced).

## Per-Habit Alarms & Android Channels

Fixed-time habits can enable **Alarm** in the habit form. When enabled, the alarm replaces that habit's normal reminder notification (one notification per slot).

| Channel ID | Name | Importance | Sound | Audio Usage | Behaviour |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `reminders` | Reminders | `DEFAULT` | Default | Notification | Standard habit reminders |
| `nudges` | Nudges | `DEFAULT` | Default | Notification | Random nudges (10:00–22:00) |
| `alarm-loud-v1` | Alarms (Gym and Study) | `MAX` | `punchout_alarm.wav` | `ALARM` | Rings & vibrates even in silent/vibrate |
| `alarm-soft-v1` | Alarms (other habits) | `HIGH` | `punchout_alarm.wav` | `NOTIFICATION` | Follows ringer mode; vibrates in vibrate mode |

## Pull Cord and Theme Reveal

Settings includes a pull-cord Light/Dark switch hanging from the top-right of the screen:

- **What it does**: Pulling the handle past the threshold (with a 5 px detent and haptic) or tapping it switches between Light and Dark (setting the explicit theme preference and turning System off) and floods the screen with a circular reveal expanding from the cord anchor.
- **Libraries**: Built with `react-native-gesture-handler`, `react-native-reanimated`, `react-native-svg`, and `@shopify/react-native-skia` (`makeImageFromView` snapshot + inverted circular clip). Note that `@shopify/react-native-skia` requires a development or EAS build (not bundled in Expo Go).
- **Fallbacks**: When Motion is off or Reduce Motion is enabled, the switch happens instantly without springs or a circular reveal. If capturing the root view snapshot fails or takes longer than 300 ms, the switch falls back to a brief cross-fade and logs the issue in memory.

## Android Home Screen Widget

- **What it does**: Displays today's progress, current streak, and up to 5 scheduled habits on the Android home screen, with one-tap checkbox toggling that syncs back into the app.
- **Native build required**: Implemented via the `./plugins/withPunchoutWidget` Expo Config Plugin; requires a development or EAS build (`eas build` / `npx expo run:android`).
