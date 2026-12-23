package com.scheduleapp.mobile.alarm

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import com.scheduleapp.mobile.R

class NativeAlarmService : Service() {

    private var player: MediaPlayer? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private val handler = Handler(Looper.getMainLooper())
    private var stopRunnable: Runnable? = null
    private var currentId: String? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                val id = intent.getStringExtra(NativeAlarmReceiver.EXTRA_ID) ?: run {
                    stopSelf(); return START_NOT_STICKY
                }
                val item = NativeAlarmStorage.get(this, id)
                val title = item?.title?.takeIf { it.isNotBlank() } ?: "📅 일정 알림"
                val body = item?.body ?: ""
                startForeground(NOTIF_ID, buildNotification(title, body))
                acquireWake()
                if (item?.playSound != false) {
                    startPlayback(item?.soundUri, item?.soundName)
                }
                if (item?.vibrate != false) startVibration()
                currentId = id
                NativeAlarmStorage.remove(this, id)

                stopRunnable?.let { handler.removeCallbacks(it) }
                val r = Runnable { stopAll() }
                stopRunnable = r
                handler.postDelayed(r, AUTO_STOP_MS)
            }
            ACTION_STOP -> stopAll()
        }
        return START_NOT_STICKY
    }

    private fun startPlayback(soundUri: String?, soundName: String?) {
        val ctx = applicationContext
        val mp = MediaPlayer()
        try {
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )

            val uri: Uri? = when {
                !soundUri.isNullOrBlank() -> runCatching { Uri.parse(soundUri) }.getOrNull()
                !soundName.isNullOrBlank() -> {
                    val resId = resources.getIdentifier(soundName, "raw", packageName)
                    if (resId != 0) Uri.parse("android.resource://$packageName/$resId") else null
                }
                else -> null
            }

            var ok = false
            if (uri != null) {
                try {
                    mp.setDataSource(ctx, uri)
                    ok = true
                } catch (e: Exception) {
                    try { mp.reset() } catch (_: Exception) {}
                }
            }
            if (!ok) {
                mp.setDataSource(ctx, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
            }

            mp.isLooping = true
            mp.prepare()
            mp.start()
            player = mp
        } catch (e: Exception) {
            try { mp.release() } catch (_: Exception) {}
            runCatching {
                val fallback = MediaPlayer().apply {
                    setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    setDataSource(ctx, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
                    isLooping = true
                    prepare()
                    start()
                }
                player = fallback
            }
        }
    }

    private fun stopPlayback() {
        player?.let {
            try { if (it.isPlaying) it.stop() } catch (_: Exception) {}
            try { it.release() } catch (_: Exception) {}
        }
        player = null
    }

    private fun startVibration() {
        val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        val pattern = longArrayOf(0, 800, 500)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0))
        } else {
            @Suppress("DEPRECATION")
            vibrator?.vibrate(pattern, 0)
        }
    }

    private fun stopVibration() {
        val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        vibrator?.cancel()
    }

    private fun acquireWake() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "ScheduleApp:NativeAlarm"
        ).apply { acquire(2 * 60 * 1000L) }
    }

    private fun releaseWake() {
        wakeLock?.let { if (it.isHeld) try { it.release() } catch (_: Exception) {} }
        wakeLock = null
    }

    private fun stopAll() {
        stopRunnable?.let { handler.removeCallbacks(it) }
        stopRunnable = null
        stopPlayback()
        stopVibration()
        releaseWake()
        try {
            sendBroadcast(Intent(ACTION_FINISH_RING).setPackage(packageName))
        } catch (_: Exception) {}
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                val ch = NotificationChannel(
                    CHANNEL_ID,
                    "일정 알람",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "예정된 일정 알람을 표시합니다"
                    setSound(null, null)
                    enableVibration(false)
                    setBypassDnd(true)
                    lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
                }
                nm.createNotificationChannel(ch)
            }
        }
    }

    private fun buildNotification(title: String, body: String): android.app.Notification {
        val flag = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT

        val ringIntent = Intent(this, AlarmRingActivity::class.java).apply {
            putExtra(AlarmRingActivity.EXTRA_TITLE, title)
            putExtra(AlarmRingActivity.EXTRA_BODY, body)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        }
        val ringPi = PendingIntent.getActivity(this, 1, ringIntent, flag)

        val stopIntent = Intent(this, NativeAlarmReceiver::class.java).apply {
            action = NativeAlarmReceiver.ACTION_STOP
        }
        val stopPi = PendingIntent.getBroadcast(this, 2, stopIntent, flag)

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(true)
            .setFullScreenIntent(ringPi, true)
            .setContentIntent(stopPi)
            .setDeleteIntent(stopPi)
            .addAction(
                android.R.drawable.ic_lock_power_off,
                "🔕 알람 끄기",
                stopPi
            )
            .build()
    }

    override fun onDestroy() {
        super.onDestroy()
        stopAll()
    }

    companion object {
        const val ACTION_START = "com.scheduleapp.mobile.SERVICE_START"
        const val ACTION_STOP = "com.scheduleapp.mobile.SERVICE_STOP"
        const val ACTION_FINISH_RING = "com.scheduleapp.mobile.FINISH_RING"
        private const val CHANNEL_ID = "schedule_alarm_v1"
        private const val NOTIF_ID = 7001
        private const val AUTO_STOP_MS = 30_000L
    }
}
