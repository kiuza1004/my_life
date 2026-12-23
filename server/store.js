import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dayjs from 'dayjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_PATH = process.env.MY_LIFE_DATA_PATH
  ? path.resolve(process.env.MY_LIFE_DATA_PATH)
  : path.resolve(__dirname, '../data/my_life_data.json');

export const SYNC_CONFIG_PATH = path.resolve(path.dirname(DATA_PATH), 'sync_config.json');

export const generateId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export const createEmptyData = () => {
  const now = new Date().toISOString();
  return {
    version: 1,
    exportedAt: now,
    updatedAt: now,
    schedules: [],
    anniversaries: [],
    memos: [],
    weights: [],
    weightGoal: {
      targetWeight: null,
      heightCm: null,
      unit: 'kg',
    },
    deletedIds: {},
    aiLogs: [],
  };
};

export const normalizeSchedule = (s, fallbackNow = new Date().toISOString()) => ({
  id: s?.id || generateId(),
  date: String(s?.date || dayjs().format('YYYY-MM-DD')).slice(0, 10),
  memo: String(s?.memo || ''),
  alarmEnabled: Boolean(s?.alarmEnabled),
  alarmTime: s?.alarmEnabled && s?.alarmTime ? String(s.alarmTime) : (s?.alarmTime || null),
  alarmBefore: s?.alarmBefore || 'none',
  alarmType: s?.alarmType || 'both',
  alarmSound: s?.alarmSound || 'default',
  customSoundUri: s?.customSoundUri || null,
  notificationIds: s?.notificationIds || null,
  completed: Boolean(s?.completed),
  source: s?.source || 'user',
  createdAt: s?.createdAt || fallbackNow,
  updatedAt: s?.updatedAt || s?.createdAt || fallbackNow,
});

export const normalizeAnniversary = (a, fallbackNow = new Date().toISOString()) => ({
  id: a?.id || generateId(),
  month: Number(a?.month) || 1,
  day: Number(a?.day) || 1,
  content: String(a?.content || ''),
  updatedAt: a?.updatedAt || fallbackNow,
});

export const normalizeMemo = (m, fallbackNow = new Date().toISOString()) => ({
  id: m?.id || generateId(),
  title: String(m?.title || ''),
  content: String(m?.content || ''),
  category: String(m?.category || '일반'),
  tags: Array.isArray(m?.tags) ? m.tags.map(String).filter(Boolean) : [],
  pinned: Boolean(m?.pinned),
  color: String(m?.color || '#FFFFFF'),
  checklist: Array.isArray(m?.checklist)
    ? m.checklist.map((c) => ({
        id: c?.id || generateId(),
        text: String(c?.text || ''),
        done: Boolean(c?.done),
      }))
    : [],
  source: m?.source || 'user',
  createdAt: m?.createdAt || fallbackNow,
  updatedAt: m?.updatedAt || m?.createdAt || fallbackNow,
});

export const normalizeWeight = (w, fallbackNow = new Date().toISOString()) => {
  const numWeight = Number(w?.weight);
  const numBodyFat = w?.bodyFat === '' || w?.bodyFat == null ? null : Number(w.bodyFat);
  return {
    id: w?.id || generateId(),
    date: String(w?.date || dayjs().format('YYYY-MM-DD')).slice(0, 10),
    time: String(w?.time || '08:00'),
    weight: Number.isFinite(numWeight) ? Math.round(numWeight * 10) / 10 : 0,
    bodyFat: Number.isFinite(numBodyFat) ? Math.round(numBodyFat * 10) / 10 : null,
    memo: String(w?.memo || ''),
    source: w?.source || 'user',
    createdAt: w?.createdAt || fallbackNow,
    updatedAt: w?.updatedAt || w?.createdAt || fallbackNow,
  };
};

