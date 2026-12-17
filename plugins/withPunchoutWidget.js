const fs = require('node:fs');
const path = require('node:path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

const DEFAULT_PACKAGE = 'com.marco07tech.punchout';
const RECEIVER_NAME = '.widget.PunchoutWidgetProvider';

const WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="110dp"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/punchout_widget"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen" />
`;

const WIDGET_BG_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#F2E8DA" />
    <stroke android:width="3dp" android:color="#3B2418" />
</shape>
`;

const WIDGET_BADGE_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#8EC5FF" />
    <stroke android:width="2dp" android:color="#3B2418" />
</shape>
`;

function buildRowXml(index) {
  return `    <LinearLayout
        android:id="@+id/widget_row_${index}"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="horizontal"
        android:gravity="center_vertical"
        android:paddingTop="5dp"
        android:paddingBottom="5dp"
        android:visibility="gone">

        <TextView
            android:id="@+id/widget_check_${index}"
            android:layout_width="28dp"
            android:layout_height="wrap_content"
            android:text="[ ]"
            android:textColor="#3B2418"
            android:textSize="13sp"
            android:textStyle="bold"
            android:fontFamily="monospace" />

        <TextView
            android:id="@+id/widget_name_${index}"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:ellipsize="end"
            android:maxLines="1"
            android:textColor="#3B2418"
            android:textSize="14sp"
            android:textStyle="bold" />
    </LinearLayout>`;
}

const WIDGET_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="12dp"
    android:background="@drawable/punchout_widget_bg">

    <LinearLayout
        android:id="@+id/widget_header"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="horizontal"
        android:gravity="center_vertical"
        android:paddingBottom="6dp">

        <TextView
            android:id="@+id/widget_title"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:text="PUNCHOUT"
            android:textColor="#3B2418"
            android:textSize="13sp"
            android:textStyle="bold"
            android:letterSpacing="0.08" />

        <TextView
            android:id="@+id/widget_streak"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:paddingLeft="6dp"
            android:paddingRight="6dp"
            android:paddingTop="2dp"
            android:paddingBottom="2dp"
            android:layout_marginEnd="6dp"
            android:background="@drawable/punchout_widget_badge"
            android:text="0D"
            android:textColor="#3B2418"
            android:textSize="11sp"
            android:textStyle="bold"
            android:fontFamily="monospace" />

        <TextView
            android:id="@+id/widget_progress"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="0/0"
            android:textColor="#3B2418"
            android:textSize="12sp"
            android:textStyle="bold"
            android:fontFamily="monospace" />
    </LinearLayout>

    <TextView
        android:id="@+id/widget_empty"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:paddingTop="6dp"
        android:text="Open Punchout to add or sync habits."
        android:textColor="#6E5343"
        android:textSize="12sp"
        android:visibility="gone" />

${[0, 1, 2, 3, 4].map(buildRowXml).join('\n\n')}
</LinearLayout>
`;

function buildProviderKt(pkg) {
  return `package ${pkg}.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import ${pkg}.R
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class PunchoutWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            renderWidget(context, appWidgetManager, appWidgetId)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_TOGGLE) {
            val index = intent.getIntExtra(EXTRA_INDEX, -1)
            if (index >= 0) {
                handleToggle(context, index)
            }
        }
    }

    private fun handleToggle(context: Context, index: Int) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SNAPSHOT, null) ?: return
        try {
            val snapshot = JSONObject(raw)
            val dateKey = snapshot.optString("dateKey", "")
            if (dateKey.isEmpty() || dateKey != todayKey()) {
                updateAllWidgets(context)
                return
            }
            val items = snapshot.optJSONArray("items") ?: return
            if (index >= items.length()) return

            val item = items.getJSONObject(index)
            if (item.optBoolean("isItemsHabit", false) || item.optBoolean("skipped", false)) {
                return
            }

            val nextDone = !item.optBoolean("done", false)
            item.put("done", nextDone)

            var doneCount = 0
            for (i in 0 until items.length()) {
                if (items.getJSONObject(i).optBoolean("done", false)) {
                    doneCount++
                }
            }
            snapshot.put("done", doneCount)

            val pendingRaw = prefs.getString(KEY_PENDING_TOGGLES, "[]") ?: "[]"
            val pending = JSONArray(pendingRaw)
            val toggleObj = JSONObject()
            toggleObj.put("habitId", item.optString("id", ""))
            toggleObj.put("dateKey", dateKey)
            toggleObj.put("done", nextDone)
            pending.put(toggleObj)

            prefs.edit()
                .putString(KEY_SNAPSHOT, snapshot.toString())
                .putString(KEY_PENDING_TOGGLES, pending.toString())
                .apply()

            updateAllWidgets(context)
        } catch (_: Exception) {
            // Ignore malformed JSON
        }
    }

    companion object {
        const val PREFS_NAME = "punchout_widget"
        const val KEY_SNAPSHOT = "snapshot"
        const val KEY_PENDING_TOGGLES = "pending_toggles"
        const val ACTION_TOGGLE = "${pkg}.WIDGET_TOGGLE"
        const val EXTRA_INDEX = "habit_index"

        private val ROW_IDS = intArrayOf(
            R.id.widget_row_0,
            R.id.widget_row_1,
            R.id.widget_row_2,
            R.id.widget_row_3,
            R.id.widget_row_4
        )
        private val CHECK_IDS = intArrayOf(
            R.id.widget_check_0,
            R.id.widget_check_1,
            R.id.widget_check_2,
            R.id.widget_check_3,
            R.id.widget_check_4
        )
        private val NAME_IDS = intArrayOf(
            R.id.widget_name_0,
            R.id.widget_name_1,
            R.id.widget_name_2,
            R.id.widget_name_3,
            R.id.widget_name_4
        )

        private fun todayKey(): String {
            return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        }

        fun updateAllWidgets(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val component = ComponentName(context, PunchoutWidgetProvider::class.java)
            val ids = manager.getAppWidgetIds(component)
            for (id in ids) {
                renderWidget(context, manager, id)
            }
        }

        private fun launchPendingIntent(context: Context): PendingIntent {
            val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
                ?: Intent()
            launchIntent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            return PendingIntent.getActivity(
                context,
                0,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        private fun togglePendingIntent(context: Context, index: Int): PendingIntent {
            val intent = Intent(context, PunchoutWidgetProvider::class.java).apply {
                action = ACTION_TOGGLE
                putExtra(EXTRA_INDEX, index)
            }
            return PendingIntent.getBroadcast(
                context,
                100 + index,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        fun renderWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.punchout_widget)
            val launchPi = launchPendingIntent(context)
            views.setOnClickPendingIntent(R.id.widget_header, launchPi)
            views.setOnClickPendingIntent(R.id.widget_empty, launchPi)

            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val raw = prefs.getString(KEY_SNAPSHOT, null)

            if (raw == null) {
                views.setTextViewText(R.id.widget_progress, "0/0")
                views.setTextViewText(R.id.widget_streak, "0D")
                views.setViewVisibility(R.id.widget_empty, View.VISIBLE)
                for (i in ROW_IDS.indices) {
                    views.setViewVisibility(ROW_IDS[i], View.GONE)
                }
                appWidgetManager.updateAppWidget(appWidgetId, views)
                return
            }

            try {
                val snapshot = JSONObject(raw)
                val dateKey = snapshot.optString("dateKey", "")
                val streak = snapshot.optInt("streak", 0)
                if (dateKey.isNotEmpty() && dateKey != todayKey()) {
                    views.setTextViewText(R.id.widget_progress, "0/0")
                    views.setTextViewText(R.id.widget_streak, "\${streak}D")
                    views.setViewVisibility(R.id.widget_empty, View.VISIBLE)
                    views.setTextViewText(R.id.widget_empty, "New day! Tap to sync Punchout.")
                    for (i in ROW_IDS.indices) {
                        views.setViewVisibility(ROW_IDS[i], View.GONE)
                    }
                    appWidgetManager.updateAppWidget(appWidgetId, views)
                    return
                }
                val total = snapshot.optInt("total", 0)
                val done = snapshot.optInt("done", 0)
                val items = snapshot.optJSONArray("items") ?: JSONArray()

                views.setTextViewText(R.id.widget_progress, "$done/$total")
                views.setTextViewText(R.id.widget_streak, "\${streak}D")

                if (items.length() == 0) {
                    views.setViewVisibility(R.id.widget_empty, View.VISIBLE)
                    views.setTextViewText(R.id.widget_empty, "No habits due today.")
                } else {
                    views.setViewVisibility(R.id.widget_empty, View.GONE)
                }

                for (i in ROW_IDS.indices) {
                    if (i < items.length()) {
                        val item = items.getJSONObject(i)
                        val isDone = item.optBoolean("done", false)
                        val isSkipped = item.optBoolean("skipped", false)
                        val isItemsHabit = item.optBoolean("isItemsHabit", false)
                        val name = item.optString("name", "")

                        val checkText = when {
                            isDone -> "[✓]"
                            isSkipped -> "[—]"
                            else -> "[ ]"
                        }
                        views.setViewVisibility(ROW_IDS[i], View.VISIBLE)
                        views.setTextViewText(CHECK_IDS[i], checkText)
                        views.setTextViewText(NAME_IDS[i], name)

                        if (isItemsHabit || isSkipped) {
                            views.setOnClickPendingIntent(ROW_IDS[i], launchPi)
                        } else {
                            views.setOnClickPendingIntent(ROW_IDS[i], togglePendingIntent(context, i))
                        }
                    } else {
                        views.setViewVisibility(ROW_IDS[i], View.GONE)
                    }
                }
            } catch (_: Exception) {
                views.setViewVisibility(R.id.widget_empty, View.VISIBLE)
                for (i in ROW_IDS.indices) {
                    views.setViewVisibility(ROW_IDS[i], View.GONE)
                }
            }

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
`;
}

function buildModuleKt(pkg) {
  return `package ${pkg}.widget

import android.content.Context
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class PunchoutWidgetModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "PunchoutWidget"

    @ReactMethod
    fun updateWidget(snapshotJson: String) {
        val prefs = reactApplicationContext.getSharedPreferences(
            PunchoutWidgetProvider.PREFS_NAME,
            Context.MODE_PRIVATE
        )
        prefs.edit().putString(PunchoutWidgetProvider.KEY_SNAPSHOT, snapshotJson).apply()
        PunchoutWidgetProvider.updateAllWidgets(reactApplicationContext)
    }

    @ReactMethod
    fun drainPendingToggles(promise: Promise) {
        try {
            val prefs = reactApplicationContext.getSharedPreferences(
                PunchoutWidgetProvider.PREFS_NAME,
                Context.MODE_PRIVATE
            )
            val raw = prefs.getString(PunchoutWidgetProvider.KEY_PENDING_TOGGLES, "[]") ?: "[]"
            if (raw != "[]") {
                prefs.edit().putString(PunchoutWidgetProvider.KEY_PENDING_TOGGLES, "[]").apply()
            }
            promise.resolve(raw)
        } catch (e: Exception) {
            promise.reject("WIDGET_DRAIN_ERROR", e.message, e)
        }
    }
}
`;
}

function buildPackageKt(pkg) {
  return `package ${pkg}.widget

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class PunchoutWidgetPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        return listOf(PunchoutWidgetModule(reactContext))
    }

    override fun createViewManagers(
        reactContext: ReactApplicationContext
    ): List<ViewManager<*, *>> {
        return emptyList()
    }
}
`;
}

function writeFileEnsureDir(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function withPunchoutWidget(config) {
  const pkg = config.android?.package || DEFAULT_PACKAGE;

  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults;
    const app = manifest.manifest.application?.[0];
    if (!app) return modConfig;

    if (!app.receiver) app.receiver = [];
    const existingIdx = app.receiver.findIndex(
      (r) => r.$?.['android:name'] === RECEIVER_NAME
    );
    const receiverEntry = {
      $: {
        'android:name': RECEIVER_NAME,
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: [
            { $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } },
            { $: { 'android:name': `${pkg}.WIDGET_TOGGLE` } },
          ],
        },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.appwidget.provider',
            'android:resource': '@xml/punchout_widget_info',
          },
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
    const importLine = `import ${pkg}.widget.PunchoutWidgetPackage`;
    if (!contents.includes(importLine)) {
      contents = contents.replace(
        /^package\s+[^\r\n]+/m,
        (match) => `${match}\n\n${importLine}`
      );
    }
    if (!contents.includes('PunchoutWidgetPackage()')) {
      contents = contents.replace(
        /PackageList\(this\)\.packages\.apply\s*\{/,
        (match) => `${match}\n              add(PunchoutWidgetPackage())`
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
        path.join(mainDir, 'res', 'xml', 'punchout_widget_info.xml'),
        WIDGET_INFO_XML
      );
      writeFileEnsureDir(
        path.join(mainDir, 'res', 'drawable', 'punchout_widget_bg.xml'),
        WIDGET_BG_XML
      );
      writeFileEnsureDir(
        path.join(mainDir, 'res', 'drawable', 'punchout_widget_badge.xml'),
        WIDGET_BADGE_XML
      );
      writeFileEnsureDir(
        path.join(mainDir, 'res', 'layout', 'punchout_widget.xml'),
        WIDGET_LAYOUT_XML
      );
      writeFileEnsureDir(
        path.join(mainDir, 'java', pkgPath, 'widget', 'PunchoutWidgetProvider.kt'),
        buildProviderKt(pkg)
      );
      writeFileEnsureDir(
        path.join(mainDir, 'java', pkgPath, 'widget', 'PunchoutWidgetModule.kt'),
        buildModuleKt(pkg)
      );
      writeFileEnsureDir(
        path.join(mainDir, 'java', pkgPath, 'widget', 'PunchoutWidgetPackage.kt'),
        buildPackageKt(pkg)
      );

      return modConfig;
    },
  ]);

  return config;
}

module.exports = withPunchoutWidget;
