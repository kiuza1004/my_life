package com.scheduleapp.mobile.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap

class NativeAlarmModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = NAME

    private fun ctx(): Context = reactApplicationContext

    private fun pendingIntentFor(id: String, flags: Int): PendingIntent {
        val intent = Intent(ctx(), NativeAlarmReceiver::class.java).apply {
            action = NativeAlarmReceiver.ACTION_FIRE
            data = Uri.parse("scheduleapp://alarm/$id")
            putExtra(NativeAlarmReceiver.EXTRA_ID, id)
        }
        return PendingIntent.getBroadcast(ctx(), id.hashCode(), intent, flags)
    }

    @ReactMethod
    fun scheduleAlarm(options: ReadableMap, promise: Promise) {
        try {
            val id = options.getString("id") ?: run {
                promise.reject("E_NO_ID", "id required"); return
            }
            val triggerAtMs = options.getDouble("triggerAtMs").toLong()
            val title = if (options.hasKey("title")) options.getString("title") ?: "" else ""
            val body = if (options.hasKey("body")) options.getString("body") ?: "" else ""
            val soundName = if (options.hasKey("soundName") && !options.isNull("soundName"))
                options.getString("soundName") else null
            val soundUri = if (options.hasKey("soundUri") && !options.isNull("soundUri"))
                options.getString("soundUri") else null
            val vibrate = if (options.hasKey("vibrate")) options.getBoolean("vibrate") else true
            val playSound = if (options.hasKey("playSound")) options.getBoolean("playSound") else true

            if (triggerAtMs <= System.currentTimeMillis() + 500L) {
                promise.reject("E_PAST", "trigger time is in the past")
                return
            }

            NativeAlarmStorage.put(
                ctx(),
                NativeAlarmStorage.Item(id, triggerAtMs, title, body, soundName, soundUri, vibrate, playSound)
            )

            val am = ctx().getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val pi = pendingIntentFor(
                id,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
                } else {
                    am.setAlarmClock(AlarmManager.AlarmClockInfo(triggerAtMs, null), pi)
                }
            } catch (_: SecurityException) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
            }

            promise.resolve(id)
        } catch (e: Exception) {
            promise.reject("E_SCHEDULE", e.message, e)
        }
    }

    @ReactMethod
    fun cancelAlarm(id: String, promise: Promise) {
        try {
            NativeAlarmStorage.remove(ctx(), id)
            val am = ctx().getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val pi = pendingIntentFor(
                id,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_NO_CREATE
            )
            pi?.let {
                am.cancel(it)
                it.cancel()
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_CANCEL", e.message, e)
        }
    }

    @ReactMethod
    fun cancelAll(promise: Promise) {
        try {
            val items = NativeAlarmStorage.all(ctx())
            val am = ctx().getSystemService(Context.ALARM_SERVICE) as AlarmManager
            for (it in items) {
                val pi = pendingIntentFor(
                    it.id,
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_NO_CREATE
                )
                pi?.let { p -> am.cancel(p); p.cancel() }
            }
            NativeAlarmStorage.clear(ctx())
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_CANCEL_ALL", e.message, e)
        }
    }

    @ReactMethod
    fun canScheduleExactAlarms(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val am = ctx().getSystemService(Context.ALARM_SERVICE) as AlarmManager
                promise.resolve(am.canScheduleExactAlarms())
            } else {
                promise.resolve(true)
            }
        } catch (e: Exception) {
            promise.reject("E_CHECK", e.message, e)
        }
    }

    @ReactMethod
    fun openExactAlarmSettings(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                    data = Uri.parse("package:${ctx().packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                ctx().startActivity(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_OPEN_SETTINGS", e.message, e)
        }
    }

    @ReactMethod
    fun openBatteryOptimizationSettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${ctx().packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx().startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_BATTERY", e.message, e)
        }
    }

    companion object {
        const val NAME = "NativeAlarmModule"
    }
}