export const normalizeData = (raw) => {
  const now = new Date().toISOString();
  const base = createEmptyData();
  if (!raw || typeof raw !== 'object') return base;

  const schedules = Array.isArray(raw.schedules)
    ? raw.schedules.filter((s) => s && s.date && s.memo).map((s) => normalizeSchedule(s, now))
    : [];

  const anniversaries = Array.isArray(raw.anniversaries)
    ? raw.anniversaries
        .filter((a) => a && a.month && a.day && a.content)
        .map((a) => normalizeAnniversary(a, now))
    : [];

  const memos = Array.isArray(raw.memos)
    ? raw.memos.filter((m) => m && (m.title || m.content || (m.checklist && m.checklist.length))).map((m) => normalizeMemo(m, now))
    : [];

  const weights = Array.isArray(raw.weights)
    ? raw.weights.filter((w) => w && w.date && Number(w.weight) > 0).map((w) => normalizeWeight(w, now))
    : [];

  const weightGoal = {
    targetWeight:
      raw.weightGoal?.targetWeight != null && raw.weightGoal.targetWeight !== ''
        ? Number(raw.weightGoal.targetWeight)
        : null,
    heightCm:
      raw.weightGoal?.heightCm != null && raw.weightGoal.heightCm !== ''
        ? Number(raw.weightGoal.heightCm)
        : null,
    unit: raw.weightGoal?.unit === 'lb' ? 'lb' : 'kg',
  };

  // Prune tombstones older than 30 days
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const deletedIds = {};
  if (raw.deletedIds && typeof raw.deletedIds === 'object') {
    for (const [id, ts] of Object.entries(raw.deletedIds)) {
      const ms = Date.parse(ts);
      if (Number.isFinite(ms) && ms >= cutoff) {
        deletedIds[id] = ts;
      }
    }
  }

  const aiLogs = Array.isArray(raw.aiLogs) ? raw.aiLogs.slice(0, 100) : [];

  return {
    version: 1,
    exportedAt: raw.exportedAt || now,
    updatedAt: raw.updatedAt || raw.exportedAt || now,
    schedules,
    anniversaries,
    memos,
    weights,
    weightGoal,
    deletedIds,
    aiLogs,
  };
};

const ensureDir = (filePath) => {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
};

export const writeJsonAtomic = (filePath, obj) => {
  ensureDir(filePath);
  const content = JSON.stringify(obj, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Windows fallback if file is temporarily locked by watcher
    fs.writeFileSync(filePath, content, 'utf8');
    try { fs.unlinkSync(tmpPath); } catch {}
  }
};

export const loadData = () => {
  try {
    if (!fs.existsSync(DATA_PATH)) {
      const empty = createEmptyData();
      writeJsonAtomic(DATA_PATH, empty);
      return empty;
    }
    const text = fs.readFileSync(DATA_PATH, 'utf8');
    if (!text.trim()) {
      const empty = createEmptyData();
      writeJsonAtomic(DATA_PATH, empty);
      return empty;
    }
    return normalizeData(JSON.parse(text));
  } catch (err) {
    console.error('[store] loadData failed:', err.message);
    return createEmptyData();
  }
};

export const saveData = (rawData) => {
  const now = new Date().toISOString();
  const normalized = normalizeData({
    ...rawData,
    exportedAt: now,
    updatedAt: now,
  });
  writeJsonAtomic(DATA_PATH, normalized);
  return normalized;
};

export const loadSyncConfig = () => {
  const defaults = {
    gist: {
      enabled: false,
      token: '',
      gistId: '',
      filename: 'my_life_data.json',
      autoPush: true,
    },
    server: {
      port: Number(process.env.PORT) || 3001,
    },
  };
  try {
    if (!fs.existsSync(SYNC_CONFIG_PATH)) return defaults;
    const parsed = JSON.parse(fs.readFileSync(SYNC_CONFIG_PATH, 'utf8'));
    return {
      gist: { ...defaults.gist, ...(parsed.gist || {}) },
      server: { ...defaults.server, ...(parsed.server || {}) },
    };
  } catch {
    return defaults;
  }
};

