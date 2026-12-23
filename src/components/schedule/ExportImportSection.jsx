import React, { useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { exportAsCSV, exportAsJSON, parseImportFileText } from '../../utils/storage';

export default function ExportImportSection({ isOpen, onToggle }) {
  const { data, schedules, anniversaries, memos, weights, importData, showToast } = useApp();
  const fileInputRef = useRef(null);
  const [pendingImport, setPendingImport] = useState(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = parseImportFileText(file.name, String(ev.target?.result || ''));
        const total =
          parsed.schedules.length +
          parsed.anniversaries.length +
          parsed.memos.length +
          parsed.weights.length;
        if (total === 0) {
          showToast('가져올 데이터가 파일에 없습니다.', 'warn');
          return;
        }
        setPendingImport({ filename: file.name, parsed });
      } catch (err) {
        showToast(`파일 분석 실패: ${err.message}`, 'error');
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const confirmImport = async (mode) => {
    if (!pendingImport) return;
    if (mode === 'replace') {
      const ok = window.confirm(
        '기존 일정·기념일 데이터가 가져온 파일 내용으로 교체됩니다. 계속하시겠습니까?'
      );
      if (!ok) return;
    }
    await importData(pendingImport.parsed, mode);
    setPendingImport(null);
  };

  return (
    <section className="accordion-card">
      <button type="button" className="accordion-header" onClick={onToggle}>
        <span>📤 내보내기 / 가져오기 (기존 JSON 완벽 호환)</span>
        <span className="accordion-arrow">{isOpen ? '▲' : '▼'}</span>
      </button>

      {isOpen && (
        <div className="accordion-body">
          <div className="section-subtitle">내보내기</div>
          <p className="hint-text left mb-10">
            일정 {schedules.length}건 · 기념일 {anniversaries.length}건 · 메모 {memos.length}건 · 체중 {weights.length}건
          </p>

          <div className="export-grid">
            <button
              type="button"
              className="export-tile green"
              onClick={() => {
                exportAsCSV(data, true);
                showToast('CSV 파일을 다운로드했습니다.', 'success');
              }}
            >
              <span className="tile-icon">📊</span>
              <span className="tile-text">CSV (엑셀)</span>
            </button>

            <button
              type="button"
              className="export-tile blue"
              onClick={() => {
                exportAsJSON(data, false);
                showToast('전체 JSON 백업 파일을 다운로드했습니다.', 'success');
              }}
            >
              <span className="tile-icon">💾</span>
              <span className="tile-text">전체 JSON 백업</span>
            </button>

            <button
              type="button"
              className="export-tile purple"
              onClick={() => {
                exportAsJSON(data, true);
                showToast('기존 scheduleapp 호환 JSON을 다운로드했습니다.', 'success');
              }}
            >
              <span className="tile-icon">📅</span>
              <span className="tile-text">기존 앱 호환 JSON</span>
            </button>
          </div>

          <div className="divider" />

          <div className="section-subtitle">가져오기</div>
          <p className="hint-text left mb-10">
            예전 일정관리 앱에서 백업한 <code>.json</code> 또는 <code>.csv</code> 파일을 그대로 불러올 수 있습니다.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv,application/json,text/csv,text/plain"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />

          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => fileInputRef.current?.click()}
          >
            📂 파일 선택하여 가져오기
          </button>

          {pendingImport && (
            <div className="import-confirm-box">
              <div className="import-confirm-title">
                파일 확인: {pendingImport.filename}
              </div>
              <div className="import-confirm-counts">
                일정 {pendingImport.parsed.schedules.length}건 · 기념일 {pendingImport.parsed.anniversaries.length}건
                {pendingImport.parsed.memos.length > 0 && ` · 메모 ${pendingImport.parsed.memos.length}건`}
                {pendingImport.parsed.weights.length > 0 && ` · 체중 ${pendingImport.parsed.weights.length}건`}
              </div>
              <div className="btn-group mt-10">
                <button
                  type="button"
                  className="btn btn-primary btn-sm flex-1"
                  onClick={() => confirmImport('merge')}
                >
                  병합 (기존 유지)
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm flex-1"
                  onClick={() => confirmImport('replace')}
                >
                  덮어쓰기
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setPendingImport(null)}
                >
                  취소
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
