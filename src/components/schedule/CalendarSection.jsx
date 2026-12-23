import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { formatLunarShort } from '../../utils/lunar';
import { getHolidaysForYear } from '../../utils/holidays';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function chunkArray(arr, size) {
  const result = [];
  for (let i = 0; i < arr.length; i += size) result.push(arr.slice(i, i + size));
  return result;
}

export default function CalendarSection({ onDatePress }) {
  const {
    currentMonth,
    setCurrentMonth,
    selectedDate,
    today,
    schedules,
    getAnniversariesForDate,
  } = useApp();

  const year = currentMonth.year();
  const month = currentMonth.month() + 1;

  const scheduleCountByDay = useMemo(() => {
    const map = new Map();
    schedules.forEach((s) => {
      if (!s.date) return;
      const [sy, sm, sd] = s.date.split('-').map(Number);
      if (sy === year && sm === month) {
        const entry = map.get(sd) || { total: 0, done: 0, hasAi: false };
        entry.total += 1;
        if (s.completed) entry.done += 1;
        if (s.source && s.source !== 'user') entry.hasAi = true;
        map.set(sd, entry);
      }
    });
    return map;
  }, [schedules, year, month]);

  const holidays = useMemo(() => getHolidaysForYear(year), [year]);

  const calendarRows = useMemo(() => {
    const firstDay = currentMonth.startOf('month').day();
    const daysInMonth = currentMonth.daysInMonth();
    const days = [];
    for (let i = 0; i < firstDay; i++) days.push(null);
    for (let d = 1; d <= daysInMonth; d++) days.push(d);
    while (days.length % 7 !== 0) days.push(null);
    return chunkArray(days, 7);
  }, [currentMonth]);

  const handlePrevMonth = () => setCurrentMonth((m) => m.subtract(1, 'month'));
  const handleNextMonth = () => setCurrentMonth((m) => m.add(1, 'month'));

  return (
    <section className="card calendar-card">
      <div className="cal-header">
        <button type="button" className="cal-nav-btn" onClick={handlePrevMonth} aria-label="이전 달">
          ◀
        </button>
        <h2 className="cal-title">
          {year}년 {String(month).padStart(2, '0')}월
        </h2>
        <button type="button" className="cal-nav-btn" onClick={handleNextMonth} aria-label="다음 달">
          ▶
        </button>
        <button
          type="button"
          className="cal-today-btn"
          onClick={() => onDatePress(today, true)}
        >
          당일
        </button>
      </div>

      <div className="cal-week-row">
        {WEEKDAYS.map((w, i) => (
          <div
            key={w}
            className={`cal-week-cell ${i === 0 ? 'sun' : ''} ${i === 6 ? 'sat' : ''}`}
          >
            {w}
          </div>
        ))}
      </div>

      <div className="cal-grid">
        {calendarRows.map((row, rowIdx) => (
          <div key={rowIdx} className="cal-grid-row">
            {row.map((day, colIdx) => {
              if (!day) {
                return <div key={`empty-${rowIdx}-${colIdx}`} className="cal-cell empty" />;
              }

              const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const isToday = dateStr === today;
              const isSelected = dateStr === selectedDate;
              const info = scheduleCountByDay.get(day);
              const annivs = getAnniversariesForDate(dateStr);
              const annivLabel = annivs.length > 0 ? annivs[0].content : null;
              const holidayName = holidays.get(dateStr) || null;
              const lunarLabel = formatLunarShort(year, month, day);
              const isSun = colIdx === 0;
              const isSat = colIdx === 6;
              const isRed = isSun || Boolean(holidayName);

              const cellClasses = [
                'cal-cell',
                annivLabel ? 'anniv-cell' : '',
                isSelected ? 'selected-cell' : '',
                isSelected && annivLabel ? 'selected-anniv-cell' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <button
                  type="button"
                  key={dateStr}
                  className={cellClasses}
                  onClick={() => onDatePress(dateStr, false)}
                >
                  <span className={`cal-day-num ${isToday ? 'today-circle' : ''} ${isRed ? 'sun' : isSat ? 'sat' : ''} ${isSelected && !isToday ? 'selected-text' : ''}`}>
                    {day}
                  </span>

                  {holidayName ? (
                    <span className="cal-holiday-label" title={holidayName}>
                      {holidayName}
                    </span>
                  ) : (
                    lunarLabel && <span className="cal-lunar-label">{lunarLabel}</span>
                  )}

                  <span className="cal-marker-row">
                    {info && (
                      <span
                        className={`cal-dot ${info.done === info.total ? 'dot-done' : ''}`}
                        title={`일정 ${info.total}건 (완료 ${info.done}건)`}
                      />
                    )}
                    {info?.hasAi && <span className="cal-ai-dot" title="AI 등록 일정 포함" />}
                    {annivLabel && <span className="cal-anniv-dot" />}
                  </span>

                  {annivLabel && (
                    <span className="cal-anniv-label" title={annivLabel}>
                      🎉{annivLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
