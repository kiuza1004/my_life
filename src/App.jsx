import React, { useState, useCallback } from 'react';
import dayjs from 'dayjs';
import { AppProvider, useApp } from './context/AppContext';
import ErrorBoundary from './components/ErrorBoundary';
import HomeScreen from './components/HomeScreen';
import VersionFooter from './components/VersionFooter';
import CalendarSection from './components/schedule/CalendarSection';
import ScheduleFormSection from './components/schedule/ScheduleFormSection';
import AnniversarySection from './components/schedule/AnniversarySection';
import SearchSection from './components/schedule/SearchSection';
import ExportImportSection from './components/schedule/ExportImportSection';
import MemoManager from './components/memo/MemoManager';
import WeightManager from './components/weight/WeightManager';
import AiAssistantSection from './components/ai/AiAssistantSection';
import SyncSettingsSection from './components/settings/SyncSettingsSection';

const VIEW_TITLES = {
  home: '마이 라이프',
  schedule: '📅 일정관리',
  memo: '🗒️ 메모관리',
  weight: '⚖️ 체중관리',
  ai: '🤖 AI 비서',
  settings: '⚙️ 연동 · 설정',
};

function MainApp() {
  const {
    selectedDate,
    setSelectedDate,
    setCurrentMonth,
    today,
    serverOnline,
    settings,
    ringingAlarm,
    alarmQueueCount,
    dismissAlarm,
    editSchedule,
    toast,
  } = useApp();

  const [activeView, setActiveView] = useState(() => {
    if (typeof window === 'undefined') return 'home';
    const v = new URLSearchParams(window.location.search).get('view');
    return VIEW_TITLES[v] ? v : 'home';
  });

  // Schedule accordion states (matching original scheduleapp UX)
  const [memoOpen, setMemoOpen] = useState(true);
  const [annivOpen, setAnnivOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pendingMemo, setPendingMemo] = useState('');
  const [editItemId, setEditItemId] = useState(null);

  const navigateToDate = useCallback(
    (targetDate) => {
      setSelectedDate(targetDate);
      setCurrentMonth(dayjs(targetDate));
      setMemoOpen(true);
      setActiveView('schedule');
    },
    [setSelectedDate, setCurrentMonth]
  );

  const handleNavigateAndEdit = useCallback(
    (item) => {
      navigateToDate(item.date);
      setEditItemId(item.id);
    },
    [navigateToDate]
  );

  const handleDatePress = useCallback(
    (targetDate, isTodayBtn) => {
      if (targetDate === selectedDate && !isTodayBtn) return;

      if (pendingMemo.trim().length > 0) {
        const ok = window.confirm('작성 중인 일정 내용이 있습니다. 삭제하고 날짜를 이동하시겠습니까?');
        if (!ok) return;
        setPendingMemo('');
      }
      navigateToDate(targetDate);
    },
    [selectedDate, pendingMemo, navigateToDate]
  );

  const handleGoHome = () => {
    if (activeView === 'schedule' && pendingMemo.trim().length > 0) {
      const ok = window.confirm('작성 중인 일정 내용이 있습니다. 메인으로 이동하시겠습니까?');
      if (!ok) return;
      setPendingMemo('');
    }
    setActiveView('home');
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand-group">
            {activeView !== 'home' && (
              <button
                type="button"
                className="header-back-btn"
                onClick={handleGoHome}
                aria-label="메인 화면으로 이동"
              >
                ← 메인
              </button>
            )}
            <span className="app-title">{VIEW_TITLES[activeView] || '마이 라이프'}</span>
            {activeView === 'home' && (
              <span
                className={`sync-pill ${
                  serverOnline || (settings.gistAutoSync && settings.gistToken) ? 'online' : 'offline'
                }`}
                onClick={() => setActiveView('settings')}
                title="동기화 설정 보기"
              >
                <span className="sync-dot" />
                {serverOnline
                  ? 'AI 실시간 연동'
                  : settings.gistAutoSync && settings.gistToken
                  ? 'Gist 자동동기화'
                  : settings.gistToken
                  ? 'Gist 수동 준비'
                  : '웹 로컬 저장'}
              </span>
            )}
          </div>

          <div className="header-right-group">
            {activeView !== 'home' && (
              <>
                <button
                  type="button"
                  className={`header-icon-btn ${activeView === 'ai' ? 'active' : ''}`}
                  onClick={() => setActiveView('ai')}
                  title="AI 비서"
                >
                  🤖
                </button>
                <button
                  type="button"
                  className={`header-icon-btn ${activeView === 'settings' ? 'active' : ''}`}
                  onClick={() => setActiveView('settings')}
                  title="연동 · 설정"
                >
                  ⚙️
                </button>
              </>
            )}
            {activeView === 'home' && (
              <span className="app-date">{dayjs(today).format('MM월 DD일')}</span>
            )}
          </div>
        </div>
      </header>

      <main className="app-main">
        {activeView === 'home' && <HomeScreen onSelectModule={setActiveView} />}

        {activeView === 'schedule' && (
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
              onNavigateTo={navigateToDate}
            />

            <ExportImportSection
              isOpen={exportOpen}
              onToggle={() => setExportOpen((v) => !v)}
            />
          </div>
        )}

        {activeView === 'memo' && (
          <MemoManager onSendToSchedule={(dateStr) => navigateToDate(dateStr)} />
        )}

        {activeView === 'weight' && <WeightManager />}

        {activeView === 'ai' && (
          <AiAssistantSection onGoSettings={() => setActiveView('settings')} />
        )}

        {activeView === 'settings' && <SyncSettingsSection />}
      </main>

      <VersionFooter />

      {/* Active Web Alarm Modal */}
      {ringingAlarm && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="alarm-modal">
            <div className="alarm-modal-icon">🔔</div>
            <h3 className="alarm-modal-title">
              일정 알림{alarmQueueCount > 1 ? ` (대기 ${alarmQueueCount}건)` : ''}
            </h3>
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
