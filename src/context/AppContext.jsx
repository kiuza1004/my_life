import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import dayjs from 'dayjs';
import {
  generateId,
  normalizeData,
  loadLocalData,
  saveLocalData,
  loadClientSettings,
  saveClientSettings,
  mergeDatasetsClient,
  syncBrowserWithGist,
} from '../utils/storage';
import {
  computeAlarmTriggerMs,
  playAlarmProfile,
  stopAlarmSound,
  showWebNotification,
} from '../utils/webAlarms';

const AppContext = createContext(null);

export const AppProvider = ({ children }) => {
  const [today, setToday] = useState(() => dayjs().format('YYYY-MM-DD'));

  const [data, setData] = useState(() => loadLocalData());
  const [settings, setSettingsState] = useState(() => loadClientSettings());
  const [selectedDate, setSelectedDate] = useState(() => dayjs().format('YYYY-MM-DD'));
  const [currentMonth, setCurrentMonth] = useState(() => dayjs());
  const [serverOnline, setServerOnline] = useState(false);
  const [syncStatus, setSyncStatus] = useState('확인 중...');
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [alarmQueue, setAlarmQueue] = useState([]);
  const ringingAlarm = alarmQueue[0] || null;
  const [toast, setToast] = useState(null);
  const [aiMessages, setAiMessages] = useState(null);

  const dataRef = useRef(data);
  dataRef.current = data;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const firedAlarmsRef = useRef(new Set());
  const toastTimerRef = useRef(null);

  const apiBase = useCallback(() => {
    const custom = (settingsRef.current.serverUrl || '').trim().replace(/\/$/, '');
    return custom || '';
  }, []);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const updateSettings = useCallback((patch) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      saveClientSettings(next);
      return next;
    });
  }, []);

  const probeLocalServer = useCallback(async () => {
    const base = apiBase();
    // On static hosts (e.g. GitHub Pages) with no custom serverUrl, skip if not same-origin API
    try {
      const res = await fetch(`${base}/api/health`, { cache: 'no-store' });
      const ctype = res.headers.get('content-type') || '';
      if (!res.ok || !ctype.includes('application/json')) return false;
      const json = await res.json();
      return Boolean(json && json.ok === true);
    } catch {
      return false;
    }
  }, [apiBase]);

  // Push merged data to local server (and optionally browser Gist if offline)
  const syncToRemote = useCallback(async (nextData, replaceMode = false) => {
    const base = apiBase();
    if (serverOnline || base) {
      try {
        const res = await fetch(`${base}/api/data${replaceMode ? '?mode=replace' : ''}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextData),
        });
        const ctype = res.headers.get('content-type') || '';
        if (res.ok && ctype.includes('application/json')) {
          const saved = normalizeData(await res.json());
          saveLocalData(saved);
          setData(saved);
          setServerOnline(true);
          setSyncStatus('로컬 서버 동기화됨');
          setLastSyncedAt(new Date().toISOString());
          return saved;
        }
      } catch {
        setServerOnline(false);
      }
    }

    // Fallback: direct GitHub Gist sync (used on GitHub Pages / mobile outside home Wi-Fi)
    const s = settingsRef.current;
    if (s.gistAutoSync && s.gistToken) {
      try {
        const res = await syncBrowserWithGist(
          { token: s.gistToken, gistId: s.gistId, filename: s.gistFilename },
          nextData
        );
        if (res.gistId && res.gistId !== s.gistId) {
          updateSettings({ gistId: res.gistId });
        }
        saveLocalData(res.data);
        setData(res.data);
        setSyncStatus('GitHub Gist 동기화됨');
        setLastSyncedAt(new Date().toISOString());
        return res.data;
      } catch {
        setSyncStatus('웹 로컬 저장 (Gist 재시도 필요)');
      }
    } else {
      setSyncStatus('웹 로컬 저장');
    }
    return nextData;
  }, [apiBase, serverOnline, updateSettings]);

  const pullFromServer = useCallback(async (silent = false) => {
    const base = apiBase();
    const ok = await probeLocalServer();
    if (!ok) {
      setServerOnline(false);
      const s = settingsRef.current;
      if (s.gistAutoSync && s.gistToken && s.gistId) {
        try {
          const res = await syncBrowserWithGist(
            { token: s.gistToken, gistId: s.gistId, filename: s.gistFilename },
            dataRef.current
          );
          saveLocalData(res.data);
          setData(res.data);
          setSyncStatus('GitHub Gist 동기화됨');
          setLastSyncedAt(new Date().toISOString());
          if (!silent) showToast('GitHub Gist와 동기화했습니다.', 'success');
          return true;
        } catch {
          setSyncStatus('웹 로컬 저장');
          return false;
        }
      }
      setSyncStatus(s.gistToken ? 'GitHub Gist 준비됨' : '웹 로컬 저장');
      return false;
    }

    try {
      const res = await fetch(`${base}/api/data`, { cache: 'no-store' });
      const ctype = res.headers.get('content-type') || '';
      if (!res.ok || !ctype.includes('application/json')) throw new Error('server unreachable');
      const remote = normalizeData(await res.json());
      const merged = mergeDatasetsClient(dataRef.current, remote);
      saveLocalData(merged);
      setData(merged);
      setServerOnline(true);
      setSyncStatus('로컬 서버 연결됨 (실시간)');
      setLastSyncedAt(new Date().toISOString());

      const localTs = Date.parse(dataRef.current.updatedAt || 0) || 0;
      const remoteTs = Date.parse(remote.updatedAt || 0) || 0;
      const hasLocalOnlyChanges =
        localTs > remoteTs ||
        Object.keys(merged.deletedIds || {}).length > Object.keys(remote.deletedIds || {}).length ||
        merged.schedules.length !== remote.schedules.length ||
        merged.anniversaries.length !== remote.anniversaries.length ||
        merged.memos.length !== remote.memos.length ||
        merged.weights.length !== remote.weights.length;

      if (hasLocalOnlyChanges) {
        await fetch(`${base}/api/data`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(merged),
        }).catch(() => {});
      }
      if (!silent) showToast('로컬 서버와 동기화했습니다.', 'success');
      return true;
    } catch {
      setServerOnline(false);
      setSyncStatus('웹 로컬 저장');
      return false;
    }
  }, [apiBase, probeLocalServer, showToast]);

  // Keep `today` accurate across midnight rollover and background resume
  useEffect(() => {
    const syncToday = () => {
      const nextToday = dayjs().format('YYYY-MM-DD');
      setToday((prev) => {
        if (prev !== nextToday) {
          setSelectedDate((sel) => (sel === prev ? nextToday : sel));
          return nextToday;
        }
        return prev;
      });
    };
    const timer = setInterval(syncToday, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncToday();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', syncToday);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', syncToday);
    };
  }, []);

  // Initial pull + SSE real-time subscription (single health probe)
  useEffect(() => {
    let es = null;
    let closed = false;

    const init = async () => {
      const reachable = await pullFromServer(true);
      if (closed || !reachable || typeof EventSource === 'undefined') return;
      const base = apiBase();
      try {
        es = new EventSource(`${base}/api/events`);
        es.addEventListener('connected', () => {
          setServerOnline(true);
          setSyncStatus('로컬 서버 연결됨 (실시간)');
        });
        es.addEventListener('data-updated', async (ev) => {
          try {
            const payload = JSON.parse(ev.data || '{}');
            const res = await fetch(`${base}/api/data`, { cache: 'no-store' });
            if (res.ok) {
              const remote = normalizeData(await res.json());
              saveLocalData(remote);
              setData(remote);
              setLastSyncedAt(new Date().toISOString());
              if (payload.reason === 'external-ai-file') {
                showToast('🤖 AI 에이전트가 데이터를 업데이트했습니다!', 'info');
              }
            }
          } catch {}
        });
        es.onerror = () => {
          setServerOnline(false);
        };
      } catch {}
    };

    init();

    return () => {
      closed = true;
      if (es) es.close();
    };
  }, [settings.serverUrl, pullFromServer, apiBase, showToast]);

  // Web alarm ticker (checks every 10 seconds while app tab is open; queues simultaneous alarms)
  useEffect(() => {
    const checkAlarms = () => {
      const nowMs = Date.now();
      const triggered = [];
      for (const s of dataRef.current.schedules) {
        if (!s.alarmEnabled || !s.alarmTime || s.completed) continue;
        const triggerMs = computeAlarmTriggerMs(s);
        if (!triggerMs) continue;
        const key = `${s.id}:${triggerMs}`;
        if (firedAlarmsRef.current.has(key)) continue;
        if (nowMs >= triggerMs && nowMs - triggerMs <= 60000) {
          firedAlarmsRef.current.add(key);
          triggered.push(s);
          showWebNotification('📅 일정 알림', `${s.date} ${s.alarmTime} — ${s.memo}`);
        }
      }
      if (triggered.length > 0) {
        setAlarmQueue((prev) => {
          const next = [...prev, ...triggered];
          if (prev.length === 0) {
            const first = next[0];
            playAlarmProfile({
              alarmSound: first.alarmSound || 'default',
              alarmType: first.alarmType || 'both',
              customSoundUri: first.customSoundUri || null,
              loop: true,
            });
          }
          return next;
        });
      }
    };
    const timer = setInterval(checkAlarms, 10000);
    return () => clearInterval(timer);
  }, []);

  const dismissAlarm = useCallback(() => {
    stopAlarmSound();
    setAlarmQueue((prev) => {
      const rest = prev.slice(1);
      if (rest.length > 0) {
        const nextAlarm = rest[0];
        playAlarmProfile({
          alarmSound: nextAlarm.alarmSound || 'default',
          alarmType: nextAlarm.alarmType || 'both',
          customSoundUri: nextAlarm.customSoundUri || null,
          loop: true,
        });
      }
      return rest;
    });
  }, []);

  // Helper to mutate local state immediately and sync in background
  const commitMutation = useCallback(
    async (mutator, logInfo = null) => {
      const now = new Date().toISOString();
      const draft = normalizeData({
        ...dataRef.current,
        schedules: [...dataRef.current.schedules],
        anniversaries: [...dataRef.current.anniversaries],
        memos: [...dataRef.current.memos],
        weights: [...dataRef.current.weights],
        weightGoal: { ...dataRef.current.weightGoal },
        deletedIds: { ...dataRef.current.deletedIds },
        aiLogs: [...dataRef.current.aiLogs],
      });
      const result = mutator(draft, now);
      if (logInfo) {
        draft.aiLogs = [
          {
            id: generateId(),
            timestamp: now,
            actor: logInfo.actor || 'user',
            action: logInfo.action,
            summary: logInfo.summary,
          },
          ...draft.aiLogs,
        ].slice(0, 100);
      }
      draft.updatedAt = now;
      draft.exportedAt = now;
      const savedLocal = saveLocalData(draft);
      setData(savedLocal);
      syncToRemote(savedLocal, false);
      return result;
    },
    [syncToRemote]
  );

  // ── Schedule CRUD ───────────────────────────────────────────────────────
  const createSchedule = useCallback(
    async (input, actor = 'user') => {
      return commitMutation(
        (draft, now) => {
          const item = {
            id: generateId(),
            date: input.date,
            memo: input.memo,
            alarmEnabled: Boolean(input.alarmEnabled),
            alarmTime: input.alarmEnabled ? input.alarmTime : null,
            alarmBefore: input.alarmEnabled ? (input.alarmBefore || 'none') : 'none',
            alarmType: input.alarmEnabled ? (input.alarmType || 'both') : 'both',
            alarmSound: input.alarmEnabled ? (input.alarmSound || 'default') : 'default',
            customSoundUri: input.alarmEnabled && input.alarmSound === 'recorded' ? (input.customSoundUri || null) : null,
            notificationIds: null,
            completed: Boolean(input.completed),
            source: actor,
            createdAt: now,
            updatedAt: now,
          };
          draft.schedules.push(item);
          return item;
        },
        actor !== 'user' ? { actor, action: 'create_schedule', summary: `[${input.date}] ${input.memo}` } : null
      );
    },
    [commitMutation]
  );

  const editSchedule = useCallback(
    async (id, updates, actor = 'user') => {
      return commitMutation(
        (draft, now) => {
          let updatedItem = null;
          draft.schedules = draft.schedules.map((s) => {
            if (s.id !== id) return s;
            updatedItem = { ...s, ...updates, id, updatedAt: now };
            return updatedItem;
          });
          return updatedItem;
        },
        actor !== 'user'
          ? {
              actor,
              action: 'update_schedule',
              summary: updates.completed !== undefined ? `일정 완료 상태 변경` : `일정 수정`,
            }
          : null
      );
    },
    [commitMutation]
  );

  const removeSchedule = useCallback(
    async (id, actor = 'user') => {
      return commitMutation(
        (draft, now) => {
          draft.schedules = draft.schedules.filter((s) => s.id !== id);
          draft.deletedIds[id] = now;
        },
        actor !== 'user' ? { actor, action: 'delete_schedule', summary: `일정 삭제 (${id})` } : null
      );
    },
    [commitMutation]
  );

  // ── Anniversary CRUD ────────────────────────────────────────────────────
  const createAnniversary = useCallback(
    async (input, actor = 'user') => {
      return commitMutation((draft, now) => {
        const item = {
          id: generateId(),
          month: Number(input.month),
          day: Number(input.day),
          content: input.content,
          updatedAt: now,
        };
        draft.anniversaries.push(item);
        return item;
      });
    },
    [commitMutation]
  );

  const removeAnniversary = useCallback(
    async (id) => {
      return commitMutation((draft, now) => {
        draft.anniversaries = draft.anniversaries.filter((a) => a.id !== id);
        draft.deletedIds[id] = now;
      });
    },
    [commitMutation]
  );

  // ── Memo CRUD ───────────────────────────────────────────────────────────
  const createMemo = useCallback(
    async (input, actor = 'user') => {
      return commitMutation(
        (draft, now) => {
          const item = {
            id: generateId(),
            title: input.title || '',
            content: input.content || '',
            category: input.category || '일반',
            tags: Array.isArray(input.tags) ? input.tags : [],
            pinned: Boolean(input.pinned),
            color: input.color || '#FFFFFF',
            checklist: Array.isArray(input.checklist) ? input.checklist : [],
            source: actor,
            createdAt: now,
            updatedAt: now,
          };
          draft.memos.unshift(item);
          return item;
        },
        actor !== 'user' ? { actor, action: 'create_memo', summary: input.title || input.content?.slice(0, 30) } : null
      );
    },
    [commitMutation]
  );

  const editMemo = useCallback(
    async (id, updates, actor = 'user') => {
      return commitMutation((draft, now) => {
        let updatedItem = null;
        draft.memos = draft.memos.map((m) => {
          if (m.id !== id) return m;
          updatedItem = { ...m, ...updates, id, updatedAt: now };
          return updatedItem;
        });
        return updatedItem;
      });
    },
    [commitMutation]
  );

  const removeMemo = useCallback(
    async (id) => {
      return commitMutation((draft, now) => {
        draft.memos = draft.memos.filter((m) => m.id !== id);
        draft.deletedIds[id] = now;
      });
    },
    [commitMutation]
  );

  // ── Weight CRUD ─────────────────────────────────────────────────────────
  const addWeight = useCallback(
    async (input, actor = 'user') => {
      return commitMutation(
        (draft, now) => {
          const item = {
            id: generateId(),
            date: input.date || today,
            time: input.time || dayjs().format('HH:mm'),
            weight: Math.round(Number(input.weight) * 10) / 10,
            bodyFat:
              input.bodyFat === '' || input.bodyFat == null
                ? null
                : Math.round(Number(input.bodyFat) * 10) / 10,
            memo: input.memo || '',
            source: actor,
            createdAt: now,
            updatedAt: now,
          };
          draft.weights.push(item);
          return item;
        },
        actor !== 'user' ? { actor, action: 'add_weight', summary: `[${input.date || today}] ${input.weight}kg` } : null
      );
    },
    [commitMutation, today]
  );

  const editWeight = useCallback(
    async (id, updates) => {
      return commitMutation((draft, now) => {
        draft.weights = draft.weights.map((w) =>
          w.id === id
            ? {
                ...w,
                ...updates,
                weight: updates.weight !== undefined ? Math.round(Number(updates.weight) * 10) / 10 : w.weight,
                bodyFat:
                  updates.bodyFat === '' || updates.bodyFat == null
                    ? null
                    : Math.round(Number(updates.bodyFat) * 10) / 10,
                updatedAt: now,
              }
            : w
        );
      });
    },
    [commitMutation]
  );

  const removeWeight = useCallback(
    async (id) => {
      return commitMutation((draft, now) => {
        draft.weights = draft.weights.filter((w) => w.id !== id);
        draft.deletedIds[id] = now;
      });
    },
    [commitMutation]
  );

  const updateWeightGoal = useCallback(
    async (goal) => {
      return commitMutation((draft) => {
        draft.weightGoal = {
          targetWeight:
            goal.targetWeight === '' || goal.targetWeight == null ? null : Number(goal.targetWeight),
          heightCm:
            goal.heightCm === '' || goal.heightCm == null ? null : Number(goal.heightCm),
          unit: goal.unit === 'lb' ? 'lb' : 'kg',
        };
      });
    },
    [commitMutation]
  );

  // Upsert weight by date (exact line_chart behavior: same date overwrites existing record)
  const upsertWeightByDate = useCallback(
    async (dateStr, weightKg, actor = 'user') => {
      const rounded = Math.round(Number(weightKg) * 10) / 10;
      return commitMutation((draft, now) => {
        const sameDateItems = draft.weights.filter((w) => w.date === dateStr);
        if (sameDateItems.length > 0) {
          const keepId = sameDateItems[sameDateItems.length - 1].id;
          // Remove any older duplicate records on the same date cleanly
          for (const extra of sameDateItems) {
            if (extra.id !== keepId) draft.deletedIds[extra.id] = now;
          }
          draft.weights = draft.weights
            .filter((w) => w.date !== dateStr || w.id === keepId)
            .map((w) => (w.id === keepId ? { ...w, weight: rounded, updatedAt: now } : w));
          return draft.weights.find((w) => w.id === keepId);
        }
        const created = {
          id: generateId(),
          date: dateStr,
          time: dayjs().format('HH:mm'),
          weight: rounded,
          bodyFat: null,
          memo: '',
          source: actor,
          createdAt: now,
          updatedAt: now,
        };
        draft.weights.push(created);
        return created;
      });
    },
    [commitMutation]
  );

  const removeWeightByDate = useCallback(
    async (dateStr) => {
      return commitMutation((draft, now) => {
        for (const w of draft.weights) {
          if (w.date === dateStr) draft.deletedIds[w.id] = now;
        }
        draft.weights = draft.weights.filter((w) => w.date !== dateStr);
      });
    },
    [commitMutation]
  );

  const importWeightEntriesMap = useCallback(
    async (entriesMap) => {
      return commitMutation((draft, now) => {
        let importedCount = 0;
        for (const [dateStr, kgVal] of Object.entries(entriesMap || {})) {
          const rounded = Math.round(Number(kgVal) * 10) / 10;
          if (!Number.isFinite(rounded)) continue;
          const existing = draft.weights.find((w) => w.date === dateStr);
          if (existing) {
            existing.weight = rounded;
            existing.updatedAt = now;
          } else {
            draft.weights.push({
              id: generateId(),
              date: dateStr,
              time: '08:00',
              weight: rounded,
              bodyFat: null,
              memo: '',
              source: 'user',
              createdAt: now,
              updatedAt: now,
            });
          }
          importedCount += 1;
        }
        return importedCount;
      });
    },
    [commitMutation]
  );

  const clearAllWeights = useCallback(
    async () => {
      return commitMutation((draft, now) => {
        for (const w of draft.weights) {
          draft.deletedIds[w.id] = now;
        }
        draft.weights = [];
        draft.weightGoal = { targetWeight: null, heightCm: null, unit: 'kg' };
      });
    },
    [commitMutation]
  );

  // ── Import (100% compatible with scheduleapp merge/replace) ─────────────
  const importData = useCallback(
    async (parsed, mode = 'merge') => {
      const now = new Date().toISOString();
      const impSched = parsed.schedules || [];
      const impAnniv = parsed.anniversaries || [];
      const impMemos = parsed.memos || [];
      const impWeights = parsed.weights || [];

      if (mode === 'replace') {
        const replacedDeleted = { ...(dataRef.current.deletedIds || {}) };
        for (const s of dataRef.current.schedules) replacedDeleted[s.id] = now;
        for (const a of dataRef.current.anniversaries) replacedDeleted[a.id] = now;
        if (impMemos.length > 0) {
          for (const m of dataRef.current.memos) replacedDeleted[m.id] = now;
        }
        if (impWeights.length > 0) {
          for (const w of dataRef.current.weights) replacedDeleted[w.id] = now;
        }

        const next = normalizeData({
          version: 1,
          exportedAt: now,
          updatedAt: now,
          schedules: impSched.map((s) => ({ ...s, id: generateId(), createdAt: now, updatedAt: now })),
          anniversaries: impAnniv.map((a) => ({ ...a, id: generateId(), updatedAt: now })),
          memos: impMemos.length > 0
            ? impMemos.map((m) => ({ ...m, id: generateId(), createdAt: now, updatedAt: now }))
            : dataRef.current.memos,
          weights: impWeights.length > 0
            ? impWeights.map((w) => ({ ...w, id: generateId(), createdAt: now, updatedAt: now }))
            : dataRef.current.weights,
          weightGoal: parsed.weightGoal || dataRef.current.weightGoal,
          deletedIds: replacedDeleted,
          aiLogs: dataRef.current.aiLogs,
        });
        saveLocalData(next);
        setData(next);
        await syncToRemote(next, true);
        showToast(`덮어쓰기 완료: 일정 ${impSched.length}건, 기념일 ${impAnniv.length}건`, 'success');
        return;
      }

      // Merge mode (dedup by date+memo / month+day+content just like scheduleapp!)
      const existing = dataRef.current;
      const toAddSched = impSched
        .filter((s) => !existing.schedules.some((e) => e.date === s.date && e.memo === s.memo))
        .map((s) => ({ ...s, id: generateId(), createdAt: now, updatedAt: now }));

      const toAddAnniv = impAnniv
        .filter((a) => !existing.anniversaries.some((e) => e.month === a.month && e.day === a.day && e.content === a.content))
        .map((a) => ({ ...a, id: generateId(), updatedAt: now }));

      const toAddMemos = impMemos
        .filter((m) => !existing.memos.some((e) => e.title === m.title && e.content === m.content))
        .map((m) => ({ ...m, id: generateId(), createdAt: now, updatedAt: now }));

      const toAddWeights = impWeights
        .filter((w) => !existing.weights.some((e) => e.date === w.date && e.time === w.time && Number(e.weight) === Number(w.weight)))
        .map((w) => ({ ...w, id: generateId(), createdAt: now, updatedAt: now }));

      const next = normalizeData({
        ...existing,
        updatedAt: now,
        schedules: [...existing.schedules, ...toAddSched],
        anniversaries: [...existing.anniversaries, ...toAddAnniv],
        memos: [...toAddMemos, ...existing.memos],
        weights: [...existing.weights, ...toAddWeights],
        weightGoal: parsed.weightGoal || existing.weightGoal,
      });
      saveLocalData(next);
      setData(next);
      await syncToRemote(next, false);
      showToast(
        `병합 완료: 일정 +${toAddSched.length}, 기념일 +${toAddAnniv.length}${
          toAddMemos.length ? `, 메모 +${toAddMemos.length}` : ''
        }${toAddWeights.length ? `, 체중 +${toAddWeights.length}` : ''}`,
        'success'
      );
    },
    [syncToRemote, showToast]
  );

  // ── Manual Gist Sync (works via local server OR directly from browser) ──
  const syncGistNow = useCallback(
    async (overrideCfg = null) => {
      const cfg = overrideCfg || {
        token: settingsRef.current.gistToken,
        gistId: settingsRef.current.gistId,
        filename: settingsRef.current.gistFilename || 'my_life_data.json',
      };

      if (serverOnline) {
        const res = await fetch(`${apiBase()}/api/gist/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            direction: 'sync',
            token: cfg.token || undefined,
            gistId: cfg.gistId,
            filename: cfg.filename || 'my_life_data.json',
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error(json.error || 'Gist 동기화 실패');
        const normalized = normalizeData(json.data);
        saveLocalData(normalized);
        setData(normalized);
        if (json.gistId) updateSettings({ gistId: json.gistId });
        setLastSyncedAt(new Date().toISOString());
        showToast('GitHub Gist 동기화 완료!', 'success');
        return json;
      }

      const res = await syncBrowserWithGist(cfg, dataRef.current);
      saveLocalData(res.data);
      setData(res.data);
      if (res.gistId) updateSettings({ gistId: res.gistId });
      setLastSyncedAt(new Date().toISOString());
      showToast('브라우저에서 GitHub Gist 동기화 완료!', 'success');
      return res;
    },
    [serverOnline, apiBase, updateSettings, showToast]
  );

  // ── Query helpers (preserving scheduleapp API) ──────────────────────────
  const getSchedulesForDate = useCallback(
    (date) => data.schedules.filter((s) => s.date === date),
    [data.schedules]
  );

  const getAnniversariesForDate = useCallback(
    (date) => {
      const d = dayjs(date);
      const month = d.month() + 1;
      const day = d.date();
      return data.anniversaries.filter((a) => a.month === month && a.day === day);
    },
    [data.anniversaries]
  );

  const getDatesWithSchedule = useCallback(
    (year, month) => {
      const set = new Set();
      data.schedules.forEach((s) => {
        const d = dayjs(s.date);
        if (d.year() === year && d.month() + 1 === month) set.add(d.date());
      });
      return set;
    },
    [data.schedules]
  );

  const searchSchedules = useCallback(
    ({ fromDate, toDate, keyword }) =>
      data.schedules
        .filter((s) => {
          const inRange = (!fromDate || s.date >= fromDate) && (!toDate || s.date <= toDate);
          const matchKeyword = !keyword || s.memo?.toLowerCase().includes(keyword.toLowerCase());
          return inRange && matchKeyword;
        })
        .sort((a, b) => a.date.localeCompare(b.date)),
    [data.schedules]
  );

  const searchAnniversaries = useCallback(
    ({ fromDate, toDate, keyword }) => {
      const fy = fromDate ? dayjs(fromDate).year() : dayjs().year();
      const ty = toDate ? dayjs(toDate).year() : fy;
      const kw = keyword?.toLowerCase();
      const results = [];
      data.anniversaries.forEach((a) => {
        if (kw && !a.content?.toLowerCase().includes(kw)) return;
        for (let y = fy; y <= ty; y++) {
          const occ = dayjs(`${y}-${String(a.month).padStart(2, '0')}-${String(a.day).padStart(2, '0')}`);
          if (!occ.isValid()) continue;
          const dateStr = occ.format('YYYY-MM-DD');
          if ((!fromDate || dateStr >= fromDate) && (!toDate || dateStr <= toDate)) {
            results.push({ ...a, date: dateStr, isAnniversary: true });
          }
        }
      });
      return results;
    },
    [data.anniversaries]
  );

  const searchAll = useCallback(
    (params) => {
      const sched = searchSchedules(params).map((s) => ({ ...s, kind: 'schedule' }));
      const anniv = searchAnniversaries(params).map((a) => ({ ...a, kind: 'anniversary' }));
      return [...sched, ...anniv].sort((a, b) => a.date.localeCompare(b.date));
    },
    [searchSchedules, searchAnniversaries]
  );

  return (
    <AppContext.Provider
      value={{
        data,
        schedules: data.schedules,
        anniversaries: data.anniversaries,
        memos: data.memos,
        weights: data.weights,
        weightGoal: data.weightGoal,
        aiLogs: data.aiLogs,
        selectedDate,
        setSelectedDate,
        currentMonth,
        setCurrentMonth,
        today,
        settings,
        updateSettings,
        serverOnline,
        syncStatus,
        lastSyncedAt,
        pullFromServer,
        syncGistNow,
        ringingAlarm,
        alarmQueueCount: alarmQueue.length,
        dismissAlarm,
        toast,
        showToast,
        aiMessages,
        setAiMessages,
        createSchedule,
        editSchedule,
        removeSchedule,
        createAnniversary,
        removeAnniversary,
        createMemo,
        editMemo,
        removeMemo,
        addWeight,
        editWeight,
        removeWeight,
        updateWeightGoal,
        upsertWeightByDate,
        removeWeightByDate,
        importWeightEntriesMap,
        clearAllWeights,
        importData,
        getSchedulesForDate,
        getAnniversariesForDate,
        getDatesWithSchedule,
        searchSchedules,
        searchAnniversaries,
        searchAll,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
};
