import React, { useState, useRef, useEffect } from 'react';
import dayjs from 'dayjs';
import { useApp } from '../../context/AppContext';
import { runLocalAiCommand, runGeminiAssistant } from '../../utils/aiAssistant';
import {
  buildDailySeries,
  toDisplayWeight,
  unitLabel,
  fmtWeight,
} from '../../utils/weightUtils';
import {
  isSpeechRecognitionSupported,
  startKoreanRecognition,
} from '../../utils/voiceMemo';

const QUICK_PROMPTS = [
  '오늘 브리핑',
  '이번 주 일정 알려줘',
  '체중 통계 알려줘',
  '메모 목록 보여줘',
  '내일 오후 3시 치과 예약 추가해줘',
  '오늘 몸무게 72.5kg 기록해줘',
];

function renderFormattedText(text) {
  return String(text || '')
    .split('\n')
    .map((line, idx) => {
      const parts = line.split(/(\*\*[^*]+\*\*)/g);
      return (
        <div key={idx} className="chat-line">
          {parts.map((part, pIdx) =>
            part.startsWith('**') && part.endsWith('**') ? (
              <strong key={pIdx}>{part.slice(2, -2)}</strong>
            ) : (
              <span key={pIdx}>{part}</span>
            )
          )}
        </div>
      );
    });
}

