const { withAndroidManifest, withDangerousMod, withMainApplication } = require('expo/config-plugins')
const fs = require('node:fs')
const path = require('node:path')

const KOTLIN_PACKAGE = 'com.div1912.pulse'

const MODULE_KT = `package ${KOTLIN_PACKAGE}

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class PulseTradeWatchModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  companion object {
    private const val CHANNEL_ID = "trade_watch"
    private const val TAG = "pulse_trade_watch"
  }

  override fun getName(): String = "PulseTradeWatch"

  private fun manager(): NotificationManager =
    ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  private fun ensureChannel(mgr: NotificationManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val ch = NotificationChannel(CHANNEL_ID, "Pulse Trade Watch", NotificationManager.IMPORTANCE_HIGH).apply {
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      description = "Active lock-screen trade and Track setup updates"
      setShowBadge(false)
    }
    mgr.createNotificationChannel(ch)
  }

  private fun canPostPromoted(mgr: NotificationManager): Boolean {
    if (Build.VERSION.SDK_INT < 36) return false
    return try {
      val method = NotificationManager::class.java.getMethod("canPostPromotedNotifications")
      (method.invoke(mgr) as? Boolean) ?: false
    } catch (_: Throwable) {
      false
    }
  }

  @ReactMethod
  fun getCapabilities(promise: Promise) {
    val mgr = manager()
    val sdk = Build.VERSION.SDK_INT
    val isAndroid16Plus = sdk >= 36
    val promotedAllowed = canPostPromoted(mgr)
    val map = Arguments.createMap().apply {
      putInt("sdkInt", sdk)
      putBoolean("supportsAndroid16LiveUpdates", isAndroid16Plus)
      putBoolean("canPostPromotedNotifications", promotedAllowed)
    }
    promise.resolve(map)
  }

  @ReactMethod
  fun openPromotionSettings() {
    if (Build.VERSION.SDK_INT < 36) return
    try {
      val intent = Intent("android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS").apply {
        putExtra("android.provider.extra.APP_PACKAGE", ctx.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(intent)
    } catch (_: Throwable) {
      // Fallback safely if OEM hides promotion settings
    }
  }

  @ReactMethod
  fun showOrUpdate(
    id: String,
    title: String,
    body: String,
    shortBadge: String,
    route: String,
    progressPct: Int,
    expiresAtMs: Double,
    ongoing: Boolean,
  ) {
    val mgr = manager()
    ensureChannel(mgr)

    val deepUri = Uri.parse("pulse://" + route.removePrefix("/"))
    val tapIntent = Intent(Intent.ACTION_VIEW, deepUri).apply {
      setPackage(ctx.packageName)
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pending = PendingIntent.getActivity(
      ctx,
      id.hashCode(),
      tapIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val iconId = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName)
      .takeIf { it != 0 } ?: ctx.applicationInfo.icon

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(ctx, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(ctx)
    }

    builder
      .setSmallIcon(iconId)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setOngoing(ongoing)
      .setOnlyAlertOnce(true)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setContentIntent(pending)
      .setProgress(100, progressPct.coerceIn(0, 100), false)

    val expLong = expiresAtMs.toLong()
    if (ongoing && expLong > System.currentTimeMillis()) {
      builder.setWhen(expLong)
      builder.setShowWhen(true)
      builder.setUsesChronometer(true)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        builder.setChronometerCountDown(true)
      }
    }

    if (Build.VERSION.SDK_INT >= 36 && ongoing) {
      try {
        Notification.Builder::class.java
          .getMethod("setRequestPromotedOngoing", Boolean::class.javaPrimitiveType)
          .invoke(builder, true)
        Notification.Builder::class.java
          .getMethod("setShortCriticalText", String::class.java)
          .invoke(builder, shortBadge.take(12))
      } catch (_: Throwable) {
        // Fallback to standard high-visibility ongoing notification
      }
    }

    mgr.notify(TAG, id.hashCode(), builder.build())
  }

  @ReactMethod
  fun cancel(id: String) {
    manager().cancel(TAG, id.hashCode())
  }
}
`

const PACKAGE_KT = `package ${KOTLIN_PACKAGE}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class PulseTradeWatchPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(PulseTradeWatchModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
`

function addPromotedPermission(manifest) {
  const root = manifest.manifest
  root['uses-permission'] = root['uses-permission'] || []
  const perm = 'android.permission.POST_PROMOTED_NOTIFICATIONS'
  const exists = root['uses-permission'].some((p) => p.$?.['android:name'] === perm)
  if (!exists) root['uses-permission'].push({ $: { 'android:name': perm } })
  return manifest
}

module.exports = function withTradeWatch(config) {
  config = withAndroidManifest(config, (c) => {
    c.modResults = addPromotedPermission(c.modResults)
    return c
  })

  config = withMainApplication(config, (c) => {
    let src = c.modResults.contents
    if (!src.includes('PulseTradeWatchPackage()')) {
      src = src.replace(
        '// add(MyReactNativePackage())',
        '// add(MyReactNativePackage())\n          add(PulseTradeWatchPackage())',
      )
    }
    c.modResults.contents = src
    return c
  })

  config = withDangerousMod(config, [
    'android',
    (c) => {
      const dir = path.join(
        c.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        ...KOTLIN_PACKAGE.split('.'),
      )
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'PulseTradeWatchModule.kt'), MODULE_KT)
      fs.writeFileSync(path.join(dir, 'PulseTradeWatchPackage.kt'), PACKAGE_KT)
      return c
    },
  ])

  return config
}
