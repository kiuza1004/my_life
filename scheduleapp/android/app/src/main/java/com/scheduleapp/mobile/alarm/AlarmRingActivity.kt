package com.scheduleapp.mobile.alarm

import android.app.Activity
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.text.format.DateFormat
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.util.Date

class AlarmRingActivity : Activity() {

    private val finishReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            finishAndRemoveTask()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
            km?.requestDismissKeyguard(this, null)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val title = intent.getStringExtra(EXTRA_TITLE) ?: "📅 일정 알림"
        val body = intent.getStringExtra(EXTRA_BODY) ?: ""
        val timeText = DateFormat.format("HH:mm", Date()).toString()

        val dp = resources.displayMetrics.density
        fun dp(v: Int) = (v * dp).toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#4A90D9"))
            setPadding(dp(24), dp(24), dp(24), dp(24))
        }

        val timeView = TextView(this).apply {
            text = timeText
            textSize = 56f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        }

        val titleView = TextView(this).apply {
            text = title
            textSize = 24f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            setPadding(0, dp(16), 0, 0)
        }

        val bodyView = TextView(this).apply {
            text = body
            textSize = 18f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            setPadding(dp(16), dp(8), dp(16), dp(48))
        }

        val dismissBtn = Button(this).apply {
            text = "🔕  알람 끄기"
            textSize = 22f
            setTextColor(Color.parseColor("#1F4E8C"))
            setBackgroundColor(Color.WHITE)
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(72)
            )
            lp.setMargins(dp(8), dp(8), dp(8), dp(8))
            layoutParams = lp
            setOnClickListener { stopServiceAndFinish() }
        }

        root.addView(timeView)
        root.addView(titleView)
        root.addView(bodyView)
        root.addView(dismissBtn)
        setContentView(root)

        val filter = IntentFilter(NativeAlarmService.ACTION_FINISH_RING)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(finishReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(finishReceiver, filter)
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        try { unregisterReceiver(finishReceiver) } catch (_: Exception) {}
    }

    private fun stopServiceAndFinish() {
        val stop = Intent(this, NativeAlarmService::class.java).apply {
            action = NativeAlarmService.ACTION_STOP
        }
        try { startService(stop) } catch (_: Exception) {}
        finishAndRemoveTask()
    }

    override fun onBackPressed() {
        stopServiceAndFinish()
    }

    companion object {
        const val EXTRA_TITLE = "alarm_title"
        const val EXTRA_BODY = "alarm_body"
    }
}