export default function AiAssistantSection({ onGoSettings }) {
  const {
    data,
    schedules,
    memos,
    weights,
    weightGoal,
    aiLogs,
    today,
    settings,
    aiMessages,
    setAiMessages,
    createSchedule,
    editSchedule,
    removeSchedule,
    createMemo,
    addWeight,
    upsertWeightByDate,
    showToast,
  } = useApp();

  const hasGemini = Boolean(settings.geminiApiKey?.trim());
  const sttSupported = isSpeechRecognitionSupported();

  const defaultWelcome = {
    id: 'welcome',
    role: 'assistant',
    text: hasGemini
      ? '🤖 **Gemini AI 비서 모드**가 활성화되어 있습니다. 일정·메모·체중 조회, 등록, 완료 체크를 자연스럽게 요청하세요.'
      : '🤖 **로컬 AI 비서 (무료 오프라인 모드)**입니다.\n아래 빠른 버튼을 누르거나 자연어/음성으로 일정·메모·체중을 입력해 보세요.\n외부 AI 에이전트(Antigravity/Claude MCP)가 수정한 내용도 실시간으로 반영됩니다.',
    time: dayjs().format('HH:mm'),
  };

  const messages = aiMessages && aiMessages.length > 0 ? aiMessages : [defaultWelcome];
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const bottomRef = useRef(null);
  const recRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, busy]);

  useEffect(() => {
    return () => {
      recRef.current?.abort();
    };
  }, []);

  const todaySched = schedules.filter((s) => s.date === today);
  const undoneToday = todaySched.filter((s) => !s.completed).length;

  const unit = weightGoal?.unit === 'lb' ? 'lb' : 'kg';
  const u = unitLabel(unit);
  const dailyWeights = buildDailySeries(weights);
  const latestWeight = dailyWeights[dailyWeights.length - 1] || null;

  const handleSend = async (customText) => {
    const prompt = (customText ?? input).trim();
    if (!prompt || busy) return;

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: prompt,
      time: dayjs().format('HH:mm'),
    };
    const nextHistory = [...messages, userMsg];
    setAiMessages(nextHistory);
    setInput('');
    setBusy(true);

    const ctx = {
      data,
      today,
      actions: {
        createSchedule,
        updateSchedule: editSchedule,
        deleteSchedule: removeSchedule,
        createMemo,
        addWeight,
        upsertWeightByDate,
      },
    };

    try {
      let reply;
      if (hasGemini) {
        reply = await runGeminiAssistant(prompt, nextHistory, ctx, {
          apiKey: settings.geminiApiKey.trim(),
          model: settings.geminiModel || 'gemini-2.5-flash',
        });
      } else {
        reply = await runLocalAiCommand(prompt, ctx);
      }

      setAiMessages((prev) => {
        const base = prev && prev.length > 0 ? prev : nextHistory;
        return [
          ...base,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: reply,
            time: dayjs().format('HH:mm'),
          },
        ];
      });
    } catch (err) {
      setAiMessages((prev) => {
        const base = prev && prev.length > 0 ? prev : nextHistory;
        return [
          ...base,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: `⚠️ 오류: ${err.message}\n(설정에서 API 키를 확인하거나 비워두면 무료 로컬 모드로 전환됩니다.)`,
            time: dayjs().format('HH:mm'),
          },
        ];
      });
    } finally {
      setBusy(false);
    }
  };

  const handleVoiceToggle = () => {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    setListening(true);
    recRef.current = startKoreanRecognition({
      continuous: false,
      onInterim: (text) => setInput(text),
      onFinal: (text) => {
        setInput(text);
        handleSend(text);
      },
      onError: (msg) => {
        if (msg) showToast(msg, 'error');
      },
      onEnd: () => {
        setListening(false);
        recRef.current = null;
      },
    });
  };

  return (
    <div className="module-stack">
      <section className="card">
        <div className="card-top-row mb-8">
          <div>
            <h2 className="module-title">🤖 AI 일정 · 라이프 비서</h2>
            <p className="module-sub">
              {hasGemini
                ? `Gemini API 모드 (${settings.geminiModel || 'gemini-2.5-flash'})`
                : '무료 로컬 명령 모드 · 외부 MCP 에이전트 실시간 연동'}
            </p>
          </div>
          <div className="btn-group">
            {messages.length > 1 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setAiMessages([defaultWelcome])}
              >
                대화 초기화
              </button>
            )}
            <button type="button" className="btn btn-outline btn-sm" onClick={onGoSettings}>
              ⚙️ AI/MCP 설정
            </button>
          </div>
        </div>

        <div className="briefing-strip">
          <div className="briefing-pill">
            <span>오늘 일정</span>
            <strong>{todaySched.length}건 (미완료 {undoneToday})</strong>
          </div>
          <div className="briefing-pill">
            <span>고정 메모</span>
            <strong>{memos.filter((m) => m.pinned).length}건</strong>
          </div>
          <div className="briefing-pill">
            <span>최근 체중</span>
            <strong>
              {latestWeight
                ? `${fmtWeight(toDisplayWeight(latestWeight.kg, unit))}${u}`
                : '--'}
            </strong>
          </div>
        </div>
      </section>

      <section className="card chat-card">
        <div className="chip-row mb-10">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              className="chip"
              disabled={busy}
              onClick={() => handleSend(q)}
            >
              {q}
            </button>
          ))}
        </div>

        <div className="chat-messages">
          {messages.map((m) => (
            <div key={m.id} className={`chat-bubble-row ${m.role}`}>
              <div className={`chat-bubble ${m.role}`}>
                {renderFormattedText(m.text)}
                <span className="chat-time">{m.time}</span>
              </div>
            </div>
          ))}
          {busy && (
            <div className="chat-bubble-row assistant">
              <div className="chat-bubble assistant">처리 중...</div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          className="chat-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          {sttSupported && (
            <button
              type="button"
              className={`btn btn-sm ${listening ? 'btn-danger' : 'btn-outline'}`}
              onClick={handleVoiceToggle}
              disabled={busy}
              title="음성으로 명령 입력"
            >
              {listening ? '🔴' : '🎙️'}
            </button>
          )}
          <input
            type="text"
            className="input flex-1"
            placeholder="예: 내일 오후 2시 회의 일정 추가해줘 / 오늘 브리핑"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !input.trim()}>
            전송
          </button>
        </form>
      </section>

      <section className="card">
        <div className="section-subtitle mb-8">
          📡 AI 에이전트 최근 활동 내역 ({aiLogs.length})
        </div>
        {aiLogs.length === 0 ? (
          <p className="empty-text">
            아직 AI 에이전트가 변경한 기록이 없습니다. Antigravity / Claude MCP 또는 위 채팅에서 일정을 추가하면 여기에 기록됩니다.
          </p>
        ) : (
          <div className="log-list">
            {aiLogs.slice(0, 15).map((log) => (
              <div key={log.id} className="log-row">
                <span className="ai-tag">{log.actor}</span>
                <span className="log-summary flex-1">{log.summary}</span>
                <span className="muted small">
                  {dayjs(log.timestamp).format('MM/DD HH:mm')}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
