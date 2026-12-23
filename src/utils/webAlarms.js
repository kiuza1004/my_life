// Web Audio + Original scheduleapp WAV alarm sounds + Vibration + MediaRecorder
const BASE_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
    ? import.meta.env.BASE_URL
    : '/';

export const SOUND_PROFILES = [
  { id: 'default', label: '기본음', pattern: [800, 300, 800, 300, 800], file: `${BASE_URL}sounds/alarm_default.wav` },
  { id: 'bell', label: '벨소리', pattern: [1200, 200, 800, 200, 600], file: `${BASE_URL}sounds/alarm_bell.wav` },
  { id: 'chime', label: '차임음', pattern: [600, 300, 600, 300, 1000], file: `${BASE_URL}sounds/alarm_chime.wav` },
  { id: 'alert', label: '경보음', pattern: [200, 100, 200, 100, 800], file: `${BASE_URL}sounds/alarm_alert.wav` },
  { id: 'melody', label: '멜로디', pattern: [400, 150, 400, 150, 1200], file: `${BASE_URL}sounds/alarm_melody.wav` },
];

export const ALARM_TYPES = [
  { label: '벨소리만', value: 'sound' },
  { label: '진동만', value: 'vibration' },
  { label: '벨+진동', value: 'both' },
];

export const SOUND_OPTIONS = [
  ...SOUND_PROFILES.map((p) => ({ label: p.label, value: p.id })),
  { label: '🎙 내 녹음', value: 'recorded' },
];

export const ALARM_BEFORE_OPTIONS = [
  { label: '없음', value: 'none' },
  { label: '10분 전', value: '10min' },
  { label: '30분 전', value: '30min' },
  { label: '1시간 전', value: '1hour' },
  { label: '2시간 전', value: '2hour' },
  { label: '하루 전', value: '1day' },
];

export const getBeforeMinutes = (alarmBefore) => {
  switch (alarmBefore) {
    case '10min': return 10;
    case '30min': return 30;
    case '1hour': return 60;
    case '2hour': return 120;
    case '1day': return 1440;
    default: return 0;
  }
};

export const computeAlarmTriggerMs = (schedule) => {
  if (!schedule?.alarmEnabled || !schedule?.date || !schedule?.alarmTime) return null;
  const [y, mo, da] = String(schedule.date).split('-').map(Number);
  const [h, m] = String(schedule.alarmTime).split(':').map(Number);
  if (!y || !mo || !da || !Number.isFinite(h) || !Number.isFinite(m)) return null;
  const dt = new Date(y, mo - 1, da, h, m, 0, 0);
  const beforeMin = getBeforeMinutes(schedule.alarmBefore);
  if (beforeMin) dt.setMinutes(dt.getMinutes() - beforeMin);
  return dt.getTime();
};

let activeAudio = null;

export const stopAlarmSound = () => {
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {}
    activeAudio = null;
  }
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    try { navigator.vibrate(0); } catch {}
  }
};

export const playAlarmProfile = async ({ alarmSound = 'default', alarmType = 'both', customSoundUri = null, loop = false }) => {
  stopAlarmSound();
  const profile = SOUND_PROFILES.find((p) => p.id === alarmSound) || SOUND_PROFILES[0];

  if (alarmType !== 'sound' && typeof navigator !== 'undefined' && navigator.vibrate) {
    try { navigator.vibrate(profile.pattern); } catch {}
  }

  if (alarmType !== 'vibration') {
    const src = alarmSound === 'recorded' && customSoundUri ? customSoundUri : profile.file;
    try {
      const audio = new Audio(src);
      audio.loop = loop;
      activeAudio = audio;
      await audio.play();
      return audio;
    } catch (e) {
      console.warn('Audio playback blocked or failed:', e?.message);
    }
  }
  return null;
};

export const requestWebNotificationPermission = async () => {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
};

export const showWebNotification = (title, body) => {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      icon: `${BASE_URL}icons/icon-192.png`,
      badge: `${BASE_URL}icons/favicon.png`,
      tag: `my-life-alarm-${Date.now()}`,
    });
  } catch {}
};

// ── Browser Voice Recorder (MediaRecorder → base64 data URL) ──────────────
let mediaRecorder = null;
let recordedChunks = [];
let mediaStream = null;

export const startWebRecording = async () => {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('이 브라우저에서는 음성 녹음을 지원하지 않습니다 (HTTPS 또는 localhost 필요).');
  }
  mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  recordedChunks = [];
  mediaRecorder = new MediaRecorder(mediaStream);
  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) recordedChunks.push(e.data);
  };
  mediaRecorder.start();
};

export const stopWebRecording = () =>
  new Promise((resolve, reject) => {
    if (!mediaRecorder) {
      resolve(null);
      return;
    }
    mediaRecorder.onstop = () => {
      try {
        const mimeType = mediaRecorder.mimeType || 'audio/webm';
        const blob = new Blob(recordedChunks, { type: mimeType });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (mediaStream) {
            mediaStream.getTracks().forEach((t) => t.stop());
            mediaStream = null;
          }
          mediaRecorder = null;
          resolve(reader.result);
        };
        reader.onerror = () => reject(new Error('녹음 변환 실패'));
        reader.readAsDataURL(blob);
      } catch (e) {
        reject(e);
      }
    };
    mediaRecorder.stop();
  });
