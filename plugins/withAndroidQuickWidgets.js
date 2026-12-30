const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const WIDGET_DEEP_LINKS = {
  aiVoice: 'gemledger://quick-add?mode=ai&voice=1',
  manual: 'gemledger://quick-add?mode=manual',
};

const WIDGET_PREFS_NAME = 'gemledger_widget';
const WIDGET_PREFS_KEY = 'safe_to_spend_json';
const WIDGET_PROVIDER_CLASS = '.widgets.SafeToSpendWidgetProvider';
const QUICK_VOICE_TILE_CLASS = '.widgets.QuickVoiceTileService';

function buildWidgetLayoutXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="12dp"
    android:background="#0F172A">

    <TextView
        android:id="@+id/widget_title"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="GemLedger 今日可花"
        android:textColor="#94A3B8"
        android:textSize="11sp"
        android:textStyle="bold" />

    <TextView
        android:id="@+id/widget_allowance"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="2dp"
        android:text="--"
        android:textColor="#F8FAFC"
        android:textSize="22sp"
        android:textStyle="bold" />

    <TextView
        android:id="@+id/widget_remaining"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="2dp"
        android:text="尚未同步預算"
        android:textColor="#38BDF8"
        android:textSize="11sp" />

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="8dp"
        android:orientation="horizontal">

        <Button
            android:id="@+id/widget_btn_voice"
            android:layout_width="0dp"
            android:layout_height="36dp"
            android:layout_weight="1"
            android:layout_marginEnd="6dp"
            android:backgroundTint="#0EA5E9"
            android:text="AI 語音"
            android:textColor="#FFFFFF"
            android:textSize="12sp"
            android:textStyle="bold" />

        <Button
            android:id="@+id/widget_btn_manual"
            android:layout_width="0dp"
            android:layout_height="36dp"
            android:layout_weight="1"
            android:backgroundTint="#334155"
            android:text="手動記帳"
            android:textColor="#F8FAFC"
            android:textSize="12sp"
            android:textStyle="bold" />
    </LinearLayout>
</LinearLayout>
`;
}

function buildWidgetInfoXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="180dp"
    android:minHeight="100dp"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/widget_safe_to_spend"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen" />
`;
}

function buildWidgetProviderKt(packageName) {
  return `package ${packageName}.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.RemoteViews
import ${packageName}.R
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale

class SafeToSpendWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        const val PREFS_NAME = "${WIDGET_PREFS_NAME}"
        const val PREFS_KEY_PAYLOAD = "${WIDGET_PREFS_KEY}"
        const val DEEP_LINK_AI_VOICE = "${WIDGET_DEEP_LINKS.aiVoice}"
        const val DEEP_LINK_MANUAL = "${WIDGET_DEEP_LINKS.manual}"

        private fun formatAmount(amount: Double, currency: String): String {
            val nf = NumberFormat.getNumberInstance(Locale.getDefault()).apply {
                maximumFractionDigits = 0
            }
            return "$currency \${nf.format(Math.round(amount))}"
        }

        private fun buildDeepLinkIntent(context: Context, uriString: String, requestCode: Int): PendingIntent {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uriString)).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            return PendingIntent.getActivity(context, requestCode, intent, flags)
        }

        fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_safe_to_spend)
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val rawJson = prefs.getString(PREFS_KEY_PAYLOAD, null)

            if (rawJson.isNullOrBlank()) {
                views.setTextViewText(R.id.widget_allowance, "--")
                views.setTextViewText(R.id.widget_remaining, "開啟 App 同步今日可花額度")
            } else {
                try {
                    val obj = JSONObject(rawJson)
                    val hasBudget = obj.optBoolean("hasBudget", false)
                    val currency = obj.optString("currency", "TWD")
                    val dailyAllowance = obj.optDouble("dailyAllowance", 0.0)
                    val remainingBudget = obj.optDouble("remainingBudget", 0.0)
                    val daysRemaining = obj.optInt("daysRemaining", 0)

                    if (!hasBudget) {
                        views.setTextViewText(R.id.widget_allowance, "未設預算")
                        views.setTextViewText(R.id.widget_remaining, "前往預算頁設定月上限")
                    } else {
                        views.setTextViewText(
                            R.id.widget_allowance,
                            formatAmount(dailyAllowance, currency)
                        )
                        views.setTextViewText(
                            R.id.widget_remaining,
                            "剩餘 \${formatAmount(remainingBudget, currency)} · 餘 \${daysRemaining} 天"
                        )
                    }
                } catch (_: Exception) {
                    views.setTextViewText(R.id.widget_allowance, "--")
                    views.setTextViewText(R.id.widget_remaining, "預算資料讀取失敗")
                }
            }

            views.setOnClickPendingIntent(
                R.id.widget_btn_voice,
                buildDeepLinkIntent(context, DEEP_LINK_AI_VOICE, 1001)
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_manual,
                buildDeepLinkIntent(context, DEEP_LINK_MANUAL, 1002)
            )
            views.setOnClickPendingIntent(
                R.id.widget_root,
                buildDeepLinkIntent(context, DEEP_LINK_MANUAL, 1003)
            )

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
`;
}

