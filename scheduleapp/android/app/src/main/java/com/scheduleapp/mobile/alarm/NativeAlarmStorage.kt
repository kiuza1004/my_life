package com.scheduleapp.mobile.alarm

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

object NativeAlarmStorage {
    private const val PREFS = "scheduleapp_native_alarms"
    private const val KEY = "alarms"

    private fun prefs(ctx: Context): SharedPreferences =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    data class Item(
        val id: String,
        val triggerAtMs: Long,
        val title: String,
        val body: String,
        val soundName: String?,
        val soundUri: String?,
        val vibrate: Boolean,
        val playSound: Boolean,
    )

    fun put(ctx: Context, item: Item) {
        val list = all(ctx).filter { it.id != item.id }.toMutableList()
        list.add(item)
        save(ctx, list)
    }

    fun remove(ctx: Context, id: String) {
        val list = all(ctx).filter { it.id != id }
        save(ctx, list)
    }

    fun clear(ctx: Context) {
        prefs(ctx).edit().remove(KEY).apply()
    }

    fun get(ctx: Context, id: String): Item? = all(ctx).firstOrNull { it.id == id }

    fun all(ctx: Context): List<Item> {
        val raw = prefs(ctx).getString(KEY, null) ?: return emptyList()
        val arr = runCatching { JSONArray(raw) }.getOrNull() ?: return emptyList()
        val out = mutableListOf<Item>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            out.add(
                Item(
                    id = o.optString("id"),
                    triggerAtMs = o.optLong("triggerAtMs"),
                    title = o.optString("title", ""),
                    body = o.optString("body", ""),
                    soundName = o.optString("soundName").takeIf { it.isNotBlank() },
                    soundUri = o.optString("soundUri").takeIf { it.isNotBlank() },
                    vibrate = o.optBoolean("vibrate", true),
                    playSound = o.optBoolean("playSound", true),
                )
            )
        }
        return out
    }

    private fun save(ctx: Context, list: List<Item>) {
        val arr = JSONArray()
        list.forEach { item ->
            val o = JSONObject()
            o.put("id", item.id)
            o.put("triggerAtMs", item.triggerAtMs)
            o.put("title", item.title)
            o.put("body", item.body)
            if (item.soundName != null) o.put("soundName", item.soundName)
            if (item.soundUri != null) o.put("soundUri", item.soundUri)
            o.put("vibrate", item.vibrate)
            o.put("playSound", item.playSound)
            arr.put(o)
        }
        prefs(ctx).edit().putString(KEY, arr.toString()).apply()
    }
}
