import React, { useState, useCallback } from 'react';
import dayjs from 'dayjs';
import { AppProvider, useApp } from './context/AppContext';
import ErrorBoundary from './components/ErrorBoundary';
import CalendarSection from './components/schedule/CalendarSection';
import ScheduleFormSection from './components/schedule/ScheduleFormSection';
import AnniversarySection from './components/schedule/AnniversarySection';
import SearchSection from './components/schedule/SearchSection';
import ExportImportSection from './components/schedule/ExportImportSection';
import MemoManager from './components/memo/MemoManager';
import WeightManager from './components/weight/WeightManager';
import AiAssistantSection from './components/ai/AiAssistantSection';
import SyncSettingsSection from './components/settings/SyncSettingsSection';

const TABS = [
  { id: 'schedule', icon: '📅', label: '일정' },
  { id: 'memo', icon: '🗒️', label: '메모' },
  { id: 'weight', icon: '⚖️', label: '체중' },
  { id: 'ai', icon: '🤖', label: 'AI비서' },
  { id: 'settings', icon: '⚙️', label: '연동' },
];

function MainApp() {
  const {
    selectedDate,
    setSelectedDate,
    setCurrentMonth,
    today,
    serverOnline,
    settings,
    ringingAlarm,
    dismissAlarm,
    editSchedule,
    toast,
  } = useApp();

  const [activeTab, setActiveTab] = useState('schedule');

  // Schedule accordion states (matching original scheduleapp UX)
  const [memoOpen, setMemoOpen] = useState(true);
  const [annivOpen, setAnnivOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pendingMemo, setPendingMemo] = useState('');
  const [editItemId, setEditItemId] = useState(null);

  const navigateTo = useCallback(
    (targetDate) => {
      setSelectedDate(targetDate);
      setCurrentMonth(dayjs(targetDate));
      setMemoOpen(true);
      setActiveTab('schedule');
    },
    [setSelectedDate, setCurrentMonth]
  );

  const handleNavigateAndEdit = useCallback(
    (item) => {
      navigateTo(item.date);
      setEditItemId(item.id);
    },
    [navigateTo]
  );

  const handleDatePress = useCallback(
    (targetDate, isTodayBtn) => {
      if (targetDate === selectedDate && !isTodayBtn) return;

      if (pendingMemo.trim().length > 0) {
        const ok = window.confirm('작성 중인 일정 내용이 있습니다. 삭제하고 날짜를 이동하시겠습니까?');
        if (!ok) return;
        setPendingMemo('');
      }
      navigateTo(targetDate);
    },
    [selectedDate, pendingMemo, navigateTo]
  );

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand-group">
            <span className="app-title">📅 마이 라이프</span>
            <span
              className={`sync-pill ${serverOnline || settings.gistToken ? 'online' : 'offline'}`}
              onClick={() => setActiveTab('settings')}
              title="동기화 설정 보기"
            >
              <span className="sync-dot" />
              {serverOnline
                ? 'AI 실시간 연동'
                : settings.gistToken
                ? 'Gist 클라우드'
                : '웹 로컬 저장'}
            </span>
          </div>
          <span className="app-date">{dayjs(today).format('YYYY년 MM월 DD일')}</span>
        </div>
      </header>

      <main className="app-main">
        {activeTab === 'schedule' && (
          <div className="module-stack">
            <CalendarSection onDatePress={handleDatePress} />

            <ScheduleFormSection
              isOpen={memoOpen}
              onToggle={() => setMemoOpen((v) => !v)}
              pendingMemo={pendingMemo}
              onPendingMemoChange={setPendingMemo}
              editItemId={editItemId}
              onEditItemConsumed={() => setEditItemId(null)}
            />

            <AnniversarySection
              isOpen={annivOpen}
              onToggle={() => setAnnivOpen((v) => !v)}
            />

            <SearchSection
              isOpen={searchOpen}
              onToggle={() => setSearchOpen((v) => !v)}
              onEditSchedule={handleNavigateAndEdit}
              onNavigateTo={navigateTo}
            />

            <ExportImportSection
              isOpen={exportOpen}
              onToggle={() => setExportOpen((v) => !v)}
            />
          </div>
        )}

        {activeTab === 'memo' && (
          <MemoManager onSendToSchedule={(dateStr) => navigateTo(dateStr)} />
        )}

        {activeTab === 'weight' && <WeightManager />}

        {activeTab === 'ai' && (
          <AiAssistantSection onGoSettings={() => setActiveTab('settings')} />
        )}

        {activeTab === 'settings' && <SyncSettingsSection />}
      </main>

      <nav className="bottom-nav" aria-label="메인 메뉴">
        <div className="bottom-nav-inner">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`nav-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="nav-tab-icon">{tab.icon}</span>
              <span className="nav-tab-label">{tab.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Active Web Alarm Modal */}
      {ringingAlarm && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="alarm-modal">
            <div className="alarm-modal-icon">🔔</div>
            <h3 className="alarm-modal-title">일정 알림</h3>
            <div className="alarm-modal-time">
              {ringingAlarm.date} · {ringingAlarm.alarmTime}
            </div>
            <p className="alarm-modal-memo">{ringingAlarm.memo}</p>
            <div className="btn-group mt-12">
              <button
                type="button"
                className="btn btn-primary flex-1"
                onClick={async () => {
                  await editSchedule(ringingAlarm.id, { completed: true });
                  dismissAlarm();
                }}
              >
                ✅ 완료 후 끄기
              </button>
              <button type="button" className="btn btn-outline flex-1" onClick={dismissAlarm}>
                알람 끄기
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast toast-${toast.type}`} role="status">
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <MainApp />
      </AppProvider>
    </ErrorBoundary>
  );
}
