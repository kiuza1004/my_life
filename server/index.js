import express from 'express';
import cors from 'cors';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DATA_PATH,
  loadData,
  saveData,
  loadSyncConfig,
  saveSyncConfig,
  mergeDatasets,
  createScheduleRecord,
  updateScheduleRecord,
  deleteScheduleRecord,
  createAnniversaryRecord,
  deleteAnniversaryRecord,
  createMemoRecord,
  updateMemoRecord,
  deleteMemoRecord,
  addWeightRecord,
  updateWeightRecord,
  deleteWeightRecord,
  updateWeightGoalRecord,
  buildBriefing,
  appendAiLog,
} from './store.js';
import { pullFromGist, pushToGist, syncWithGist } from './gistSync.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: '15mb' }));

// Optional API token guard when MY_LIFE_API_TOKEN is configured (for shared/public Wi-Fi)
const API_TOKEN = (process.env.MY_LIFE_API_TOKEN || '').trim();
if (API_TOKEN) {
  app.use('/api', (req, res, next) => {
    if (req.path === '/health') return next();
    const header = req.headers.authorization?.replace(/^Bearer\s+/i, '') || req.headers['x-api-token'];
    if (header !== API_TOKEN) {
      return res.status(401).json({ error: '인증 토큰이 유효하지 않습니다.' });
    }
    return next();
  });
}

// ── SSE real-time client registry ─────────────────────────────────────────
const sseClients = new Set();
let lastInternalWriteMs = 0;