function buildQuickVoiceTileKt(packageName) {
  return `package ${packageName}.widgets

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

class QuickVoiceTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        qsTile?.apply {
            state = Tile.STATE_ACTIVE
            label = "AI 語音記帳"
            updateTile()
        }
    }

    override fun onClick() {
        super.onClick()
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse("${WIDGET_DEEP_LINKS.aiVoice}")).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val pendingIntent = PendingIntent.getActivity(
                this,
                2001,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            startActivityAndCollapse(pendingIntent)
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(intent)
        }
    }
}
`;
}

function buildWidgetBridgeModuleKt(packageName) {
  return `package ${packageName}.widgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class WidgetBridgeModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "GemLedgerWidgetBridge"

    @ReactMethod
    fun updateSafeToSpend(payloadJson: String) {
        val prefs = reactContext.getSharedPreferences(
            SafeToSpendWidgetProvider.PREFS_NAME,
            Context.MODE_PRIVATE
        )
        prefs.edit().putString(SafeToSpendWidgetProvider.PREFS_KEY_PAYLOAD, payloadJson).apply()

        val manager = AppWidgetManager.getInstance(reactContext)
        val component = ComponentName(reactContext, SafeToSpendWidgetProvider::class.java)
        val appWidgetIds = manager.getAppWidgetIds(component)

        val updateIntent = Intent(reactContext, SafeToSpendWidgetProvider::class.java).apply {
            action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
            putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, appWidgetIds)
        }
        reactContext.sendBroadcast(updateIntent)
    }
}
`;
}

function buildWidgetBridgePackageKt(packageName) {
  return `package ${packageName}.widgets

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class WidgetBridgePackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(WidgetBridgeModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
`;
}

function registerWidgetBridgeInMainApplication(contents, packageName) {
  if (contents.includes('WidgetBridgePackage()')) {
    return contents;
  }

  let updated = contents;
  const importLine = `import ${packageName}.widgets.WidgetBridgePackage`;
  if (!updated.includes(importLine)) {
    updated = updated.replace(
      /(^package\s+[^\r\n]+\r?\n)/,
      `$1\n${importLine}\n`
    );
  }

  if (/PackageList\(this\)\.packages\.apply\s*\{/.test(updated)) {
    updated = updated.replace(
      /(PackageList\(this\)\.packages\.apply\s*\{)/,
      `$1\n              add(WidgetBridgePackage())`
    );
  } else if (/return\s+PackageList\(this\)\.packages/.test(updated)) {
    updated = updated.replace(
      /return\s+PackageList\(this\)\.packages/,
      `return PackageList(this).packages.apply {\n              add(WidgetBridgePackage())\n            }`
    );
  }

  return updated;
}

function ensureFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function applyManifestEntries(androidManifest) {
  const application = androidManifest?.manifest?.application?.[0];
  if (!application) {
    return androidManifest;
  }

  application.receiver = application.receiver || [];
  const hasReceiver = application.receiver.some(
    (entry) => entry.$?.['android:name'] === WIDGET_PROVIDER_CLASS
  );
  if (!hasReceiver) {
    application.receiver.push({
      $: {
        'android:name': WIDGET_PROVIDER_CLASS,
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: [
            {
              $: {
                'android:name': 'android.appwidget.action.APPWIDGET_UPDATE',
              },
            },
          ],
        },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.appwidget.provider',
            'android:resource': '@xml/safe_to_spend_widget_info',
          },
        },
      ],
    });
  }

  application.service = application.service || [];
  const hasService = application.service.some(
    (entry) => entry.$?.['android:name'] === QUICK_VOICE_TILE_CLASS
  );
  if (!hasService) {
    application.service.push({
      $: {
        'android:name': QUICK_VOICE_TILE_CLASS,
        'android:label': 'AI 語音記帳',
        'android:exported': 'true',
        'android:permission': 'android.permission.BIND_QUICK_SETTINGS_TILE',
      },
      'intent-filter': [
        {
          action: [
            {
              $: {
                'android:name': 'android.service.quicksettings.action.QS_TILE',
              },
            },
          ],
        },
      ],
    });
  }

  return androidManifest;
}

