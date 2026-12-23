package com.scheduleapp.mobile.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_LOCKED_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED &&
            action != "android.intent.action.QUICKBOOT_POWERON") return

        val now = System.currentTimeMillis()
        val items = NativeAlarmStorage.all(context).filter { it.triggerAtMs > now }
        if (items.isEmpty()) return

        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

        for (item in items) {
            val req = item.id.hashCode()
            val fireIntent = Intent(context, NativeAlarmReceiver::class.java).apply {
                this.action = NativeAlarmReceiver.ACTION_FIRE
                data = android.net.Uri.parse("scheduleapp://alarm/${item.id}")
                putExtra(NativeAlarmReceiver.EXTRA_ID, item.id)
            }
            val pi = PendingIntent.getBroadcast(
                context, req, fireIntent,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, item.triggerAtMs, pi)
                } else {
                    am.setAlarmClock(AlarmManager.AlarmClockInfo(item.triggerAtMs, null), pi)
                }
            } catch (_: SecurityException) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, item.triggerAtMs, pi)
            }
        }
    }
}
