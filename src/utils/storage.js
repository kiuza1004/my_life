import dayjs from 'dayjs';

export const LOCAL_DATA_KEY = 'my_life_data_v1';
export const CLIENT_SETTINGS_KEY = 'my_life_client_settings_v1';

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
    weightGoal: { targetWeight: null, heightCm: null, unit: 'kg' },
    deletedIds: {},
    aiLogs: [],
  };
};

export const normalizeData = (raw) => {
  const now = new Date().toISOString();
  if (!raw || typeof raw !== 'object') return createEmptyData();

  const schedules = Array.isArray(raw.schedules)
    ? raw.schedules
        .filter((s) => s && s.date && s.memo)
        .map((s) => ({
          id: s.id || generateId(),
          date: String(s.date).slice(0, 10),
          memo: String(s.memo),
          alarmEnabled: Boolean(s.alarmEnabled),
          alarmTime: s.alarmTime || null,
          alarmBefore: s.alarmBefore || 'none',
          alarmType: s.alarmType || 'both',
          alarmSound: s.alarmSound || 'default',
          customSoundUri: s.customSoundUri || null,
          notificationIds: s.notificationIds || null,
          completed: Boolean(s.completed),
          source: s.source || 'user',
          createdAt: s.createdAt || now,
          updatedAt: s.updatedAt || s.createdAt || now,
        }))
    : [];

  const anniversaries = Array.isArray(raw.anniversaries)
    ? raw.anniversaries
        .filter((a) => a && a.month && a.day && a.content)
        .map((a) => ({
          id: a.id || generateId(),
          month: Number(a.month),
          day: Number(a.day),
          content: String(a.content),
          updatedAt: a.updatedAt || now,
        }))
    : [];

  const memos = Array.isArray(raw.memos)
    ? raw.memos
        .filter((m) => m && (m.title || m.content || (m.checklist && m.checklist.length)))
        .map((m) => ({
          id: m.id || generateId(),
          title: String(m.title || ''),
          content: String(m.content || ''),
          category: String(m.category || '일반'),
          tags: Array.isArray(m.tags) ? m.tags.map(String).filter(Boolean) : [],
          pinned: Boolean(m.pinned),
          color: String(m.color || '#FFFFFF'),
          checklist: Array.isArray(m.checklist)
            ? m.checklist.map((c) => ({
                id: c.id || generateId(),
                text: String(c.text || ''),
                done: Boolean(c.done),
              }))
            : [],
          source: m.source || 'user',
          createdAt: m.createdAt || now,
          updatedAt: m.updatedAt || m.createdAt || now,
        }))
    : [];

  const weights = Array.isArray(raw.weights)
    ? raw.weights
        .filter((w) => w && w.date && Number(w.weight) > 0)
        .map((w) => ({
          id: w.id || generateId(),
          date: String(w.date).slice(0, 10),
          time: String(w.time || '08:00'),
          weight: Math.round(Number(w.weight) * 10) / 10,
          bodyFat:
            w.bodyFat === '' || w.bodyFat == null || !Number.isFinite(Number(w.bodyFat))
              ? null
              : Math.round(Number(w.bodyFat) * 10) / 10,
          memo: String(w.memo || ''),
          source: w.source || 'user',
          createdAt: w.createdAt || now,
          updatedAt: w.updatedAt || w.createdAt || now,
        }))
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

  return {
    version: 1,
    exportedAt: raw.exportedAt || now,
    updatedAt: raw.updatedAt || raw.exportedAt || now,
    schedules,
    anniversaries,
    memos,
    weights,
    weightGoal,
    deletedIds: raw.deletedIds && typeof raw.deletedIds === 'object' ? { ...raw.deletedIds } : {},
    aiLogs: Array.isArray(raw.aiLogs) ? raw.aiLogs.slice(0, 100) : [],
  };
};

export const loadLocalData = () => {
  try {
    const text = localStorage.getItem(LOCAL_DATA_KEY);
    return text ? normalizeData(JSON.parse(text)) : createEmptyData();
  } catch {
    return createEmptyData();
  }
};

export const saveLocalData = (data) => {
  try {
    const normalized = normalizeData({ ...data, updatedAt: new Date().toISOString() });
    localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(normalized));
    return normalized;
  } catch (e) {
    console.warn('localStorage save failed', e?.message);
    return data;
  }
};

