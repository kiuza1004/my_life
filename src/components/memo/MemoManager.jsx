import React, { useState, useMemo, useRef, useEffect } from 'react';
import dayjs from 'dayjs';
import { useApp } from '../../context/AppContext';
import { generateId } from '../../utils/storage';
import {
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  startKoreanRecognition,
  speakKorean,
  stopSpeaking,
  parseVoiceMemoRegistration,
  queryMemosByVoice,
} from '../../utils/voiceMemo';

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

  // ── 말로 등록(연속 듣기 + 이어 말하기 + 확인 저장) / 말로 조회 상태 ─────
  const sttSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();
  const [voiceMode, setVoiceMode] = useState(null); // null | 'register' | 'query'
  const [liveTranscript, setLiveTranscript] = useState('');
  const [voiceDraftText, setVoiceDraftText] = useState('');
  const [voiceReadout, setVoiceReadout] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState(null);
  const [voiceQueryResult, setVoiceQueryResult] = useState(null);

  const recognitionRef = useRef(null);
  const saveOnStopRef = useRef(false);
  const memosRef = useRef(memos);
  memosRef.current = memos;

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      stopSpeaking();
    };
  }, []);

  const readAloud = (text) => {
    if (!voiceReadout || !ttsSupported || !text) return;
    speakKorean(text, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  };

  const commitVoiceTextAsMemo = async (rawText) => {
    const parsed = parseVoiceMemoRegistration(rawText);
    if (!parsed) return null;
    const saved = await createMemo({
      title: parsed.title,
      content: parsed.content,
      category: parsed.category,
      tags: parsed.tags,
      pinned: parsed.pinned,
      color: parsed.color,
      checklist: parsed.checklist,
    });
    setVoiceQueryResult(null);
    setVoiceDraftText('');
    const speech = `${parsed.category !== '일반' ? `${parsed.category} 카테고리 ` : ''}${parsed.title} 메모를 등록했습니다.`;
    setVoiceFeedback({
      type: 'register',
      transcript: rawText,
      memo: saved,
      speechText: speech,
    });
    showToast('🎙️ 말로 메모를 등록했습니다.', 'success');
    readAloud(speech);
    return saved;
  };

  const startVoiceAction = (mode, appendBaseText = '') => {
    if (voiceMode === mode && !appendBaseText) {
      // Stop cleanly -> goes to draft confirmation (for register) or runs query
      saveOnStopRef.current = false;
      recognitionRef.current?.stop();
      return;
    }
    if (voiceMode) {
      recognitionRef.current?.abort();
    }
    stopSpeaking();
    setIsSpeaking(false);
    saveOnStopRef.current = false;

    const base = String(appendBaseText || '').trim();
    setLiveTranscript(base);
    if (mode === 'register') {
      setVoiceFeedback(null);
    }
    setVoiceMode(mode);

    const isContinuous = mode === 'register';

    recognitionRef.current = startKoreanRecognition({
      continuous: isContinuous,
      initialText: base,
      onInterim: (fullText) => setLiveTranscript(fullText),
      onFinal: async (transcript) => {
        if (mode === 'register') {
          if (saveOnStopRef.current) {
            saveOnStopRef.current = false;
            await commitVoiceTextAsMemo(transcript);
          } else {
            // Do NOT auto-save half-baked speech on silence — keep in draft for review or "이어 말하기"
            setVoiceDraftText(transcript);
          }
        } else if (mode === 'query') {
          const result = queryMemosByVoice(transcript, memosRef.current);
          setVoiceQueryResult(result);
          setVoiceFeedback({
            type: 'query',
            transcript,
            filterLabel: result.filterLabel,
            count: result.matches.length,
            speechText: result.speechText,
          });
          showToast(
            result.matches.length > 0
              ? `🗣️ 메모 ${result.matches.length}건을 찾았습니다.`
              : '일치하는 메모가 없습니다.',
            result.matches.length > 0 ? 'success' : 'warn'
          );
          readAloud(result.speechText);
        }
      },
      onError: (msg) => {
        if (msg) showToast(msg, 'error');
      },
      onEnd: () => {
        setVoiceMode(null);
        setLiveTranscript('');
        recognitionRef.current = null;
      },
    });
  };

  const handleStopAndSaveNow = () => {
    saveOnStopRef.current = true;
    recognitionRef.current?.stop();
  };

  const handleStopToDraft = () => {
    saveOnStopRef.current = false;
    recognitionRef.current?.stop();
  };

  const handleCancelVoice = () => {
    saveOnStopRef.current = false;
    recognitionRef.current?.abort();
    setVoiceMode(null);
    setLiveTranscript('');
  };

  const handleTransferDraftToEditor = () => {
    const parsed = parseVoiceMemoRegistration(voiceDraftText);
    if (!parsed) return;
    setEditingId(null);
    setTitle(parsed.title);
    setContent(parsed.content);
    setCategory(parsed.category);
    setTagInput(parsed.tags.join(', '));
    setPinned(parsed.pinned);
    setColor('#FFFFFF');
    setChecklist([]);
    setEditorOpen(true);
    setVoiceDraftText('');
  };

  const draftPreview = useMemo(
    () => (voiceDraftText.trim() ? parseVoiceMemoRegistration(voiceDraftText) : null),
    [voiceDraftText]
  );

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

    setVoiceQueryResult(null);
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
    if (voiceFeedback?.memo?.id === memoItem.id) setVoiceFeedback(null);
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

  const handleReadMemoCard = (memoItem) => {
    const parts = [memoItem.title, memoItem.content !== memoItem.title ? memoItem.content : ''].filter(Boolean);
    if ((memoItem.checklist || []).length > 0) {
      parts.push(`체크리스트: ${memoItem.checklist.map((c) => c.text).join(', ')}`);
    }
    speakKorean(parts.join('. '), {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  };

  const filteredMemos = useMemo(() => {
    if (voiceQueryResult) {
      const matchedIds = new Set(voiceQueryResult.matches.map((m) => m.id));
      return memos
        .filter((m) => matchedIds.has(m.id))
        .sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return (b.updatedAt || '').localeCompare(a.updatedAt || '');
        });
    }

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
  }, [memos, activeCategory, search, voiceQueryResult]);

  return (
    <div className="module-stack">
      {/* 말로 등록 (연속 듣기 + 이어 말하기) / 말로 조회 패널 */}
      <section className="card voice-memo-card">
        <div className="card-top-row mb-8">
          <div>
            <h2 className="module-title">🎙️ 말로 메모 등록 · 조회</h2>
            <p className="module-sub">
              {sttSupported
                ? '연속 듣기 지원: 잠깐 쉬어도 끊기지 않고, 끝낸 뒤 이어 말하기가 가능합니다.'
                : '현재 브라우저는 음성 인식을 지원하지 않습니다 (Chrome/Safari/Edge HTTPS 권장)'}
            </p>
          </div>
          {isSpeaking && (
            <button
              type="button"
              className="btn btn-outline-danger btn-sm"
              onClick={() => {
                stopSpeaking();
                setIsSpeaking(false);
              }}
            >
              ⏹ 읽기 중지
            </button>
          )}
        </div>

        <div className="voice-btn-grid">
          <button
            type="button"
            className={`voice-action-btn register ${voiceMode === 'register' ? 'listening' : ''}`}
            disabled={!sttSupported}
            onClick={() => startVoiceAction('register', voiceDraftText)}
          >
            <span className="voice-action-icon">{voiceMode === 'register' ? '🔴' : '🎙️'}</span>
            <span className="voice-action-label">
              {voiceMode === 'register'
                ? '연속 듣기 중... (탭하여 확인)'
                : voiceDraftText
                ? '이어 말하기'
                : '말로 등록'}
            </span>
            <span className="voice-action-hint">완료 버튼을 누를 때까지 계속 듣습니다</span>
          </button>

          <button
            type="button"
            className={`voice-action-btn query ${voiceMode === 'query' ? 'listening' : ''}`}
            disabled={!sttSupported}
            onClick={() => startVoiceAction('query')}
          >
            <span className="voice-action-icon">{voiceMode === 'query' ? '🔴' : '🗣️'}</span>
            <span className="voice-action-label">
              {voiceMode === 'query' ? '듣는 중... (탭하여 검색)' : '말로 조회'}
            </span>
            <span className="voice-action-hint">예: "치과 메모 찾아줘"</span>
          </button>
        </div>

        {ttsSupported && (
          <div className="voice-options-row mt-8">
            <label className="pin-toggle small">
              <input
                type="checkbox"
                checked={voiceReadout}
                onChange={(e) => setVoiceReadout(e.target.checked)}
              />
              <span>🔊 등록/조회 결과 음성으로 읽기</span>
            </label>
          </div>
        )}

        {/* 실시간 음성 인식 박스 */}
        {voiceMode && (
          <div className="voice-live-box mt-8">
            <div className="voice-live-header">
              <span className="voice-pulse-dot" />
              <strong>
                {voiceMode === 'register'
                  ? '연속 듣기 중 — 잠깐 멈춰도 이어서 받아 적습니다'
                  : '찾을 메모를 말씀하세요...'}
              </strong>
              <button type="button" className="link-btn" onClick={handleCancelVoice}>
                취소
              </button>
            </div>
            <div className="voice-live-text">
              {liveTranscript || '음성을 기다리는 중입니다...'}
            </div>
            {voiceMode === 'register' && (
              <div className="btn-group mt-8">
                <button type="button" className="btn btn-outline btn-sm flex-1" onClick={handleStopToDraft}>
                  ⏸ 멈추고 확인
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm flex-1"
                  disabled={!liveTranscript.trim()}
                  onClick={handleStopAndSaveNow}
                >
                  ✅ 바로 저장
                </button>
              </div>
            )}
            {voiceMode === 'query' && (
              <div className="btn-group mt-8">
                <button type="button" className="btn btn-primary btn-sm flex-1" onClick={handleStopToDraft}>
                  🔍 검색 완료
                </button>
              </div>
            )}
          </div>
        )}

        {/* 음성 메모 초안 확인 & 이어 말하기 박스 */}
        {!voiceMode && voiceDraftText && (
          <div className="voice-draft-box mt-8">
            <div className="voice-result-top mb-6">
              <strong>📝 음성 메모 확인 (저장 전)</strong>
              {draftPreview && (
                <span className="cat-badge">
                  {draftPreview.pinned ? '📌 ' : ''}
                  {draftPreview.category}
                </span>
              )}
            </div>
            <textarea
              className="textarea mb-8"
              rows={3}
              value={voiceDraftText}
              onChange={(e) => setVoiceDraftText(e.target.value)}
              placeholder="인식된 음성 내용 — 수정하거나 이어 말하기로 추가할 수 있습니다"
            />
            <div className="btn-group">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => startVoiceAction('register', voiceDraftText)}
              >
                🎙️ 이어 말하기
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleTransferDraftToEditor}
              >
                ✏️ 상세 편집
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm flex-1"
                onClick={() => commitVoiceTextAsMemo(voiceDraftText)}
              >
                ✅ 메모 저장
              </button>
              <button
                type="button"
                className="btn btn-outline-danger btn-sm"
                onClick={() => setVoiceDraftText('')}
              >
                삭제
              </button>
            </div>
          </div>
        )}

        {/* 등록/조회 완료 결과 박스 */}
        {voiceFeedback && !voiceMode && (
          <div className={`voice-result-box mt-8 ${voiceFeedback.type}`}>
            <div className="voice-result-top">
              <span className="voice-heard">💬 "{voiceFeedback.transcript}"</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setVoiceFeedback(null);
                  if (voiceFeedback.type === 'query') setVoiceQueryResult(null);
                }}
                title="닫기"
              >
                ✕
              </button>
            </div>

            {voiceFeedback.type === 'register' && voiceFeedback.memo && (
              <div className="voice-result-body">
                <div>
                  ✅ <strong>[{voiceFeedback.memo.category}] {voiceFeedback.memo.title}</strong> 등록됨
                </div>
                <div className="btn-group mt-6">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => openEditMemo(voiceFeedback.memo)}
                  >
                    ✏️ 수정
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm"
                    onClick={async () => {
                      await removeMemo(voiceFeedback.memo.id);
                      setVoiceFeedback(null);
                      showToast('음성 등록을 취소했습니다.', 'info');
                    }}
                  >
                    ↩ 등록 취소
                  </button>
                </div>
              </div>
            )}

            {voiceFeedback.type === 'query' && (
              <div className="voice-result-body">
                <div>
                  🔍 조건 <strong>{voiceFeedback.filterLabel}</strong> · 검색 결과{' '}
                  <strong>{voiceFeedback.count}건</strong>
                </div>
                <div className="btn-group mt-6">
                  {ttsSupported && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() =>
                        speakKorean(voiceFeedback.speechText, {
                          onStart: () => setIsSpeaking(true),
                          onEnd: () => setIsSpeaking(false),
                        })
                      }
                    >
                      🔊 다시 듣기
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setVoiceQueryResult(null);
                      setVoiceFeedback(null);
                    }}
                  >
                    전체 메모 보기
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 메모 검색 및 직접 작성 헤더 */}
      <section className="card">
        <div className="card-top-row">
          <div>
            <h2 className="module-title">🗒️ 메모 목록</h2>
            <p className="module-sub">
              {voiceQueryResult
                ? `음성 조회 결과 ${filteredMemos.length}건 표시 중`
                : `총 ${memos.length}개의 메모 · AI 에이전트와 실시간 공유`}
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={openNewMemo}>
            + 직접 작성
          </button>
        </div>

        <input
          type="text"
          className="input mt-10"
          placeholder="메모 제목, 내용, #태그 검색..."
          value={search}
          onChange={(e) => {
            if (voiceQueryResult) setVoiceQueryResult(null);
            setSearch(e.target.value);
          }}
        />

        <div className="chip-row mt-8">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip ${!voiceQueryResult && activeCategory === cat ? 'active' : ''}`}
              onClick={() => {
                setVoiceQueryResult(null);
                setActiveCategory(cat);
              }}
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
          <p className="empty-text">
            {voiceQueryResult
              ? '음성 조회 조건에 맞는 메모가 없습니다. "전체 메모 보기"를 눌러 돌아가세요.'
              : '표시할 메모가 없습니다. "🎙️ 말로 등록" 또는 "+ 직접 작성"으로 메모를 추가해 보세요.'}
          </p>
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
                    {ttsSupported && (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => handleReadMemoCard(m)}
                        title="음성으로 듣기"
                      >
                        🔊
                      </button>
                    )}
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
