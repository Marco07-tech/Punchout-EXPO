# Punchout Release Checklist

Run through this checklist before building and distributing a new APK or store bundle.

1. **Run automated checks**
   - `npm test` — all Jest suites must pass.
   - `npx tsc --noEmit` — zero TypeScript errors.
   - `npx expo-doctor` — no configuration or dependency issues.
   - `npx expo install --check` — all Expo packages match SDK versions.
   - `npx expo export --platform android` — verify production JS bundle exports cleanly, then delete `dist/`.

2. **Verify version & identity**
   - Confirm `version` in `app.json` (and `android.package` / `ios.bundleIdentifier` remain `com.marco07tech.punchout`).
   - Confirm `eas.json` has `autoIncrement: true` so Android `versionCode` increments automatically.

3. **Back up personal data first**
   - Before installing a new test APK over an existing install on your phone, open **Settings → Backup → Export my data** and save a `.json` backup just in case.

4. **Build**
   - Preview APK: `npx eas-cli@latest build -p android --profile preview`
   - Production AAB: `npx eas-cli@latest build -p android --profile production`

5. **Install over the previous version**
   - Download the APK from the EAS build link on your Android device and install it over the existing Punchout app (do not uninstall first if you want to verify data upgrade).

6. **Smoke test on device**
   - App opens without white flash; existing habits and history are intact.
   - Tick a habit: sound and haptic match Settings toggles.
   - Complete all habits for today: thermal bill receipt opens and plays synced print/ding/tear audio.
   - Open Stats, test Reset + Undo.
   - Open Settings: verify Sound, Vibration, Reminders status, Export, and Import/Undo.
   - Schedule a habit 2 minutes ahead and verify local notification arrives when locked/backgrounded.