export const saveSyncConfig = (nextConfig) => {
  const current = loadSyncConfig();
  const merged = {
    gist: { ...current.gist, ...(nextConfig.gist || {}) },
    server: { ...current.server, ...(nextConfig.server || {}) },
  };
  writeJsonAtomic(SYNC_CONFIG_PATH, merged);
  return merged;
};

// Merge two normalized datasets safely using updatedAt + deletedIds tombstones
const mergeCollection = (localItems, remoteItems, mergedDeleted) => {
  const map = new Map();
  for (const item of localItems) {
    map.set(item.id, item);
  }
  for (const item of remoteItems) {
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      const localTs = Date.parse(existing.updatedAt || existing.createdAt || 0) || 0;
      const remoteTs = Date.parse(item.updatedAt || item.createdAt || 0) || 0;
      if (remoteTs > localTs) {
        map.set(item.id, item);
      }
    }
  }
  const result = [];
  for (const item of map.values()) {
    const delTs = Date.parse(mergedDeleted[item.id] || 0) || 0;
    const itemTs = Date.parse(item.updatedAt || item.createdAt || 0) || 0;
    if (delTs > 0 && delTs >= itemTs) continue;
    result.push(item);
  }
  return result;
};

export const mergeDatasets = (localRaw, remoteRaw) => {
  const local = normalizeData(localRaw);
  const remote = normalizeData(remoteRaw);

  const mergedDeleted = { ...local.deletedIds };
  for (const [id, ts] of Object.entries(remote.deletedIds)) {
    const prev = Date.parse(mergedDeleted[id] || 0) || 0;
    const next = Date.parse(ts || 0) || 0;
    if (next > prev) mergedDeleted[id] = ts;
  }

  const schedules = mergeCollection(local.schedules, remote.schedules, mergedDeleted);
  const anniversaries = mergeCollection(local.anniversaries, remote.anniversaries, mergedDeleted);
  const memos = mergeCollection(local.memos, remote.memos, mergedDeleted);
  const weights = mergeCollection(local.weights, remote.weights, mergedDeleted);

  const localTs = Date.parse(local.updatedAt || 0) || 0;
  const remoteTs = Date.parse(remote.updatedAt || 0) || 0;
  const primaryGoal = remoteTs > localTs ? remote.weightGoal : local.weightGoal;
  const fallbackGoal = remoteTs > localTs ? local.weightGoal : remote.weightGoal;
  const weightGoal = {
    targetWeight: primaryGoal.targetWeight ?? fallbackGoal.targetWeight ?? null,
    heightCm: primaryGoal.heightCm ?? fallbackGoal.heightCm ?? null,
    unit: primaryGoal.unit || fallbackGoal.unit || 'kg',
  };

  // Merge AI logs by id, newest first
  const logMap = new Map();
  for (const l of [...local.aiLogs, ...remote.aiLogs]) {
    if (l && l.id) logMap.set(l.id, l);
  }
  const aiLogs = [...logMap.values()]
    .sort((a, b) => (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0))
    .slice(0, 100);

  return normalizeData({
    version: 1,
    updatedAt: new Date(Math.max(localTs, remoteTs, Date.now())).toISOString(),
    schedules,
    anniversaries,
    memos,
    weights,
    weightGoal,
    deletedIds: mergedDeleted,
    aiLogs,
  });
};

export const appendAiLog = (data, actor, action, summary) => {
  const entry = {
    id: generateId(),
    timestamp: new Date().toISOString(),
    actor: actor || 'user',
    action,
    summary,
  };
  data.aiLogs = [entry, ...(data.aiLogs || [])].slice(0, 100);
  return entry;
};

// ── High-level CRUD helpers shared by REST server, MCP server, and AI CLI ──

