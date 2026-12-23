import React, { useState } from 'react';
import dayjs from 'dayjs';
import { useApp } from '../../context/AppContext';

const PAGE_SIZE = 10;

export default function SearchSection({ isOpen, onToggle, onEditSchedule, onNavigateTo }) {
  const { today, searchAll, removeSchedule, removeAnniversary } = useApp();

  const [fromDate, setFromDate] = useState(dayjs(today).startOf('year').format('YYYY-MM-DD'));
  const [toDate, setToDate] = useState(dayjs(today).endOf('year').format('YYYY-MM-DD'));
  const [keyword, setKeyword] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [page, setPage] = useState(1);

  const results = hasSearched ? searchAll({ fromDate, toDate, keyword }) : null;
  const totalPages = results ? Math.max(1, Math.ceil(results.length / PAGE_SIZE)) : 1;
  const currentPage = Math.min(page, totalPages);
  const pageData = results
    ? results.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : [];

  const handleSearch = (e) => {
    e?.preventDefault();
    setHasSearched(true);
    setPage(1);
  };

  const handleDelete = async (item) => {
    const label = item.kind === 'anniversary' ? item.content : item.memo;
    if (!window.confirm(`"${label}" 항목을 삭제하시겠습니까?`)) return;
    if (item.kind === 'anniversary') {
      await removeAnniversary(item.id);
    } else {
      await removeSchedule(item.id);
    }
  };

  return (
    <section className="accordion-card">
      <button type="button" className="accordion-header" onClick={onToggle}>
        <span>🔍 전체 일정 검색</span>
        <span className="accordion-arrow">{isOpen ? '▲' : '▼'}</span>
      </button>

      {isOpen && (
        <div className="accordion-body">
          <form onSubmit={handleSearch}>
            <div className="search-date-row">
              <span className="sub-label-auto">기간</span>
              <input
                type="date"
                className="input flex-1"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
              <span>~</span>
              <input
                type="date"
                className="input flex-1"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>

            <div className="inline-group mt-8">
              <input
                type="text"
                className="input flex-1"
                placeholder="키워드 입력 (선택)"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                검색
              </button>
            </div>
          </form>

          {results !== null && (
            <div className="day-list-section">
              {results.length === 0 ? (
                <p className="empty-text">검색 결과가 없습니다.</p>
              ) : (
                <>
                  <div className="result-count">
                    총 {results.length}건 ({currentPage}/{totalPages} 페이지)
                  </div>

                  {pageData.map((item) => {
                    const isAnniv = item.kind === 'anniversary';
                    return (
                      <div
                        key={`${item.kind}-${item.id}-${item.date}`}
                        className={`search-result-item ${isAnniv ? 'anniv' : ''}`}
                      >
                        <div
                          className="search-result-main"
                          onClick={() => {
                            if (isAnniv) onNavigateTo?.(item.date);
                            else onEditSchedule?.(item);
                          }}
                        >
                          <div className="search-result-top">
                            <span className={`search-date ${isAnniv ? 'anniv' : ''}`}>
                              {dayjs(item.date).format('YYYY년 MM월 DD일')}
                            </span>
                            <span className={`kind-badge ${isAnniv ? 'anniv' : 'sched'}`}>
                              {isAnniv ? '🎉 기념일' : item.completed ? '✅ 완료' : '📝 일정'}
                            </span>
                          </div>
                          <div className={`search-memo ${item.completed ? 'line-through' : ''}`}>
                            {isAnniv ? item.content : item.memo}
                          </div>
                          {!isAnniv && item.alarmEnabled && (
                            <div className="alarm-badge">🔔 {item.alarmTime}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="icon-btn danger"
                          onClick={() => handleDelete(item)}
                          title="삭제"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}

                  {totalPages > 1 && (
                    <div className="pagination">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={currentPage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        이전
                      </button>
                      <span className="page-info">
                        {currentPage} / {totalPages}
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={currentPage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      >
                        다음
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
