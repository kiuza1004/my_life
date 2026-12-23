package com.scheduleapp.mobile.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class NativeAlarmReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            ACTION_STOP -> {
                val stopIntent = Intent(context, NativeAlarmService::class.java).apply {
                    action = NativeAlarmService.ACTION_STOP
                }
                try { context.startService(stopIntent) } catch (_: Exception) {}
                return
            }
            else -> {
                val id = intent.getStringExtra(EXTRA_ID) ?: return
                val serviceIntent = Intent(context, NativeAlarmService::class.java).apply {
                    action = NativeAlarmService.ACTION_START
                    putExtra(EXTRA_ID, id)
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(serviceIntent)
                } else {
                    context.startService(serviceIntent)
                }
            }
        }
    }

    companion object {
        const val ACTION_FIRE = "com.scheduleapp.mobile.ACTION_FIRE"
        const val ACTION_STOP = "com.scheduleapp.mobile.ACTION_STOP_ALARM"
        const val EXTRA_ID = "alarm_id"
    }
}
