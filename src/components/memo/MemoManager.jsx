import React, { useState, useMemo } from 'react';
import dayjs from 'dayjs';
import { useApp } from '../../context/AppContext';
import { generateId } from '../../utils/storage';

const CATEGORIES = ['전체', '일반', '업무', '개인', '아이디어', '할일', '건강'];
const EDIT_CATEGORIES = CATEGORIES.filter((c) => c !== '전체');
const CARD_COLORS = [
  { label: '기본', value: '#FFFFFF' },
  { label: '노랑', value: '#FFFDE7' },
  { label: '하늘', value: '#E3F2FD' },
  { label: '민트', value: '#E8F5E9' },
  { label: '분홍', value: '#FCE4EC' },
  { label: '라벤더', value: '#F3E5F5' },
];

export default function MemoManager({ onSendToSchedule }) {
  const { memos, createMemo, editMemo, removeMemo, createSchedule, today, showToast } = useApp();

  const [activeCategory, setActiveCategory] = useState('전체');
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('일반');
  const [tagInput, setTagInput] = useState('');
  const [pinned, setPinned] = useState(false);
  const [color, setColor] = useState('#FFFFFF');
  const [checklist, setChecklist] = useState([]);
  const [newCheckText, setNewCheckText] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setCategory('일반');
    setTagInput('');
    setPinned(false);
    setColor('#FFFFFF');
    setChecklist([]);
    setNewCheckText('');
    setEditorOpen(false);
  };

  const openNewMemo = () => {
    resetForm();
    setEditorOpen(true);
  };

  const openEditMemo = (m) => {
    setEditingId(m.id);
    setTitle(m.title || '');
    setContent(m.content || '');
    setCategory(m.category || '일반');
    setTagInput((m.tags || []).join(', '));
    setPinned(Boolean(m.pinned));
    setColor(m.color || '#FFFFFF');
    setChecklist(Array.isArray(m.checklist) ? m.checklist : []);
    setNewCheckText('');
    setEditorOpen(true);
  };

  const handleAddCheckItem = () => {
    const t = newCheckText.trim();
    if (!t) return;
    setChecklist((prev) => [...prev, { id: generateId(), text: t, done: false }]);
    setNewCheckText('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!title.trim() && !content.trim() && checklist.length === 0) {
      showToast('제목, 내용 또는 체크리스트를 입력해 주세요.', 'warn');
      return;
    }
    const tags = tagInput
      .split(/[,\s#]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      title: title.trim(),
      content: content.trim(),
      category,
      tags,
      pinned,
      color,
      checklist,
    };

    if (editingId) {
      await editMemo(editingId, payload);
      showToast('메모를 수정했습니다.', 'success');
    } else {
      await createMemo(payload);
      showToast('새 메모를 저장했습니다.', 'success');
    }
    resetForm();
  };

  const toggleCardChecklist = async (memoItem, checkId) => {
    const nextList = (memoItem.checklist || []).map((c) =>
      c.id === checkId ? { ...c, done: !c.done } : c
    );
    await editMemo(memoItem.id, { checklist: nextList });
  };

  const togglePin = async (memoItem) => {
    await editMemo(memoItem.id, { pinned: !memoItem.pinned });
  };

  const handleDelete = async (memoItem) => {
    if (!window.confirm(`"${memoItem.title || '이 메모'}"를 삭제하시겠습니까?`)) return;
    await removeMemo(memoItem.id);
    if (editingId === memoItem.id) resetForm();
    showToast('메모를 삭제했습니다.', 'info');
  };

  const handleConvertToSchedule = async (memoItem) => {
    const text = [memoItem.title, memoItem.content].filter(Boolean).join(' - ').slice(0, 120);
    await createSchedule({
      date: today,
      memo: text,
      alarmEnabled: false,
      alarmTime: null,
      alarmBefore: 'none',
      alarmType: 'both',
      alarmSound: 'default',
    });
    showToast(`오늘(${today}) 일정에 추가했습니다.`, 'success');
    onSendToSchedule?.(today);
  };

  const filteredMemos = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return [...memos]
      .filter((m) => {
        if (activeCategory !== '전체' && m.category !== activeCategory) return false;
        if (!kw) return true;
        return (
          (m.title || '').toLowerCase().includes(kw) ||
          (m.content || '').toLowerCase().includes(kw) ||
          (m.tags || []).some((t) => t.toLowerCase().includes(kw)) ||
          (m.checklist || []).some((c) => c.text.toLowerCase().includes(kw))
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });
  }, [memos, activeCategory, search]);

  return (
    <div className="module-stack">
      <section className="card">
        <div className="card-top-row">
          <div>
            <h2 className="module-title">🗒️ 메모 관리</h2>
            <p className="module-sub">총 {memos.length}개의 메모 · AI 에이전트와 실시간 공유</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={openNewMemo}>
            + 새 메모
          </button>
        </div>

        <input
          type="text"
          className="input mt-10"
          placeholder="메모 제목, 내용, #태그 검색..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="chip-row mt-8">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip ${activeCategory === cat ? 'active' : ''}`}
              onClick={() => setActiveCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      {editorOpen && (
        <section className="card editor-card" style={{ backgroundColor: color }}>
          <form onSubmit={handleSave}>
            <div className="card-top-row mb-10">
              <strong className="section-subtitle">{editingId ? '메모 수정' : '새 메모 작성'}</strong>
              <label className="pin-toggle">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                />
                <span>📌 상단 고정</span>
              </label>
            </div>

            <input
              type="text"
              className="input mb-8"
              placeholder="제목"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />

            <textarea
              className="textarea mb-8"
              rows={4}
              placeholder="메모 내용을 자유롭게 작성하세요..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />

            <div className="inline-group mb-8">
              <select
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {EDIT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                type="text"
                className="input flex-1"
                placeholder="태그 (쉼표로 구분: 장보기, 중요)"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
              />
            </div>

            <div className="color-picker-row mb-10">
              <span className="sub-label-auto">카드 색상</span>
              {CARD_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={`color-swatch ${color === c.value ? 'selected' : ''}`}
                  style={{ backgroundColor: c.value }}
                  title={c.label}
                  onClick={() => setColor(c.value)}
                />
              ))}
            </div>

            <div className="checklist-editor mb-10">
              <div className="sub-label-auto mb-6">체크리스트 항목</div>
              {checklist.map((item) => (
                <div key={item.id} className="checklist-row">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={() =>
                      setChecklist((prev) =>
                        prev.map((c) => (c.id === item.id ? { ...c, done: !c.done } : c))
                      )
                    }
                  />
                  <span className={item.done ? 'line-through flex-1' : 'flex-1'}>{item.text}</span>
                  <button
                    type="button"
                    className="icon-btn danger"
                    onClick={() => setChecklist((prev) => prev.filter((c) => c.id !== item.id))}
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div className="inline-group mt-6">
                <input
                  type="text"
                  className="input flex-1"
                  placeholder="할 일 항목 입력 후 추가"
                  value={newCheckText}
                  onChange={(e) => setNewCheckText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCheckItem();
                    }
                  }}
                />
                <button type="button" className="btn btn-outline btn-sm" onClick={handleAddCheckItem}>
                  + 추가
                </button>
              </div>
            </div>

            <div className="btn-group">
              <button type="submit" className="btn btn-primary flex-1">
                {editingId ? '수정 저장' : '메모 저장'}
              </button>
              <button type="button" className="btn btn-outline" onClick={resetForm}>
                취소
              </button>
            </div>
          </form>
        </section>
      )}

      {filteredMemos.length === 0 ? (
        <section className="card">
          <p className="empty-text">표시할 메모가 없습니다. "+ 새 메모" 버튼을 눌러 작성해 보세요.</p>
        </section>
      ) : (
        <div className="memo-grid">
          {filteredMemos.map((m) => {
            const doneCount = (m.checklist || []).filter((c) => c.done).length;
            const totalCheck = (m.checklist || []).length;
            return (
              <article
                key={m.id}
                className={`memo-card ${m.pinned ? 'pinned' : ''}`}
                style={{ backgroundColor: m.color || '#FFFFFF' }}
              >
                <div className="memo-card-header">
                  <div className="memo-badges">
                    <span className="cat-badge">{m.category || '일반'}</span>
                    {m.source && m.source !== 'user' && <span className="ai-tag">🤖 AI</span>}
                    {totalCheck > 0 && (
                      <span className="progress-badge">
                        ☑ {doneCount}/{totalCheck}
                      </span>
                    )}
                  </div>
                  <div className="item-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => togglePin(m)}
                      title={m.pinned ? '고정 해제' : '상단 고정'}
                    >
                      {m.pinned ? '📌' : '📍'}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => openEditMemo(m)}
                      title="수정"
                    >
                      ✏️
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() => handleDelete(m)}
                      title="삭제"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {m.title && <h3 className="memo-card-title">{m.title}</h3>}
                {m.content && <p className="memo-card-content">{m.content}</p>}

                {totalCheck > 0 && (
                  <div className="memo-card-checklist">
                    {m.checklist.map((c) => (
                      <label key={c.id} className="checklist-row compact">
                        <input
                          type="checkbox"
                          checked={c.done}
                          onChange={() => toggleCardChecklist(m, c.id)}
                        />
                        <span className={c.done ? 'line-through muted' : ''}>{c.text}</span>
                      </label>
                    ))}
                  </div>
                )}

                {(m.tags || []).length > 0 && (
                  <div className="tag-row">
                    {m.tags.map((t, idx) => (
                      <span key={`${t}-${idx}`} className="tag-pill">#{t}</span>
                    ))}
                  </div>
                )}

                <div className="memo-card-footer">
                  <span className="memo-time">
                    {dayjs(m.updatedAt || m.createdAt).format('YYYY.MM.DD HH:mm')}
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => handleConvertToSchedule(m)}
                  >
                    📅 오늘 일정으로 보내기
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