export const createScheduleRecord = (input, actor = 'user') => {
  const data = loadData();
  const now = new Date().toISOString();
  const item = normalizeSchedule(
    {
      ...input,
      id: input.id || generateId(),
      source: actor,
      createdAt: now,
      updatedAt: now,
    },
    now
  );
  data.schedules.push(item);
  if (actor !== 'user') {
    appendAiLog(data, actor, 'create_schedule', `[${item.date}] ${item.memo}`);
  }
  saveData(data);
  return item;
};

export const updateScheduleRecord = (id, updates, actor = 'user') => {
  const data = loadData();
  const idx = data.schedules.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  const now = new Date().toISOString();
  const updated = normalizeSchedule(
    { ...data.schedules[idx], ...updates, id, updatedAt: now },
    now
  );
  data.schedules[idx] = updated;
  if (actor !== 'user') {
    const label = updates.completed !== undefined
      ? `[${updated.date}] ${updated.memo} (${updated.completed ? '완료' : '미완료'})`
      : `[${updated.date}] ${updated.memo} 수정`;
    appendAiLog(data, actor, 'update_schedule', label);
  }
  saveData(data);
  return updated;
};

export const deleteScheduleRecord = (id, actor = 'user') => {
  const data = loadData();
  const target = data.schedules.find((s) => s.id === id);
  if (!target) return false;
  data.schedules = data.schedules.filter((s) => s.id !== id);
  data.deletedIds[id] = new Date().toISOString();
  if (actor !== 'user') {
    appendAiLog(data, actor, 'delete_schedule', `[${target.date}] ${target.memo} 삭제`);
  }
  saveData(data);
  return true;
};

export const createAnniversaryRecord = (input, actor = 'user') => {
  const data = loadData();
  const now = new Date().toISOString();
  const item = normalizeAnniversary({ ...input, id: input.id || generateId(), updatedAt: now }, now);
  data.anniversaries.push(item);
  if (actor !== 'user') {
    appendAiLog(data, actor, 'create_anniversary', `${item.month}/${item.day} ${item.content}`);
  }
  saveData(data);
  return item;
};

export const deleteAnniversaryRecord = (id, actor = 'user') => {
  const data = loadData();
  const target = data.anniversaries.find((a) => a.id === id);
  if (!target) return false;
  data.anniversaries = data.anniversaries.filter((a) => a.id !== id);
  data.deletedIds[id] = new Date().toISOString();
  if (actor !== 'user') {
    appendAiLog(data, actor, 'delete_anniversary', `${target.month}/${target.day} ${target.content} 삭제`);
  }
  saveData(data);
  return true;
};

export const createMemoRecord = (input, actor = 'user') => {
  const data = loadData();
  const now = new Date().toISOString();
  const item = normalizeMemo(
    { ...input, id: input.id || generateId(), source: actor, createdAt: now, updatedAt: now },
    now
  );
  data.memos.unshift(item);
  if (actor !== 'user') {
    appendAiLog(data, actor, 'create_memo', item.title || item.content.slice(0, 40));
  }
  saveData(data);
  return item;
};

export const updateMemoRecord = (id, updates, actor = 'user') => {
  const data = loadData();
  const idx = data.memos.findIndex((m) => m.id === id);
  if (idx === -1) return null;
  const now = new Date().toISOString();
  const updated = normalizeMemo({ ...data.memos[idx], ...updates, id, updatedAt: now }, now);
  data.memos[idx] = updated;
  if (actor !== 'user') {
    appendAiLog(data, actor, 'update_memo', `${updated.title || updated.content.slice(0, 30)} 수정`);
  }
  saveData(data);
  return updated;
};

export const deleteMemoRecord = (id, actor = 'user') => {
  const data = loadData();
  const target = data.memos.find((m) => m.id === id);
  if (!target) return false;
  data.memos = data.memos.filter((m) => m.id !== id);
  data.deletedIds[id] = new Date().toISOString();
  if (actor !== 'user') {
    appendAiLog(data, actor, 'delete_memo', `${target.title || target.content.slice(0, 30)} 삭제`);
  }
  saveData(data);
  return true;
};

