import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { NativeModules, Platform, PermissionsAndroid } from 'react-native';

const NativeAlarm = NativeModules.NativeAlarmModule || null;
const HAS_NATIVE_ALARM = Platform.OS === 'android' && !!NativeAlarm;

// ─── Notification handler (foreground display) ───────────────────────────────

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
} catch (e) {
  console.warn('setNotificationHandler failed', e?.message);
}

// ─── Vibration patterns ───────────────────────────────────────────────────────

const VIB_DEFAULT = [0, 800, 300, 800, 300, 800];
const VIB_BELL    = [0, 1200, 200, 800, 200, 600, 200, 400];
const VIB_CHIME   = [0, 600, 300, 600, 300, 1000, 300, 600];
const VIB_ALERT   = [0, 200, 100, 200, 100, 200, 100, 200, 100, 800, 100, 200, 100, 200];
const VIB_MELODY  = [0, 400, 150, 400, 150, 400, 150, 1200, 200, 600];

// ─── Sound / Alarm profiles ──────────────────────────────────────────────────

export const SOUND_PROFILES = [
  { id: 'default', label: '기본음', pattern: VIB_DEFAULT, file: 'alarm_default.wav' },
  { id: 'bell',    label: '벨소리', pattern: VIB_BELL,    file: 'alarm_bell.wav'    },
  { id: 'chime',   label: '차임음', pattern: VIB_CHIME,   file: 'alarm_chime.wav'   },
  { id: 'alert',   label: '경보음', pattern: VIB_ALERT,   file: 'alarm_alert.wav'   },
  { id: 'melody',  label: '멜로디', pattern: VIB_MELODY,  file: 'alarm_melody.wav'  },
];

export const ALARM_TYPES = [
  { label: '벨소리만', value: 'sound'     },
  { label: '진동만',   value: 'vibration' },
  { label: '벨+진동',  value: 'both'      },
];

export const SOUND_OPTIONS = [
  ...SOUND_PROFILES.map((p) => ({ label: p.label, value: p.id })),
  { label: '🎙 내 녹음', value: 'recorded' },
];

// ─── Channel setup (expo-notifications 백업용) ───────────────────────────────

const CHANNEL_VERSION = 'v6';
const getChannelId = (alarmType, soundId) => `alarm-${alarmType}-${soundId}-${CHANNEL_VERSION}`;
const androidSoundName = (file) => file.replace(/\.[^.]+$/, '');

let channelsReady = false;

const findProfile = (id) => SOUND_PROFILES.find((p) => p.id === id) || SOUND_PROFILES[0];

export const setupAllChannels = async () => {
  if (Platform.OS !== 'android') return;
  if (channelsReady) return;

  try {
    for (const profile of SOUND_PROFILES) {
      await Notifications.setNotificationChannelAsync(
        getChannelId('sound', profile.id), {
          name: `일정알림 ${profile.label} (벨소리)`,
          importance: Notifications.AndroidImportance.MAX,
          sound: androidSoundName(profile.file),
          enableVibrate: false,
          vibrationPattern: [0],
          lightColor: '#4A90D9',
          bypassDnd: false,
        }
      );
      await Notifications.setNotificationChannelAsync(
        getChannelId('vibration', profile.id), {
          name: `일정알림 ${profile.label} (진동)`,
          importance: Notifications.AndroidImportance.MAX,
          sound: null,
          enableVibrate: true,
          vibrationPattern: profile.pattern,
          lightColor: '#4A90D9',
        }
      );
      await Notifications.setNotificationChannelAsync(
        getChannelId('both', profile.id), {
          name: `일정알림 ${profile.label} (벨+진동)`,
          importance: Notifications.AndroidImportance.MAX,
          sound: androidSoundName(profile.file),
          enableVibrate: true,
          vibrationPattern: profile.pattern,
          lightColor: '#4A90D9',
        }
      );
    }
    channelsReady = true;
  } catch (e) {
    console.warn('setupAllChannels failed', e?.message);
  }
};

// ─── Permission ──────────────────────────────────────────────────────────────

export const requestPermissions = async () => {
  try {
    if (!Device.isDevice) return false;

    if (Platform.OS === 'android' && Platform.Version >= 33) {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      } catch (_) {}
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    let granted = existing === 'granted';
    if (!granted) {
      const { status } = await Notifications.requestPermissionsAsync();
      granted = status === 'granted';
    }

    if (HAS_NATIVE_ALARM) {
      try {
        const ok = await NativeAlarm.canScheduleExactAlarms();
        if (!ok) {
          await NativeAlarm.openExactAlarmSettings();
        }
      } catch (e) {
        console.warn('exact alarm permission check failed', e?.message);
      }
    }

    return granted;
  } catch (e) {
    console.warn('requestPermissions failed', e?.message);
    return false;
  }
};

export const setupNotificationChannel = setupAllChannels;

// ─── Helpers ─────────────────────────────────────────────────────────────────

const getBeforeMinutes = (alarmBefore) => {
  switch (alarmBefore) {
    case '10min': return 10;
    case '30min': return 30;
    case '1hour': return 60;
    case '2hour': return 120;
    case '1day':  return 1440;
    default:      return 0;
  }
};

export const ALARM_BEFORE_OPTIONS = [
  { label: '없음',     value: 'none'  },
  { label: '10분 전',  value: '10min' },
  { label: '30분 전',  value: '30min' },
  { label: '1시간 전', value: '1hour' },
  { label: '2시간 전', value: '2hour' },
  { label: '하루 전',  value: '1day'  },
];

