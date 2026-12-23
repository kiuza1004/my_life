import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const getDaysInMonth = (month) => (!month ? 31 : new Date(2000, Number(month), 0).getDate());

export default function AnniversarySection({ isOpen, onToggle }) {
  const { anniversaries, createAnniversary, removeAnniversary, showToast } = useApp();
  const [month, setMonth] = useState('');
  const [day, setDay] = useState('');
  const [content, setContent] = useState('');
  const [showList, setShowList] = useState(false);

  const days = Array.from({ length: getDaysInMonth(month) }, (_, i) => i + 1);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!month || !day || !content.trim()) {
      showToast('월, 일, 내용을 모두 입력해 주세요.', 'warn');
      return;
    }
    await createAnniversary({ month: Number(month), day: Number(day), content: content.trim() });
    setMonth('');
    setDay('');
    setContent('');
    showToast('기념일이 등록되었습니다.', 'success');
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`"${item.content}" 기념일을 삭제하시겠습니까?`)) return;
    await removeAnniversary(item.id);
    showToast('기념일을 삭제했습니다.', 'info');
  };

  const sorted = [...anniversaries].sort((a, b) => a.month - b.month || a.day - b.day);

  return (
    <section className="accordion-card">
      <button type="button" className="accordion-header" onClick={onToggle}>
        <span>
          🎉 기념일 등록
          {anniversaries.length > 0 && <span className="pill-badge purple">{anniversaries.length}</span>}
        </span>
        <span className="accordion-arrow">{isOpen ? '▲' : '▼'}</span>
      </button>

      {isOpen && (
        <div className="accordion-body">
          <form onSubmit={handleAdd}>
            <div className="inline-group mb-10">
              <select
                className="select"
                style={{ width: 78 }}
                value={month}
                onChange={(e) => {
                  setMonth(e.target.value);
                  setDay('');
                }}
              >
                <option value="">월</option>
                {MONTHS.map((m) => (
                  <option key={m} value={m}>{m}월</option>
                ))}
              </select>

              <select
                className="select"
                style={{ width: 78 }}
                value={day}
                onChange={(e) => setDay(e.target.value)}
              >
                <option value="">일</option>
                {days.map((d) => (
                  <option key={d} value={d}>{d}일</option>
                ))}
              </select>

              <input
                type="text"
                className="input flex-1"
                placeholder="기념일 내용 (매년 반복)"
                value={content}
                onChange={(e) => setContent(e.target.value)}
              />
            </div>

            <div className="btn-group">
              <button type="submit" className="btn btn-purple btn-sm">
                기념일 추가
              </button>
              <button
                type="button"
                className="btn btn-outline-purple btn-sm"
                onClick={() => setShowList((v) => !v)}
              >
                기념일 내역 {anniversaries.length > 0 ? `(${anniversaries.length})` : ''}
              </button>
            </div>
          </form>

          {showList && (
            <div className="day-list-section">
              {sorted.length === 0 ? (
                <p className="empty-text">등록된 기념일이 없습니다.</p>
              ) : (
                sorted.map((item) => (
                  <div key={item.id} className="anniv-list-row">
                    <span className="anniv-list-date">
                      {String(item.month).padStart(2, '0')}/{String(item.day).padStart(2, '0')}
                    </span>
                    <span className="anniv-list-content">{item.content}</span>
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() => handleDelete(item)}
                      title="삭제"
                    >
                      ✕
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
