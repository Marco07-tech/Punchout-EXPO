const fs = require('node:fs');
const path = require('node:path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

const DEFAULT_PACKAGE = 'com.marco07tech.punchout';
const BOOT_RECEIVER_NAME = '.notifications.PunchoutBootReceiver';

function buildModuleKt(pkg) {
  return `package ${pkg}.notifications

import android.app.AlarmManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class PunchoutNotificationsModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "PunchoutNotifications"

    @ReactMethod
    fun canScheduleExactAlarms(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                promise.resolve(true)
                return
            }
            val alarmManager = reactContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            promise.resolve(alarmManager?.canScheduleExactAlarms() ?: false)
        } catch (t: Throwable) {
            promise.reject("EXACT_ALARM_CHECK_FAILED", t)
        }
    }

    @ReactMethod
    fun isIgnoringBatteryOptimizations(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                promise.resolve(true)
                return
            }
            val powerManager = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
            promise.resolve(powerManager?.isIgnoringBatteryOptimizations(reactContext.packageName) ?: false)
        } catch (t: Throwable) {
            promise.reject("BATTERY_CHECK_FAILED", t)
        }
    }

    @ReactMethod
    fun consumePendingResyncReason(promise: Promise) {
        try {
            val prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val reason = prefs.getString(KEY_RESYNC_REASON, null)
            if (reason != null) {
                prefs.edit().remove(KEY_RESYNC_REASON).apply()
            }
            promise.resolve(reason)
        } catch (t: Throwable) {
            promise.resolve(null)
        }
    }

    companion object {
        const val PREFS_NAME = "punchout_notifications_meta"
        const val KEY_RESYNC_REASON = "pending_resync_reason"
    }
}
`;
}

function buildPackageKt(pkg) {
  return `package ${pkg}.notifications

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class PunchoutNotificationsPackage : ReactPackage {
    override fun createNativeModules(
        reactContext: ReactApplicationContext
    ): List<NativeModule> {
        return listOf(PunchoutNotificationsModule(reactContext))
    }

    override fun createViewManagers(
        reactContext: ReactApplicationContext
    ): List<ViewManager<*, *>> {
        return emptyList()
    }
}
`;
}

function buildBootReceiverKt(pkg) {
  return `package ${pkg}.notifications

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class PunchoutBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (
            action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            action == Intent.ACTION_TIMEZONE_CHANGED
        ) {
            val prefs = context.getSharedPreferences(
                PunchoutNotificationsModule.PREFS_NAME,
                Context.MODE_PRIVATE
            )
            prefs.edit()
                .putString(PunchoutNotificationsModule.KEY_RESYNC_REASON, action)
                .apply()
        }
    }
}
`;
}

function writeFileEnsureDir(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function withPunchoutNotifications(config) {
  const pkg = config.android?.package || DEFAULT_PACKAGE;

  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults;
    if (!manifest.manifest['uses-permission']) {
      manifest.manifest['uses-permission'] = [];
    }
    const perms = manifest.manifest['uses-permission'];
    if (!perms.some((p) => p.$?.['android:name'] === 'android.permission.RECEIVE_BOOT_COMPLETED')) {
      perms.push({ $: { 'android:name': 'android.permission.RECEIVE_BOOT_COMPLETED' } });
    }

    const app = manifest.manifest.application?.[0];
    if (!app) return modConfig;

    if (!app.receiver) app.receiver = [];
    const existingIdx = app.receiver.findIndex(
      (r) => r.$?.['android:name'] === BOOT_RECEIVER_NAME
    );
    const receiverEntry = {
      $: {
        'android:name': BOOT_RECEIVER_NAME,
        'android:exported': 'false',
      },
      'intent-filter': [
        {
          action: [
            { $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } },
            { $: { 'android:name': 'android.intent.action.MY_PACKAGE_REPLACED' } },
            { $: { 'android:name': 'android.intent.action.TIMEZONE_CHANGED' } },
          ],
        },
      ],
    };

    if (existingIdx >= 0) {
      app.receiver[existingIdx] = receiverEntry;
    } else {
      app.receiver.push(receiverEntry);
    }

    return modConfig;
  });

  config = withMainApplication(config, (modConfig) => {
    let contents = modConfig.modResults.contents;
    const importLine = `import ${pkg}.notifications.PunchoutNotificationsPackage`;
    if (!contents.includes(importLine)) {
      contents = contents.replace(
        /^package\s+[^\r\n]+/m,
        (match) => `${match}\n\n${importLine}`
      );
    }
    if (!contents.includes('PunchoutNotificationsPackage()')) {
      contents = contents.replace(
        /PackageList\(this\)\.packages\.apply\s*\{/,
        (match) => `${match}\n              add(PunchoutNotificationsPackage())`
      );
    }
    modConfig.modResults.contents = contents;
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    (modConfig) => {
      const mainDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main'
      );
      const pkgPath = pkg.split('.').join(path.sep);

      writeFileEnsureDir(
        path.join(mainDir, 'java', pkgPath, 'notifications', 'PunchoutNotificationsModule.kt'),
        buildModuleKt(pkg)
      );
      writeFileEnsureDir(
        path.join(mainDir, 'java', pkgPath, 'notifications', 'PunchoutNotificationsPackage.kt'),
        buildPackageKt(pkg)
      );
      writeFileEnsureDir(
        path.join(mainDir, 'java', pkgPath, 'notifications', 'PunchoutBootReceiver.kt'),
        buildBootReceiverKt(pkg)
      );

      return modConfig;
    },
  ]);

  return config;
}

module.exports = withPunchoutNotifications;