const computeTriggerMs = (schedule) => {
  const dateStr = schedule.alarmDate || schedule.date;
  if (!dateStr || !schedule.alarmTime) return null;
  const [h, m] = String(schedule.alarmTime).split(':').map((v) => parseInt(v, 10));
  const hour = Number.isFinite(h) ? h : 9;
  const minute = Number.isFinite(m) ? m : 0;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  d.setHours(hour, minute, 0, 0);
  const beforeMin = getBeforeMinutes(schedule.alarmBefore);
  if (beforeMin) d.setMinutes(d.getMinutes() - beforeMin);
  const t = d.getTime();
  if (t - Date.now() < 1000) return null;
  return t;
};

// ─── Schedule / Cancel ───────────────────────────────────────────────────────

const TRIGGER_TYPE_TIMEINTERVAL =
  (Notifications.SchedulableTriggerInputTypes &&
    Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL) || 'timeInterval';

// Native AlarmManager 경로 (Android, killed/잠금/Doze에서도 울림)
const scheduleAlarmNative = async (schedule) => {
  const triggerAtMs = computeTriggerMs(schedule);
  if (triggerAtMs == null) return null;

  await requestPermissions();

  const alarmType  = schedule.alarmType  || 'both';
  const alarmSound = schedule.alarmSound || 'default';
  const profile    = findProfile(alarmSound);
  const isRecorded = alarmSound === 'recorded';
  const soundName  = isRecorded ? null : androidSoundName(profile.file);
  const soundUri   = isRecorded ? (schedule.customSoundUri || null) : null;
  const playSound  = alarmType !== 'vibration';
  const vibrate    = alarmType !== 'sound';

  const id = `${schedule.id || Date.now()}`;
  try {
    await NativeAlarm.scheduleAlarm({
      id,
      triggerAtMs,
      title: '📅 일정 알림',
      body: schedule.memo || '일정 알림',
      soundName: playSound ? soundName : null,
      soundUri: playSound ? soundUri : null,
      vibrate,
      playSound,
    });
    return [id];
  } catch (e) {
    console.warn('native scheduleAlarm failed', e?.message);
    return null;
  }
};

// Expo notifications 경로 (iOS 또는 native 모듈 미가용)
const scheduleAlarmExpo = async (schedule) => {
  try {
    if (!schedule || !schedule.alarmEnabled || !schedule.alarmTime) return null;
    const triggerAtMs = computeTriggerMs(schedule);
    if (triggerAtMs == null) return null;

    const granted = await requestPermissions();
    if (!granted) return null;
    await setupAllChannels();

    const alarmType  = schedule.alarmType  || 'both';
    const alarmSound = schedule.alarmSound || 'default';
    const channelId  = getChannelId(alarmType, alarmSound);
    const playSound  = alarmType !== 'vibration';
    const profile    = findProfile(alarmSound);
    const baseSeconds = Math.max(1, Math.round((triggerAtMs - Date.now()) / 1000));

    const REPEAT_COUNT = 15;
    const REPEAT_INTERVAL_SEC = 2;
    const ids = [];
    for (let i = 0; i < REPEAT_COUNT; i++) {
      const seconds = baseSeconds + i * REPEAT_INTERVAL_SEC;
      const trigger = Platform.OS === 'android'
        ? { type: TRIGGER_TYPE_TIMEINTERVAL, seconds, repeats: false, channelId }
        : { type: TRIGGER_TYPE_TIMEINTERVAL, seconds, repeats: false };

      try {
        const soundName = playSound
          ? (Platform.OS === 'android' ? androidSoundName(profile.file) : profile.file)
          : null;
        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: i === 0 ? '📅 일정 알림' : `📅 일정 알림 (${i + 1}/${REPEAT_COUNT})`,
            body: schedule.memo || '일정 알림',
            sound: soundName,
            data: { scheduleId: schedule.id, repeatIndex: i },
          },
          trigger,
        });
        ids.push(id);
      } catch (e) {
        console.warn(`scheduleAlarm repeat ${i} failed`, e?.message);
      }
    }
    return ids.length > 0 ? ids : null;
  } catch (e) {
    console.warn('scheduleAlarm failed', e?.message);
    return null;
  }
};

export const scheduleAlarm = async (schedule) => {
  if (!schedule || !schedule.alarmEnabled || !schedule.alarmTime) return null;
  if (HAS_NATIVE_ALARM) return scheduleAlarmNative(schedule);
  return scheduleAlarmExpo(schedule);
};

export const cancelAlarm = async (notificationIds) => {
  if (!notificationIds) return;
  const ids = Array.isArray(notificationIds) ? notificationIds : [notificationIds];

  if (HAS_NATIVE_ALARM) {
    for (const id of ids) {
      if (!id) continue;
      try {
        await NativeAlarm.cancelAlarm(String(id));
      } catch (e) {
        // native에 없으면 expo쪽에 있을 수 있으니 fallback
        try { await Notifications.cancelScheduledNotificationAsync(String(id)); } catch (_) {}
      }
    }
    return;
  }

  for (const id of ids) {
    if (!id) continue;
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch (e) {
      console.warn('cancelAlarm failed', e?.message);
    }
  }
};

export const NATIVE_ALARM_AVAILABLE = HAS_NATIVE_ALARM;

export const openExactAlarmSettings = async () => {
  if (!HAS_NATIVE_ALARM) return false;
  try { await NativeAlarm.openExactAlarmSettings(); return true; } catch (_) { return false; }
};

export const openBatteryOptimizationSettings = async () => {
  if (!HAS_NATIVE_ALARM) return false;
  try { await NativeAlarm.openBatteryOptimizationSettings(); return true; } catch (_) { return false; }
};
