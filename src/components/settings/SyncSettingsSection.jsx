import React, { useState, useEffect } from 'react';
import dayjs from 'dayjs';
import { useApp } from '../../context/AppContext';
import { requestWebNotificationPermission } from '../../utils/webAlarms';

const MCP_SNIPPET = `{
  "mcpServers": {
    "my-life": {
      "command": "node",
      "args": ["D:/AI_Antigravity/my_life/mcp-server/index.js"],
      "env": {
        "MY_LIFE_DATA_PATH": "D:/AI_Antigravity/my_life/data/my_life_data.json"
      }
    }
  }
}`;

export default function SyncSettingsSection() {
  const {
    settings,
    updateSettings,
    serverOnline,
    syncStatus,
    lastSyncedAt,
    pullFromServer,
    syncGistNow,
    showToast,
  } = useApp();

  const [serverUrl, setServerUrl] = useState(settings.serverUrl || '');
  const [gistToken, setGistToken] = useState(settings.gistToken || '');
  const [gistId, setGistId] = useState(settings.gistId || '');
  const [gistAutoSync, setGistAutoSync] = useState(Boolean(settings.gistAutoSync));
  const [geminiApiKey, setGeminiApiKey] = useState(settings.geminiApiKey || '');
  const [geminiModel, setGeminiModel] = useState(settings.geminiModel || 'gemini-2.5-flash');
  const [syncingGist, setSyncingGist] = useState(false);
  const [serverGistInfo, setServerGistInfo] = useState(null);
  const [notifPerm, setNotifPerm] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    setGistId(settings.gistId || '');
  }, [settings.gistId]);

  useEffect(() => {
    if (!serverOnline) return;
    const base = (settings.serverUrl || '').trim().replace(/\/$/, '');
    fetch(`${base}/api/gist/config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (info) setServerGistInfo(info);
      })
      .catch(() => {});
  }, [serverOnline, settings.serverUrl]);

  const handleSaveServerUrl = () => {
    updateSettings({ serverUrl: serverUrl.trim() });
    showToast('서버 주소를 저장했습니다. 동기화를 재시도합니다.', 'success');
    setTimeout(() => pullFromServer(false), 150);
  };

  const handleSaveGist = async () => {
    updateSettings({
      gistToken: gistToken.trim(),
      gistId: gistId.trim(),
      gistAutoSync,
    });

    if (serverOnline) {
      const base = (settings.serverUrl || '').trim().replace(/\/$/, '');
      try {
        const res = await fetch(`${base}/api/gist/config`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            enabled: Boolean(gistToken.trim() || serverGistInfo?.hasToken),
            token: gistToken.trim() || undefined,
            gistId: gistId.trim(),
            autoPush: gistAutoSync,
          }),
        });
        if (res.ok) setServerGistInfo(await res.json());
      } catch {}
    }

    showToast('GitHub Gist 동기화 설정을 저장했습니다.', 'success');
  };

  const handleClearGistToken = async () => {
    setGistToken('');
    setGistAutoSync(false);
    updateSettings({ gistToken: '', gistAutoSync: false });
    if (serverOnline) {
      const base = (settings.serverUrl || '').trim().replace(/\/$/, '');
      try {
        const res = await fetch(`${base}/api/gist/config`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: false, clearToken: true, autoPush: false }),
        });
        if (res.ok) setServerGistInfo(await res.json());
      } catch {}
    }
    showToast('Gist 토큰을 삭제했습니다.', 'info');
  };

  const handleRunGistSync = async () => {
    setSyncingGist(true);
    try {
      await handleSaveGist();
      const res = await syncGistNow({
        token: gistToken.trim(),
        gistId: gistId.trim(),
        filename: 'my_life_data.json',
      });
      if (res?.gistId) setGistId(res.gistId);
    } catch (err) {
      showToast(err.message || 'Gist 동기화 실패', 'error');
    } finally {
      setSyncingGist(false);
    }
  };

  const handleSaveGemini = () => {
    updateSettings({
      geminiApiKey: geminiApiKey.trim(),
      geminiModel,
    });
    showToast(
      geminiApiKey.trim()
        ? 'Gemini API 키가 브라우저에 안전하게 저장되었습니다.'
        : 'API 키를 비워 무료 로컬 명령 모드로 전환했습니다.',
      'success'
    );
  };

  const handleCopy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} 복사 완료`, 'success');
    } catch {
      showToast('클립보드 복사 실패 — 직접 드래그해 복사해 주세요.', 'warn');
    }
  };

  const handleClearPwaCache = async () => {
    if (!window.confirm('PWA 캐시를 초기화하고 최신 버전으로 새로고침할까요? (저장된 데이터는 유지됩니다)')) {
      return;
    }
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      window.location.reload();
    } catch (err) {
      showToast(`캐시 초기화 오류: ${err.message}`, 'error');
    }
  };

  return (
    <div className="module-stack">
      {/* PWA Guideline Notice */}
      <section className="card warning-card">
        <div className="warning-title">📱 PWA 설치 및 업데이트 필수 안내</div>
        <p className="warning-body">
          <strong>캐시가 꼬일 수 있으니 꼭 기존 앱을 완전히 삭제하고 설치하셔야 합니다.</strong>
          <br />
          업데이트 후 화면이 예전 상태로 보이면 아래 [PWA 캐시 초기화] 버튼을 누르거나 기존 홈화면 앱을 삭제 후 재설치하세요.
        </p>
        <div className="btn-group mt-8">
          <button type="button" className="btn btn-outline btn-sm" onClick={handleClearPwaCache}>
            🔄 PWA 캐시 초기화
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={async () => {
              const perm = await requestWebNotificationPermission();
              setNotifPerm(perm);
              showToast(`브라우저 알림 권한: ${perm}`, 'info');
            }}
          >
            🔔 알림 권한 ({notifPerm})
          </button>
        </div>
      </section>

      {/* Local Server Status */}
      <section className="card">
        <div className="card-top-row mb-8">
          <div>
            <h2 className="module-title">🔗 로컬 동기화 서버 (실시간 SSE)</h2>
            <p className="module-sub">
              상태: <strong className={serverOnline ? 'text-green' : 'text-orange'}>{syncStatus}</strong>
              {lastSyncedAt && ` · 최근 ${dayjs(lastSyncedAt).format('HH:mm:ss')}`}
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => pullFromServer(false)}>
            지금 동기화
          </button>
        </div>

        <label className="small-label">
          로컬 서버 주소 (같은 주소에서 접속 시 비워두세요. 예: http://192.168.0.10:3001)
        </label>
        <div className="inline-group mt-6">
          <input
            type="url"
            className="input flex-1"
            placeholder="비워두면 현재 접속 주소 자동 사용"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
          />
          <button type="button" className="btn btn-outline btn-sm" onClick={handleSaveServerUrl}>
            적용
          </button>
        </div>
      </section>

      {/* GitHub Gist Free Cloud Sync */}
      <section className="card">
        <h3 className="section-subtitle mb-6">☁️ GitHub Gist 무료 클라우드 동기화 (선택)</h3>
        <p className="hint-text left mb-10">
          집 밖(LTE/5G)에서도 스마트폰과 PC/AI 에이전트가 일정을 공유하려면 무료 GitHub 계정의 Personal Access Token(<code>gist</code> 권한만 체크)을 입력하세요. 비공개(Secret) Gist로 저장됩니다. (비용 0원)
        </p>

        <div className="form-stack">
          <div>
            <label className="small-label">
              GitHub Personal Access Token {serverGistInfo?.hasToken && '(서버에 저장됨)'}
            </label>
            <input
              type="password"
              className="input"
              placeholder="ghp_... 또는 github_pat_..."
              value={gistToken}
              onChange={(e) => setGistToken(e.target.value)}
            />
          </div>

          <div>
            <label className="small-label">Gist ID (비워두면 첫 동기화 시 비공개 Gist 자동 생성)</label>
            <input
              type="text"
              className="input"
              placeholder="자동 생성 또는 기존 Gist ID 붙여넣기"
              value={gistId}
              onChange={(e) => setGistId(e.target.value)}
            />
          </div>

          <label className="pin-toggle">
            <input
              type="checkbox"
              checked={gistAutoSync}
              onChange={(e) => setGistAutoSync(e.target.checked)}
            />
            <span>변경 시 자동 Gist 동기화 사용</span>
          </label>

          <div className="btn-group">
            <button type="button" className="btn btn-outline btn-sm" onClick={handleSaveGist}>
              설정 저장
            </button>
            {(gistToken.trim() || serverGistInfo?.hasToken) && (
              <button
                type="button"
                className="btn btn-outline-danger btn-sm"
                onClick={handleClearGistToken}
              >
                토큰 삭제
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm flex-1"
              disabled={syncingGist}
              onClick={handleRunGistSync}
            >
              {syncingGist ? '동기화 중...' : '☁️ 지금 양방향 동기화'}
            </button>
          </div>
        </div>
      </section>

      {/* Gemini API Key (Optional) */}
      <section className="card">
        <h3 className="section-subtitle mb-6">✨ 앱 내 Gemini AI 비서 키 (선택 사항)</h3>
        <p className="hint-text left mb-10">
          키 없이도 <strong>무료 로컬 명령 모드</strong>가 작동합니다. 자연어 대화·일정 분석까지 원하시면 Google AI Studio에서 발급한 본인 무료 API 키를 입력하세요. (키는 이 브라우저에만 저장됩니다. 무료 티어 한도 내 무료, 유료 결제 등록 시에만 비용 발생)
        </p>
        <div className="form-stack">
          <div>
            <label className="small-label">Gemini API Key</label>
            <input
              type="password"
              className="input"
              placeholder="AIza... (비워두면 무료 로컬 모드)"
              value={geminiApiKey}
              onChange={(e) => setGeminiApiKey(e.target.value)}
            />
          </div>
          <div>
            <label className="small-label">모델 선택</label>
            <select
              className="select"
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
            >
              <option value="gemini-2.5-flash">gemini-2.5-flash (권장 · 무료 티어)</option>
              <option value="gemini-2.0-flash">gemini-2.0-flash</option>
              <option value="gemini-1.5-flash">gemini-1.5-flash</option>
            </select>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveGemini}>
            AI 설정 저장
          </button>
        </div>
      </section>

      {/* External AI Agent MCP & CLI Guide */}
      <section className="card">
        <div className="card-top-row mb-8">
          <h3 className="section-subtitle">🧠 외부 AI 에이전트 연동 (Antigravity / Claude / MCP)</h3>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => handleCopy(MCP_SNIPPET, 'MCP 설정 JSON')}
          >
            📋 설정 복사
          </button>
        </div>
        <p className="hint-text left mb-8">
          아래 MCP 설정을 AI 에이전트(Antigravity, Claude Desktop, Claude Code 등)에 등록하면 AI가 직접 일정을 조회·추가·완료 체크하고 메모와 체중까지 함께 관리합니다.
        </p>
        <pre className="code-block">{MCP_SNIPPET}</pre>

        <div className="hint-text left mt-8">
          • 공용 JSON 파일: <code>D:\AI_Antigravity\my_life\data\my_life_data.json</code>
          <br />
          • CLI 명령 예시: <code>node scripts/ai-cli.js briefing</code>
          <br />
          • REST API: <code>GET/POST http://localhost:3001/api/schedules</code>
        </div>
      </section>
    </div>
  );
}