export const addWeightRecord = (input, actor = 'user') => {
  const data = loadData();
  const now = new Date().toISOString();
  const item = normalizeWeight(
    { ...input, id: input.id || generateId(), source: actor, createdAt: now, updatedAt: now },
    now
  );
  data.weights.push(item);
  if (actor !== 'user') {
    appendAiLog(data, actor, 'add_weight', `[${item.date}] ${item.weight}kg${item.memo ? ` (${item.memo})` : ''}`);
  }
  saveData(data);
  return item;
};

// Date-unique upsert matching WeightManager (line_chart): same date overwrites existing daily entry
export const upsertWeightByDateRecord = (input, actor = 'user') => {
  const data = loadData();
  const now = new Date().toISOString();
  const dateStr = String(input.date || dayjs().format('YYYY-MM-DD')).slice(0, 10);
  const rounded = Math.round(Number(input.weight) * 10) / 10;
  const sameDate = data.weights.filter((w) => w.date === dateStr);
  let resultItem;

  if (sameDate.length > 0) {
    const keepId = sameDate[sameDate.length - 1].id;
    for (const extra of sameDate) {
      if (extra.id !== keepId) data.deletedIds[extra.id] = now;
    }
    data.weights = data.weights
      .filter((w) => w.date !== dateStr || w.id === keepId)
      .map((w) =>
        w.id === keepId
          ? normalizeWeight(
              {
                ...w,
                weight: rounded,
                time: input.time || w.time,
                bodyFat: input.bodyFat !== undefined ? input.bodyFat : w.bodyFat,
                memo: input.memo !== undefined ? input.memo : w.memo,
                source: actor,
                updatedAt: now,
              },
              now
            )
          : w
      );
    resultItem = data.weights.find((w) => w.id === keepId);
  } else {
    resultItem = normalizeWeight(
      {
        ...input,
        date: dateStr,
        weight: rounded,
        id: input.id || generateId(),
        source: actor,
        createdAt: now,
        updatedAt: now,
      },
      now
    );
    data.weights.push(resultItem);
  }

  if (actor !== 'user') {
    appendAiLog(data, actor, 'upsert_weight', `[${resultItem.date}] ${resultItem.weight}kg`);
  }
  saveData(data);
  return resultItem;
};

export const updateWeightRecord = (id, updates, actor = 'user') => {
  const data = loadData();
  const idx = data.weights.findIndex((w) => w.id === id);
  if (idx === -1) return null;
  const now = new Date().toISOString();
  const updated = normalizeWeight({ ...data.weights[idx], ...updates, id, updatedAt: now }, now);
  data.weights[idx] = updated;
  if (actor !== 'user') {
    appendAiLog(data, actor, 'update_weight', `[${updated.date}] ${updated.weight}kg 수정`);
  }
  saveData(data);
  return updated;
};

export const deleteWeightRecord = (id, actor = 'user') => {
  const data = loadData();
  const target = data.weights.find((w) => w.id === id);
  if (!target) return false;
  data.weights = data.weights.filter((w) => w.id !== id);
  data.deletedIds[id] = new Date().toISOString();
  if (actor !== 'user') {
    appendAiLog(data, actor, 'delete_weight', `[${target.date}] ${target.weight}kg 삭제`);
  }
  saveData(data);
  return true;
};