export const loadClientSettings = () => {
  const defaults = {
    serverUrl: '', // empty means same-origin (/api/...)
    gistToken: '',
    gistId: '',
    gistFilename: 'my_life_data.json',
    gistAutoSync: false,
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
  };
  try {
    const text = localStorage.getItem(CLIENT_SETTINGS_KEY);
    return text ? { ...defaults, ...JSON.parse(text) } : defaults;
  } catch {
    return defaults;
  }
};

export const saveClientSettings = (settings) => {
  try {
    localStorage.setItem(CLIENT_SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn('saveClientSettings failed', e?.message);
  }
};

// ── Merge utility (same rules as server/store.js) ─────────────────────────
const mergeCollection = (localItems, remoteItems, deletedIds) => {
  const map = new Map();
  for (const item of localItems) map.set(item.id, item);
  for (const item of remoteItems) {
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
    } else {
      const a = Date.parse(prev.updatedAt || prev.createdAt || 0) || 0;
      const b = Date.parse(item.updatedAt || item.createdAt || 0) || 0;
      if (b > a) map.set(item.id, item);
    }
  }
  const out = [];
  for (const item of map.values()) {
    const delTs = Date.parse(deletedIds[item.id] || 0) || 0;
    const itemTs = Date.parse(item.updatedAt || item.createdAt || 0) || 0;
    if (delTs > 0 && delTs >= itemTs) continue;
    out.push(item);
  }
  return out;
};

export const mergeDatasetsClient = (localRaw, remoteRaw) => {
  const local = normalizeData(localRaw);
  const remote = normalizeData(remoteRaw);
  const deletedIds = { ...local.deletedIds };
  for (const [id, ts] of Object.entries(remote.deletedIds)) {
    if ((Date.parse(ts || 0) || 0) > (Date.parse(deletedIds[id] || 0) || 0)) {
      deletedIds[id] = ts;
    }
  }
  const localTs = Date.parse(local.updatedAt || 0) || 0;
  const remoteTs = Date.parse(remote.updatedAt || 0) || 0;
  const weightGoal =
    remoteTs > localTs
      ? {
          targetWeight: remote.weightGoal.targetWeight ?? local.weightGoal.targetWeight,
          heightCm: remote.weightGoal.heightCm ?? local.weightGoal.heightCm,
          unit: remote.weightGoal.unit || local.weightGoal.unit || 'kg',
        }
      : {
          targetWeight: local.weightGoal.targetWeight ?? remote.weightGoal.targetWeight,
          heightCm: local.weightGoal.heightCm ?? remote.weightGoal.heightCm,
          unit: local.weightGoal.unit || remote.weightGoal.unit || 'kg',
        };
  const logMap = new Map();
  for (const l of [...local.aiLogs, ...remote.aiLogs]) {
    if (l?.id) logMap.set(l.id, l);
  }
  const aiLogs = [...logMap.values()]
    .sort((a, b) => (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0))
    .slice(0, 100);

  return normalizeData({
    version: 1,
    updatedAt: new Date(Math.max(localTs, remoteTs, Date.now())).toISOString(),
    schedules: mergeCollection(local.schedules, remote.schedules, deletedIds),
    anniversaries: mergeCollection(local.anniversaries, remote.anniversaries, deletedIds),
    memos: mergeCollection(local.memos, remote.memos, deletedIds),
    weights: mergeCollection(local.weights, remote.weights, deletedIds),
    weightGoal,
    deletedIds,
    aiLogs,
  });
};

// ── Browser-side GitHub Gist Sync (for phone outside home Wi-Fi) ──────────
export const syncBrowserWithGist = async ({ token, gistId, filename = 'my_life_data.json' }, localData) => {
  if (!token) throw new Error('GitHub 토큰이 필요합니다.');
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  let merged = normalizeData(localData);
  let targetGistId = gistId?.trim() || '';

  if (targetGistId) {
    const getRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(targetGistId)}`, {
      headers,
    });
    if (!getRes.ok) {
      throw new Error(`Gist 조회 실패 (${getRes.status})`);
    }
    const gist = await getRes.json();
    const file = gist.files?.[filename] || Object.values(gist.files || {})[0];
    if (file?.content) {
      const remoteData = normalizeData(JSON.parse(file.content));
      merged = mergeDatasetsClient(localData, remoteData);
    }
  }

  const saveUrl = targetGistId
    ? `https://api.github.com/gists/${encodeURIComponent(targetGistId)}`
    : 'https://api.github.com/gists';

  const saveRes = await fetch(saveUrl, {
    method: targetGistId ? 'PATCH' : 'POST',
    headers,
    body: JSON.stringify({
      description: 'My Life Manager — 일정·메모·체중 동기화 데이터',
      public: false,
      files: {
        [filename]: {
          content: JSON.stringify(merged, null, 2),
        },
      },
    }),
  });
  if (!saveRes.ok) {
    throw new Error(`Gist 저장 실패 (${saveRes.status})`);
  }
  const savedGist = await saveRes.json();
  return {
    gistId: savedGist.id,
    htmlUrl: savedGist.html_url,
    data: merged,
  };
};