const broadcastUpdate = (reason = 'updated') => {
  const payload = JSON.stringify({
    type: 'data-updated',
    reason,
    timestamp: new Date().toISOString(),
  });
  for (const res of sseClients) {
    try {
      res.write(`event: data-updated\ndata: ${payload}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
};

let autoPushTimer = null;
const scheduleAutoGistPush = () => {
  const cfg = loadSyncConfig();
  if (!cfg.gist.enabled || !cfg.gist.token || !cfg.gist.autoPush) return;
  if (autoPushTimer) clearTimeout(autoPushTimer);
  autoPushTimer = setTimeout(async () => {
    try {
      const current = loadData();
      const result = await pushToGist(cfg.gist, current);
      if (result.gistId && result.gistId !== cfg.gist.gistId) {
        saveSyncConfig({ gist: { gistId: result.gistId } });
      }
      console.log(`[gist] auto-pushed to ${result.gistId}`);
    } catch (err) {
      console.warn('[gist] auto-push failed:', err.message);
    }
  }, 2000);
};

const notifyMutated = (reason = 'api') => {
  lastInternalWriteMs = Date.now();
  broadcastUpdate(reason);
  scheduleAutoGistPush();
};

// Watch data/my_life_data.json so external AI agents (MCP/CLI/direct edit) push live SSE updates
let watchDebounce = null;
const startFileWatcher = () => {
  loadData(); // ensure file exists
  const dir = path.dirname(DATA_PATH);
  const targetName = path.basename(DATA_PATH);
  try {
    const watcher = fs.watch(dir, (eventType, filename) => {
      if (!filename || filename !== targetName) return;
      if (Date.now() - lastInternalWriteMs < 400) return;
      if (watchDebounce) clearTimeout(watchDebounce);
      watchDebounce = setTimeout(() => {
        console.log('[watch] external change detected in', targetName);
        broadcastUpdate('external-ai-file');
        scheduleAutoGistPush();
      }, 250);
    });
    return watcher;
  } catch (err) {
    console.warn('[watch] file watcher unavailable:', err.message);
    return null;
  }
};

// ── Health & SSE ──────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  const data = loadData();
  const cfg = loadSyncConfig();
  res.json({
    ok: true,
    dataPath: DATA_PATH,
    updatedAt: data.updatedAt,
    counts: {
      schedules: data.schedules.length,
      anniversaries: data.anniversaries.length,
      memos: data.memos.length,
      weights: data.weights.length,
    },
    gistEnabled: Boolean(cfg.gist.enabled && cfg.gist.token),
    sseClients: sseClients.size,
  });
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try { res.write(': ping\n\n'); } catch { clearInterval(heartbeat); }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

// ── Unified Data Sync ─────────────────────────────────────────────────────
app.get('/api/data', (req, res) => {
  res.json(loadData());
});

app.put('/api/data', (req, res) => {
  try {
    const mode = req.query.mode === 'replace' ? 'replace' : 'merge';
    const current = loadData();
    const next = mode === 'replace' ? req.body : mergeDatasets(current, req.body);
    const saved = saveData(next);
    notifyMutated('sync');
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── Briefing & AI Logs ────────────────────────────────────────────────────
app.get('/api/briefing', (req, res) => {
  const data = loadData();
  const date = req.query.date ? String(req.query.date) : undefined;
  const days = req.query.days ? Math.min(90, Math.max(1, Number(req.query.days))) : 7;
  res.json(buildBriefing(data, date, days));
});

app.get('/api/ai-logs', (req, res) => {
  const data = loadData();
  res.json(data.aiLogs || []);
});

app.post('/api/ai-logs', (req, res) => {
  const { actor = 'gemini-ai', action = 'note', summary = '' } = req.body || {};
  const data = loadData();
  const entry = appendAiLog(data, actor, action, summary);
  saveData(data);
  notifyMutated('ai-log');
  res.status(201).json(entry);
});

// ── Schedules CRUD ────────────────────────────────────────────────────────
app.get('/api/schedules', (req, res) => {
  const data = loadData();
  const { date, from, to, keyword, completed } = req.query;
  let items = data.schedules;
  if (date) items = items.filter((s) => s.date === String(date));
  if (from) items = items.filter((s) => s.date >= String(from));
  if (to) items = items.filter((s) => s.date <= String(to));
  if (keyword) {
    const kw = String(keyword).toLowerCase();
    items = items.filter((s) => s.memo.toLowerCase().includes(kw));
  }
  if (completed === 'true' || completed === 'false') {
    const flag = completed === 'true';
    items = items.filter((s) => Boolean(s.completed) === flag);
  }
  items = [...items].sort((a, b) => a.date.localeCompare(b.date));
  res.json(items);
});

app.post('/api/schedules', (req, res) => {
  try {
    const { date, memo } = req.body || {};
    if (!date || !memo) return res.status(400).json({ error: 'date와 memo는 필수입니다.' });
    const actor = req.headers['x-actor'] || req.body.source || 'user';
    const created = createScheduleRecord(req.body, String(actor));
    notifyMutated('schedule-create');
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/schedules/:id', (req, res) => {
  const actor = req.headers['x-actor'] || req.body?.source || 'user';
  const updated = updateScheduleRecord(req.params.id, req.body || {}, String(actor));
  if (!updated) return res.status(404).json({ error: '일정을 찾을 수 없습니다.' });
  notifyMutated('schedule-update');
  res.json(updated);
});

app.delete('/api/schedules/:id', (req, res) => {
  const actor = req.headers['x-actor'] || 'user';
  const ok = deleteScheduleRecord(req.params.id, String(actor));
  if (!ok) return res.status(404).json({ error: '일정을 찾을 수 없습니다.' });
  notifyMutated('schedule-delete');
  res.json({ deleted: true, id: req.params.id });
});

// ── Anniversaries CRUD ────────────────────────────────────────────────────
app.get('/api/anniversaries', (req, res) => {
  const data = loadData();
  res.json([...data.anniversaries].sort((a, b) => a.month - b.month || a.day - b.day));
});

app.post('/api/anniversaries', (req, res) => {
  const { month, day, content } = req.body || {};
  if (!month || !day || !content) {
    return res.status(400).json({ error: 'month, day, content는 필수입니다.' });
  }
  const actor = req.headers['x-actor'] || 'user';
  const created = createAnniversaryRecord(req.body, String(actor));
  notifyMutated('anniversary-create');
  res.status(201).json(created);
});

app.delete('/api/anniversaries/:id', (req, res) => {
  const actor = req.headers['x-actor'] || 'user';
  const ok = deleteAnniversaryRecord(req.params.id, String(actor));
  if (!ok) return res.status(404).json({ error: '기념일을 찾을 수 없습니다.' });
  notifyMutated('anniversary-delete');
  res.json({ deleted: true, id: req.params.id });
});

// ── Memos CRUD ────────────────────────────────────────────────────────────
app.get('/api/memos', (req, res) => {
  const data = loadData();
  const { keyword, category, pinned } = req.query;
  let items = data.memos;
  if (category && category !== '전체') {
    items = items.filter((m) => m.category === String(category));
  }
  if (pinned === 'true') items = items.filter((m) => m.pinned);
  if (keyword) {
    const kw = String(keyword).toLowerCase();
    items = items.filter(
      (m) =>
        m.title.toLowerCase().includes(kw) ||
        m.content.toLowerCase().includes(kw) ||
        (m.tags || []).some((t) => t.toLowerCase().includes(kw))
    );
  }
  res.json(items);
});

app.post('/api/memos', (req, res) => {
  const { title, content, checklist } = req.body || {};
  if (!title && !content && !(Array.isArray(checklist) && checklist.length)) {
    return res.status(400).json({ error: '제목, 내용 또는 체크리스트 중 하나를 입력하세요.' });
  }
  const actor = req.headers['x-actor'] || req.body.source || 'user';
  const created = createMemoRecord(req.body, String(actor));
  notifyMutated('memo-create');
  res.status(201).json(created);
});

app.patch('/api/memos/:id', (req, res) => {
  const actor = req.headers['x-actor'] || req.body?.source || 'user';
  const updated = updateMemoRecord(req.params.id, req.body || {}, String(actor));
  if (!updated) return res.status(404).json({ error: '메모를 찾을 수 없습니다.' });
  notifyMutated('memo-update');
  res.json(updated);
});

app.delete('/api/memos/:id', (req, res) => {
  const actor = req.headers['x-actor'] || 'user';
  const ok = deleteMemoRecord(req.params.id, String(actor));
  if (!ok) return res.status(404).json({ error: '메모를 찾을 수 없습니다.' });
  notifyMutated('memo-delete');
  res.json({ deleted: true, id: req.params.id });
});

// ── Weights CRUD ──────────────────────────────────────────────────────────
app.get('/api/weights', (req, res) => {
  const data = loadData();
  const { from, to } = req.query;
  let items = data.weights;
  if (from) items = items.filter((w) => w.date >= String(from));
  if (to) items = items.filter((w) => w.date <= String(to));
  items = [...items].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  res.json({ weights: items, weightGoal: data.weightGoal });
});

app.post('/api/weights', (req, res) => {
  const { weight } = req.body || {};
  if (!Number.isFinite(Number(weight)) || Number(weight) <= 0) {
    return res.status(400).json({ error: '유효한 체중(kg)을 입력하세요.' });
  }
  const actor = req.headers['x-actor'] || req.body.source || 'user';
  const created = addWeightRecord(req.body, String(actor));
  notifyMutated('weight-create');
  res.status(201).json(created);
});

app.patch('/api/weights/:id', (req, res) => {
  const actor = req.headers['x-actor'] || req.body?.source || 'user';
  const updated = updateWeightRecord(req.params.id, req.body || {}, String(actor));
  if (!updated) return res.status(404).json({ error: '체중 기록을 찾을 수 없습니다.' });
  notifyMutated('weight-update');
  res.json(updated);
});

app.delete('/api/weights/:id', (req, res) => {
  const actor = req.headers['x-actor'] || 'user';
  const ok = deleteWeightRecord(req.params.id, String(actor));
  if (!ok) return res.status(404).json({ error: '체중 기록을 찾을 수 없습니다.' });
  notifyMutated('weight-delete');
  res.json({ deleted: true, id: req.params.id });
});

app.put('/api/weight-goal', (req, res) => {
  const actor = req.headers['x-actor'] || 'user';
  const goal = updateWeightGoalRecord(req.body || {}, String(actor));
  notifyMutated('weight-goal');
  res.json(goal);
});

// ── GitHub Gist Cloud Sync (Optional, Free) ───────────────────────────────
app.get('/api/gist/config', (req, res) => {
  const cfg = loadSyncConfig();
  res.json({
    enabled: cfg.gist.enabled,
    hasToken: Boolean(cfg.gist.token),
    gistId: cfg.gist.gistId,
    filename: cfg.gist.filename,
    autoPush: cfg.gist.autoPush,
  });
});

app.put('/api/gist/config', (req, res) => {
  const current = loadSyncConfig();
  const body = req.body || {};
  const nextGist = {
    enabled: body.enabled !== undefined ? Boolean(body.enabled) : current.gist.enabled,
    token: body.token !== undefined && body.token !== '' ? String(body.token).trim() : (body.clearToken ? '' : current.gist.token),
    gistId: body.gistId !== undefined ? String(body.gistId).trim() : current.gist.gistId,
    filename: body.filename ? String(body.filename).trim() : current.gist.filename,
    autoPush: body.autoPush !== undefined ? Boolean(body.autoPush) : current.gist.autoPush,
  };
  const saved = saveSyncConfig({ gist: nextGist });
  res.json({
    enabled: saved.gist.enabled,
    hasToken: Boolean(saved.gist.token),
    gistId: saved.gist.gistId,
    filename: saved.gist.filename,
    autoPush: saved.gist.autoPush,
  });
});

app.post('/api/gist/sync', async (req, res) => {
  try {
    const cfg = loadSyncConfig();
    const direction = req.body?.direction || 'sync'; // sync | push | pull
    const runtimeCfg = {
      ...cfg.gist,
      token: req.body?.token || cfg.gist.token,
      gistId: req.body?.gistId !== undefined ? req.body.gistId : cfg.gist.gistId,
      filename: req.body?.filename || cfg.gist.filename,
    };
    const localData = loadData();

    if (direction === 'push') {
      const result = await pushToGist(runtimeCfg, localData);
      if (result.gistId && result.gistId !== cfg.gist.gistId) {
        saveSyncConfig({ gist: { gistId: result.gistId } });
      }
      return res.json({ ok: true, direction: 'push', ...result });
    }

    if (direction === 'pull') {
      const result = await pullFromGist(runtimeCfg);
      const merged = mergeDatasets(localData, result.data);
      const saved = saveData(merged);
      notifyMutated('gist-pull');
      return res.json({ ok: true, direction: 'pull', gistId: result.gistId, data: saved });
    }

    const result = await syncWithGist(runtimeCfg, localData);
    const saved = saveData(result.data);
    if (result.gistId && result.gistId !== cfg.gist.gistId) {
      saveSyncConfig({ gist: { gistId: result.gistId } });
    }
    notifyMutated('gist-sync');
    res.json({ ok: true, direction: 'sync', mode: result.mode, gistId: result.gistId, htmlUrl: result.htmlUrl, data: saved });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ── Serve built PWA static assets in production ───────────────────────────
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const getLanAddresses = () => {
  const nets = os.networkInterfaces();
  const addrs = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        addrs.push(net.address);
      }
    }
  }
  return addrs;
};

const PORT = Number(process.env.PORT) || loadSyncConfig().server.port || 3001;

export const startServer = (port = PORT) => {
  const watcher = startFileWatcher();
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`\n==================================================`);
    console.log(`  마이 라이프 로컬 동기화 서버 실행 중`);
    console.log(`  PC 접속:  http://localhost:${port}`);
    for (const ip of getLanAddresses()) {
      console.log(`  폰 접속:  http://${ip}:${port}  (같은 Wi-Fi)`);
    }
    console.log(`  데이터:   ${DATA_PATH}`);
    console.log(`==================================================\n`);
  });
  server.on('close', () => {
    if (watchDebounce) clearTimeout(watchDebounce);
    if (autoPushTimer) clearTimeout(autoPushTimer);
    try { watcher?.close(); } catch {}
  });
  return server;
};

// Auto-start when invoked directly
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  startServer();
}

export default app;
