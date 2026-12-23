import React, { useState, useEffect, useCallback } from 'react';
import dayjs from 'dayjs';
import { useApp } from '../../context/AppContext';
import {
  ALARM_BEFORE_OPTIONS,
  ALARM_TYPES,
  SOUND_OPTIONS,
  playAlarmProfile,
  stopAlarmSound,
  requestWebNotificationPermission,
  startWebRecording,
  stopWebRecording,
} from '../../utils/webAlarms';

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

export default function ScheduleFormSection({
  isOpen,
  onToggle,
  pendingMemo,
  onPendingMemoChange,
  editItemId,
  onEditItemConsumed,
}) {
  const {
    selectedDate,
    schedules,
    anniversaries,
    createSchedule,
    editSchedule,
    removeSchedule,
    showToast,
  } = useApp();

  const memo = pendingMemo ?? '';
  const setMemo = onPendingMemoChange || (() => {});

  const [alarmEnabled, setAlarmEnabled] = useState(false);
  const [alarmHour, setAlarmHour] = useState('09');
  const [alarmMinute, setAlarmMinute] = useState('00');
  const [alarmBefore, setAlarmBefore] = useState('none');
  const [alarmType, setAlarmType] = useState('both');
  const [alarmSound, setAlarmSound] = useState('default');
  const [customSoundUri, setCustomSoundUri] = useState(null);
  const [recState, setRecState] = useState('idle'); // idle | recording | done
  const [playingPreview, setPlayingPreview] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const daySchedules = schedules
    .filter((s) => s.date === selectedDate)
    .sort((a, b) => (a.alarmTime || '99:99').localeCompare(b.alarmTime || '99:99'));

  const dObj = dayjs(selectedDate);
  const dayAnnivs = anniversaries.filter(
    (a) => a.month === dObj.month() + 1 && a.day === dObj.date()
  );

  const loadItemIntoForm = useCallback(
    (item) => {
      setMemo(item.memo);
      setAlarmEnabled(Boolean(item.alarmEnabled));
      if (item.alarmTime) {
        const [h, m] = item.alarmTime.split(':');
        setAlarmHour((h || '09').padStart(2, '0'));
        setAlarmMinute((m || '00').padStart(2, '0'));
      } else {
        setAlarmHour('09');
        setAlarmMinute('00');
      }
      setAlarmBefore(item.alarmBefore || 'none');
      setAlarmType(item.alarmType || 'both');
      setAlarmSound(item.alarmSound || 'default');
      setCustomSoundUri(item.customSoundUri || null);
      setRecState(item.customSoundUri ? 'done' : 'idle');
      setEditingId(item.id);
    },
    [setMemo]
  );

  useEffect(() => {
    return () => {
      stopAlarmSound();
    };
  }, []);

  useEffect(() => {
    if (!editItemId) return;
    const item = schedules.find((s) => s.id === editItemId);
    if (item) loadItemIntoForm(item);
    onEditItemConsumed?.();
  }, [editItemId, schedules, loadItemIntoForm, onEditItemConsumed]);

  const clearForm = useCallback(() => {
    setMemo('');
    setAlarmEnabled(false);
    const now = new Date();
    setAlarmHour(String(now.getHours()).padStart(2, '0'));
    setAlarmMinute(String(now.getMinutes()).padStart(2, '0'));
    setAlarmBefore('none');
    setAlarmType('both');
    setAlarmSound('default');
    setCustomSoundUri(null);
    setRecState('idle');
    setEditingId(null);
    stopAlarmSound();
    setPlayingPreview(false);
  }, [setMemo]);

  const handleAlarmToggle = async (checked) => {
    setAlarmEnabled(checked);
    if (checked) {
      const now = new Date();
      setAlarmHour(String(now.getHours()).padStart(2, '0'));
      setAlarmMinute(String(now.getMinutes()).padStart(2, '0'));
      await requestWebNotificationPermission();
    }
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!memo.trim()) {
      showToast('일정 메모를 입력해 주세요.', 'warn');
      return;
    }
    if (alarmEnabled && alarmSound === 'recorded' && !customSoundUri) {
      showToast('녹음 파일이 없습니다. 녹음 후 저장해 주세요.', 'warn');
      return;
    }

    const payload = {
      date: selectedDate,
      memo: memo.trim(),
      alarmEnabled,
      alarmTime: alarmEnabled ? `${alarmHour}:${alarmMinute}` : null,
      alarmBefore: alarmEnabled ? alarmBefore : 'none',
      alarmType: alarmEnabled ? alarmType : 'both',
      alarmSound: alarmEnabled ? alarmSound : 'default',
      customSoundUri: alarmEnabled && alarmSound === 'recorded' ? customSoundUri : null,
    };

    if (editingId) {
      await editSchedule(editingId, payload);
      showToast('일정을 수정했습니다.', 'success');
    } else {
      await createSchedule(payload);
      showToast('일정을 저장했습니다.', 'success');
    }
    clearForm();
  };

  const handleToggleComplete = async (item) => {
    await editSchedule(item.id, { completed: !item.completed });
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`"${item.memo}" 일정을 삭제하시겠습니까?`)) return;
    await removeSchedule(item.id);
    if (editingId === item.id) clearForm();
    showToast('일정을 삭제했습니다.', 'info');
  };

  const handlePreviewSound = async () => {
    if (playingPreview) {
      stopAlarmSound();
      setPlayingPreview(false);
      return;
    }
    setPlayingPreview(true);
    const audio = await playAlarmProfile({
      alarmSound,
      alarmType,
      customSoundUri,
      loop: false,
    });
    if (audio) {
      audio.onended = () => setPlayingPreview(false);
    } else {
      setTimeout(() => setPlayingPreview(false), 1200);
    }
  };

  const handleRecordToggle = async () => {
    try {
      if (recState === 'recording') {
        const uri = await stopWebRecording();
        setCustomSoundUri(uri);
        setRecState(uri ? 'done' : 'idle');
      } else {
        await startWebRecording();
        setRecState('recording');
        setCustomSoundUri(null);
      }
    } catch (err) {
      showToast(err.message || '녹음에 실패했습니다.', 'error');
      setRecState('idle');
    }
  };

  return (
    <section className="accordion-card">
      <button type="button" className="accordion-header" onClick={onToggle}>
        <span>
          📝 일정 메모 입력
          {daySchedules.length > 0 && <span className="pill-badge">{daySchedules.length}</span>}
        </span>
        <span className="accordion-arrow">{isOpen ? '▲' : '▼'}</span>
      </button>

      {isOpen && (
        <div className="accordion-body">
          <div className="selected-date-label">
            {dayjs(selectedDate).format('YYYY년 MM월 DD일')}
          </div>

          <form onSubmit={handleSave}>
            <textarea
              className="textarea"
              rows={3}
              placeholder="일정 내용을 입력하세요"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
            />

            <div className="switch-row">
              <span className="field-label">알람 설정</span>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={alarmEnabled}
                  onChange={(e) => handleAlarmToggle(e.target.checked)}
                />
                <span className="slider" />
              </label>
            </div>

            {alarmEnabled && (
              <div className="alarm-panel">
                <div className="form-row">
                  <label className="sub-label">알람 시간</label>
                  <div className="inline-group">
                    <select
                      className="select"
                      value={alarmHour}
                      onChange={(e) => setAlarmHour(e.target.value)}
                    >
                      {HOURS.map((h) => (
                        <option key={h} value={h}>{h}시</option>
                      ))}
                    </select>
                    <select
                      className="select"
                      value={alarmMinute}
                      onChange={(e) => setAlarmMinute(e.target.value)}
                    >
                      {MINUTES.map((m) => (
                        <option key={m} value={m}>{m}분</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-row">
                  <label className="sub-label">사전 알림</label>
                  <select
                    className="select flex-1"
                    value={alarmBefore}
                    onChange={(e) => setAlarmBefore(e.target.value)}
                  >
                    {ALARM_BEFORE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>

                <div className="form-row">
                  <label className="sub-label">알림 방식</label>
                  <select
                    className="select flex-1"
                    value={alarmType}
                    onChange={(e) => setAlarmType(e.target.value)}
                  >
                    {ALARM_TYPES.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>

                <div className="form-row">
                  <label className="sub-label">알림 소리</label>
                  <div className="inline-group flex-1">
                    <select
                      className="select flex-1"
                      value={alarmSound}
                      onChange={(e) => {
                        const v = e.target.value;
                        setAlarmSound(v);
                        if (v !== 'recorded') {
                          setRecState('idle');
                          setCustomSoundUri(null);
                        }
                      }}
                    >
                      {SOUND_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    {alarmSound !== 'recorded' && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={handlePreviewSound}
                      >
                        {playingPreview ? '⏹ 중지' : '▶ 미리듣기'}
                      </button>
                    )}
                  </div>
                </div>

                {alarmSound === 'recorded' && (
                  <div className="record-box">
                    <div className="record-title">🎙 내 녹음</div>
                    <div className="record-status">
                      {recState === 'recording'
                        ? '● 녹음 중...'
                        : recState === 'done' && customSoundUri
                        ? '✅ 녹음 완료'
                        : '녹음 파일 없음'}
                    </div>
                    <div className="btn-group">
                      <button
                        type="button"
                        className={`btn btn-sm ${recState === 'recording' ? 'btn-muted' : 'btn-danger'}`}
                        onClick={handleRecordToggle}
                      >
                        {recState === 'recording' ? '⏹ 녹음 중지' : '🎙 녹음 시작'}
                      </button>
                      {recState === 'done' && customSoundUri && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm btn-success"
                            onClick={handlePreviewSound}
                          >
                            {playingPreview ? '⏹ 중지' : '▶ 미리듣기'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger"
                            onClick={() => {
                              stopAlarmSound();
                              setCustomSoundUri(null);
                              setRecState('idle');
                            }}
                          >
                            🗑 삭제
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                <p className="hint-text left">
                  * 웹/PWA 환경에서는 앱 화면이 열려 있을 때 알림음·브라우저 알림이 동작합니다.
                </p>
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-block">
              {editingId ? '일정 수정' : '일정 저장'}
            </button>
            {editingId && (
              <button
                type="button"
                className="btn btn-outline btn-block mt-6"
                onClick={clearForm}
              >
                취소
              </button>
            )}
          </form>

          {(daySchedules.length > 0 || dayAnnivs.length > 0) && (
            <div className="day-list-section">
              <div className="section-subtitle">등록된 일정 내역</div>

              {dayAnnivs.map((a) => (
                <div key={a.id} className="anniv-banner">
                  🎉 기념일: {a.content}
                </div>
              ))}

              {daySchedules.map((item) => (
                <div
                  key={item.id}
                  className={`schedule-item ${editingId === item.id ? 'editing' : ''} ${item.completed ? 'completed' : ''}`}
                >
                  <button
                    type="button"
                    className="check-btn"
                    onClick={() => handleToggleComplete(item)}
                    title={item.completed ? '미완료로 변경' : '완료 체크'}
                  >
                    {item.completed ? '✅' : '⬜'}
                  </button>
                  <div className="schedule-item-body" onClick={() => loadItemIntoForm(item)}>
                    <div className={`schedule-text ${item.completed ? 'line-through' : ''}`}>
                      {item.memo}
                    </div>
                    <div className="schedule-meta-row">
                      {item.alarmEnabled && (
                        <span className="alarm-badge">
                          🔔 {item.alarmTime}
                          {item.alarmBefore && item.alarmBefore !== 'none'
                            ? ` (${ALARM_BEFORE_OPTIONS.find((o) => o.value === item.alarmBefore)?.label || item.alarmBefore})`
                            : ''}
                        </span>
                      )}
                      {item.source && item.source !== 'user' && (
                        <span className="ai-tag">🤖 AI</span>
                      )}
                    </div>
                  </div>
                  <div className="item-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => loadItemIntoForm(item)}
                      title="수정"
                    >
                      ✏️
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() => handleDelete(item)}
                      title="삭제"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