// ── CSV / JSON Export & Import (100% backward compatible with scheduleapp) ──
const escapeCsv = (val) => {
  if (val == null) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const rowToCsv = (cols) => cols.map(escapeCsv).join(',');

const parseCsvRow = (line) => {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
};

const triggerDownload = (content, filename, mimeType) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

const dateStamp = () => dayjs().format('YYYY-MM-DD');

export const exportAsCSV = (data, includeExtended = true) => {
  const lines = [];

  // Exact scheduleapp section format
  lines.push('=SCHEDULES=');
  lines.push(rowToCsv(['날짜', '메모', '알람여부', '알람시간', '사전알림', '알람방식', '알람소리', '완료여부']));
  for (const s of data.schedules || []) {
    lines.push(
      rowToCsv([
        s.date,
        s.memo,
        s.alarmEnabled ? 'Y' : 'N',
        s.alarmTime || '',
        s.alarmBefore || 'none',
        s.alarmType || 'both',
        s.alarmSound || 'default',
        s.completed ? 'Y' : 'N',
      ])
    );
  }

  lines.push('');
  lines.push('=ANNIVERSARIES=');
  lines.push(rowToCsv(['월', '일', '내용']));
  for (const a of data.anniversaries || []) {
    lines.push(rowToCsv([a.month, a.day, a.content]));
  }

  if (includeExtended) {
    if ((data.memos || []).length > 0) {
      lines.push('');
      lines.push('=MEMOS=');
      lines.push(rowToCsv(['제목', '내용', '카테고리', '태그', '고정']));
      for (const m of data.memos) {
        lines.push(
          rowToCsv([
            m.title,
            m.content,
            m.category || '일반',
            (m.tags || []).join('|'),
            m.pinned ? 'Y' : 'N',
          ])
        );
      }
    }
    if ((data.weights || []).length > 0) {
      lines.push('');
      lines.push('=WEIGHTS=');
      lines.push(rowToCsv(['날짜', '시각', '체중(kg)', '체지방(%)', '메모']));
      for (const w of data.weights) {
        lines.push(rowToCsv([w.date, w.time || '08:00', w.weight, w.bodyFat ?? '', w.memo || '']));
      }
    }
  }

  const content = '\uFEFF' + lines.join('\r\n');
  const filename = `schedules_${dateStamp()}.csv`;
  triggerDownload(content, filename, 'text/csv;charset=utf-8;');
  return filename;
};

// Exact v1 scheduleapp JSON format (plus optional memos/weights/weightGoal)
export const exportAsJSON = (data, scheduleOnly = false) => {
  const payload = scheduleOnly
    ? {
        version: 1,
        exportedAt: new Date().toISOString(),
        schedules: data.schedules || [],
        anniversaries: data.anniversaries || [],
      }
    : {
        version: 1,
        exportedAt: new Date().toISOString(),
        schedules: data.schedules || [],
        anniversaries: data.anniversaries || [],
        memos: data.memos || [],
        weights: data.weights || [],
        weightGoal: data.weightGoal || { targetWeight: null, heightCm: null },
      };

  const content = JSON.stringify(payload, null, 2);
  const filename = scheduleOnly
    ? `schedules_backup_${dateStamp()}.json`
    : `my_life_backup_${dateStamp()}.json`;
  triggerDownload(content, filename, 'application/json;charset=utf-8;');
  return filename;
};

export const parseCSVContent = (text) => {
  const content = text.replace(/^\uFEFF/, '');
  const lines = content.split(/\r?\n/);

  let mode = null;
  let headerParsed = false;
  const schedules = [];
  const anniversaries = [];
  const memos = [];
  const weights = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed === '=SCHEDULES=') { mode = 'schedules'; headerParsed = false; continue; }
    if (trimmed === '=ANNIVERSARIES=') { mode = 'anniversaries'; headerParsed = false; continue; }
    if (trimmed === '=MEMOS=') { mode = 'memos'; headerParsed = false; continue; }
    if (trimmed === '=WEIGHTS=') { mode = 'weights'; headerParsed = false; continue; }

    // Auto-detect line_chart CSV ("date,weight_kg" or "YYYY-MM-DD,72.4")
    if (mode === null && /^date\s*,\s*weight_kg/i.test(trimmed)) {
      mode = 'weights';
      headerParsed = true;
      continue;
    }
    if (mode === null && /^\d{4}-\d{2}-\d{2}\s*,/.test(trimmed)) {
      mode = 'weights';
      headerParsed = true;
    }

    if (!headerParsed) { headerParsed = true; continue; }

    const cols = parseCsvRow(trimmed);

    if (mode === 'schedules' && cols.length >= 2) {
      const [date, memo, alarmEnabled, alarmTime, alarmBefore, alarmType, alarmSound, completed] = cols;
      if (!date || !memo) continue;
      schedules.push({
        date,
        memo,
        alarmEnabled: alarmEnabled === 'Y',
        alarmTime: alarmTime || null,
        alarmBefore: alarmBefore || 'none',
        alarmType: alarmType || 'both',
        alarmSound: alarmSound || 'default',
        completed: completed === 'Y',
      });
    } else if (mode === 'anniversaries' && cols.length >= 3) {
      const [month, day, annivContent] = cols;
      if (!month || !day || !annivContent) continue;
      anniversaries.push({
        month: parseInt(month, 10),
        day: parseInt(day, 10),
        content: annivContent,
      });
    } else if (mode === 'memos' && cols.length >= 2) {
      const [title, memoContent, category, tags, pinned] = cols;
      memos.push({
        title: title || '',
        content: memoContent || '',
        category: category || '일반',
        tags: tags ? tags.split('|').filter(Boolean) : [],
        pinned: pinned === 'Y',
      });
    } else if (mode === 'weights' && cols.length >= 2) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(cols[0])) {
        if (cols.length >= 3 && /^\d{1,2}:\d{2}/.test(cols[1])) {
          const [date, time, weight, bodyFat, memo] = cols;
          if (Number(weight) > 0) {
            weights.push({
              date,
              time: time || '08:00',
              weight: Number(weight),
              bodyFat: bodyFat ? Number(bodyFat) : null,
              memo: memo || '',
            });
          }
        } else {
          const kg = Number(cols[1]);
          if (Number.isFinite(kg) && kg >= 20 && kg <= 300) {
            weights.push({
              date: cols[0],
              time: '08:00',
              weight: Math.round(kg * 10) / 10,
              bodyFat: null,
              memo: '',
            });
          }
        }
      }
    }
  }

  return { schedules, anniversaries, memos, weights };
};

export const parseImportFileText = (filename, text) => {
  const lower = (filename || '').toLowerCase();
  const isJson = lower.endsWith('.json') || (!lower.endsWith('.csv') && text.trimStart().startsWith('{'));

  if (isJson) {
    const raw = JSON.parse(text);
    return {
      format: 'json',
      schedules: (raw.schedules || []).map((s) => ({
        date: s.date,
        memo: s.memo,
        alarmEnabled: Boolean(s.alarmEnabled),
        alarmTime: s.alarmTime || null,
        alarmBefore: s.alarmBefore || 'none',
        alarmType: s.alarmType || 'both',
        alarmSound: s.alarmSound || 'default',
        customSoundUri: s.customSoundUri || null,
        completed: Boolean(s.completed),
      })),
      anniversaries: (raw.anniversaries || []).map((a) => ({
        month: Number(a.month),
        day: Number(a.day),
        content: a.content,
      })),
      memos: Array.isArray(raw.memos) ? raw.memos : [],
      weights: Array.isArray(raw.weights) ? raw.weights : [],
      weightGoal: raw.weightGoal || null,
    };
  }

  return {
    format: 'csv',
    ...parseCSVContent(text),
    weightGoal: null,
  };
};