function withAndroidQuickWidgets(config) {
  config = withAndroidManifest(config, (mod) => {
    mod.modResults = applyManifestEntries(mod.modResults);
    return mod;
  });

  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const projectRoot = mod.modRequest.platformProjectRoot;
      const packageName = mod.android?.package || config.android?.package || 'com.gemledger.app';
      const packagePath = packageName.replace(/\./g, path.sep);

      const resDir = path.join(projectRoot, 'app', 'src', 'main', 'res');
      ensureFile(
        path.join(resDir, 'layout', 'widget_safe_to_spend.xml'),
        buildWidgetLayoutXml()
      );
      ensureFile(
        path.join(resDir, 'xml', 'safe_to_spend_widget_info.xml'),
        buildWidgetInfoXml()
      );

      const javaRoot = path.join(projectRoot, 'app', 'src', 'main', 'java', packagePath);
      const widgetsDir = path.join(javaRoot, 'widgets');
      ensureFile(
        path.join(widgetsDir, 'SafeToSpendWidgetProvider.kt'),
        buildWidgetProviderKt(packageName)
      );
      ensureFile(
        path.join(widgetsDir, 'QuickVoiceTileService.kt'),
        buildQuickVoiceTileKt(packageName)
      );
      ensureFile(
        path.join(widgetsDir, 'WidgetBridgeModule.kt'),
        buildWidgetBridgeModuleKt(packageName)
      );
      ensureFile(
        path.join(widgetsDir, 'WidgetBridgePackage.kt'),
        buildWidgetBridgePackageKt(packageName)
      );

      const mainAppPath = path.join(javaRoot, 'MainApplication.kt');
      if (fs.existsSync(mainAppPath)) {
        const current = fs.readFileSync(mainAppPath, 'utf8');
        const updated = registerWidgetBridgeInMainApplication(current, packageName);
        if (updated !== current) {
          fs.writeFileSync(mainAppPath, updated, 'utf8');
          console.log(
            `[withAndroidQuickWidgets] Updated - Registered WidgetBridgePackage in ${mainAppPath}`
          );
        }
      }

      console.log(
        `[withAndroidQuickWidgets] Generated - Widget XML and Kotlin files for ${packageName}`
      );
      return mod;
    },
  ]);

  return config;
}

withAndroidQuickWidgets.WIDGET_DEEP_LINKS = WIDGET_DEEP_LINKS;
withAndroidQuickWidgets.buildWidgetLayoutXml = buildWidgetLayoutXml;
withAndroidQuickWidgets.buildWidgetInfoXml = buildWidgetInfoXml;
withAndroidQuickWidgets.buildWidgetProviderKt = buildWidgetProviderKt;
withAndroidQuickWidgets.buildQuickVoiceTileKt = buildQuickVoiceTileKt;
withAndroidQuickWidgets.buildWidgetBridgeModuleKt = buildWidgetBridgeModuleKt;
withAndroidQuickWidgets.buildWidgetBridgePackageKt = buildWidgetBridgePackageKt;
withAndroidQuickWidgets.registerWidgetBridgeInMainApplication = registerWidgetBridgeInMainApplication;

module.exports = withAndroidQuickWidgets;