export const updateWeightGoalRecord = (goal, actor = 'user') => {
  const data = loadData();
  data.weightGoal = {
    targetWeight: goal.targetWeight !== undefined
      ? (goal.targetWeight === null || goal.targetWeight === '' ? null : Number(goal.targetWeight))
      : data.weightGoal.targetWeight,
    heightCm: goal.heightCm !== undefined
      ? (goal.heightCm === null || goal.heightCm === '' ? null : Number(goal.heightCm))
      : data.weightGoal.heightCm,
    unit: goal.unit !== undefined
      ? (goal.unit === 'lb' ? 'lb' : 'kg')
      : (data.weightGoal.unit || 'kg'),
  };
  if (actor !== 'user') {
    appendAiLog(data, actor, 'update_weight_goal', `목표 체중 ${data.weightGoal.targetWeight ?? '-'}kg, 키 ${data.weightGoal.heightCm ?? '-'}cm`);
  }
  saveData(data);
  return data.weightGoal;
};

export const buildBriefing = (data, baseDateStr = dayjs().format('YYYY-MM-DD'), rangeDays = 7) => {
  const base = dayjs(baseDateStr);
  const todayStr = base.format('YYYY-MM-DD');
  const endStr = base.add(Math.max(0, rangeDays - 1), 'day').format('YYYY-MM-DD');

  const todaySchedules = data.schedules
    .filter((s) => s.date === todayStr)
    .sort((a, b) => (a.alarmTime || '99:99').localeCompare(b.alarmTime || '99:99'));

  const upcomingSchedules = data.schedules
    .filter((s) => s.date > todayStr && s.date <= endStr)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.alarmTime || '99:99').localeCompare(b.alarmTime || '99:99'));

  const upcomingAnniversaries = [];
  for (let i = 0; i < rangeDays; i++) {
    const d = base.add(i, 'day');
    const m = d.month() + 1;
    const day = d.date();
    for (const a of data.anniversaries) {
      if (a.month === m && a.day === day) {
        upcomingAnniversaries.push({ ...a, date: d.format('YYYY-MM-DD'), dDay: i });
      }
    }
  }

  const pinnedMemos = data.memos.filter((m) => m.pinned);

  // Collapse weights by date so briefing matches WeightManager's daily series
  const byDate = new Map();
  const ascWeights = [...data.weights].sort((a, b) =>
    `${a.date} ${a.time || ''} ${a.updatedAt || ''}`.localeCompare(
      `${b.date} ${b.time || ''} ${b.updatedAt || ''}`
    )
  );
  for (const w of ascWeights) {
    if (w?.date && Number.isFinite(Number(w.weight))) byDate.set(w.date, w);
  }
  const dailyAsc = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const latestWeight = dailyAsc[dailyAsc.length - 1] || null;
  const previousWeight = dailyAsc[dailyAsc.length - 2] || null;
  const weightDelta = latestWeight && previousWeight
    ? Math.round((latestWeight.weight - previousWeight.weight) * 10) / 10
    : null;
  const last7 = dailyAsc.slice(-7);
  const avg7 = last7.length
    ? Math.round((last7.reduce((sum, w) => sum + w.weight, 0) / last7.length) * 10) / 10
    : null;

  let bmi = null;
  if (latestWeight && data.weightGoal?.heightCm > 0) {
    const hM = data.weightGoal.heightCm / 100;
    bmi = Math.round((latestWeight.weight / (hM * hM)) * 10) / 10;
  }

  return {
    date: todayStr,
    rangeEnd: endStr,
    todaySchedules,
    upcomingSchedules,
    upcomingAnniversaries,
    pinnedMemos,
    totalMemos: data.memos.length,
    weightSummary: {
      latest: latestWeight,
      previous: previousWeight,
      delta: weightDelta,
      avg7,
      unit: data.weightGoal?.unit || 'kg',
      targetWeight: data.weightGoal?.targetWeight ?? null,
      toGoal:
        latestWeight && data.weightGoal?.targetWeight != null
          ? Math.round((latestWeight.weight - data.weightGoal.targetWeight) * 10) / 10
          : null,
      bmi,
      totalRecords: dailyAsc.length,
    },
    recentAiLogs: (data.aiLogs || []).slice(0, 10),
  };
};
