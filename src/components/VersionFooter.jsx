import React, { useState } from 'react';
import { APP_VERSION, BUILD_TIME, VERSION_HISTORY } from '../version';

export default function VersionFooter() {
  const [expanded, setExpanded] = useState(false);

  const handleForceRefresh = async () => {
    if (!window.confirm('PWA 캐시를 비우고 최신 버전으로 새로고침하시겠습니까? (저장된 데이터는 유지됩니다)')) {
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
    } catch {
      window.location.reload();
    }
  };

  return (
    <footer className="version-footer" aria-label="버전관리">
      <div className="version-footer-inner">
        <div className="version-bar">
          <div className="version-meta">
            <span className="version-label">버전관리</span>
            <span className="version-tag">v{APP_VERSION}</span>
            {BUILD_TIME && <span className="version-build">빌드 {BUILD_TIME}</span>}
          </div>
          <button
            type="button"
            className="version-toggle-btn"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? '이력 닫기 ▲' : `변경 이력 (${VERSION_HISTORY.length}) ▼`}
          </button>
        </div>

        {expanded && (
          <div className="version-panel">
            <div className="version-pwa-note">
              ⚠️ PWA 업데이트 시 캐시가 꼬일 수 있으니 꼭 기존 앱을 완전히 삭제하고 설치하셔야 합니다.
            </div>

            <div className="version-list">
              {VERSION_HISTORY.map((entry, idx) => (
                <div
                  key={entry.version}
                  className={`version-item ${idx === 0 ? 'current' : ''}`}
                >
                  <div className="version-item-header">
                    <span className="version-item-num">
                      v{entry.version}
                      {idx === 0 && <span className="version-current-pill">현재</span>}
                    </span>
                    <span className="version-item-date">{entry.date}</span>
                  </div>
                  <div className="version-item-summary">{entry.summary}</div>
                  <ul className="version-item-changes">
                    {entry.changes.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="version-panel-actions">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleForceRefresh}
              >
                🔄 최신 버전 캐시 새로고침
              </button>
            </div>
          </div>
        )}
      </div>
    </footer>
  );
}
