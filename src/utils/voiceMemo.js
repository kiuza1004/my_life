// 무료 브라우저 내장 Web Speech API (음성 인식 STT + 음성 합성 TTS) 기반
// 한국어 음성 메모 연속 등록(끊김 방지) / 이어 말하기 / 조회 파서 및 엔진

const KNOWN_CATEGORIES = ['업무', '개인', '아이디어', '할일', '건강', '일반'];

export const isSpeechRecognitionSupported = () => {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
};

export const isSpeechSynthesisSupported = () => {
  if (typeof window === 'undefined') return false;
  return Boolean(window.speechSynthesis && typeof window.SpeechSynthesisUtterance !== 'undefined');
};

const translateRecognitionError = (code) => {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return '마이크 권한이 허용되지 않았습니다. 브라우저 설정에서 마이크 권한을 허용해 주세요.';
    case 'no-speech':
      return '음성이 감지되지 않았습니다. 마이크에 가까이 대고 다시 말씀해 주세요.';
    case 'audio-capture':
      return '사용 가능한 마이크 장치를 찾을 수 없습니다.';
    case 'network':
      return '음성 인식 서버와 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.';
    case 'aborted':
      return '';
    default:
      return `음성 인식 중 오류가 발생했습니다 (${code || 'unknown'}).`;
  }
};

const joinTranscript = (a, b) => {
  const left = (a || '').trim();
  const right = (b || '').trim();
  if (!left) return right;
  if (!right) return left;
  if (left.endsWith(right)) return left;
  return `${left} ${right}`;
};

/**
 * 한국어 음성 인식 시작
 * @param {object} opts
 * @param {boolean} [opts.continuous=false] true면 사용자가 stop() 호출할 때까지 잠깐 멈춰도 끊지 않고 자동 이어듣기
 * @param {string} [opts.initialText=''] 이어 말하기 시 기존 누적 텍스트
 * @param {(fullText: string, interimPart: string) => void} [opts.onInterim]
 * @param {(finalText: string) => void} [opts.onFinal]
 * @param {(msg: string) => void} [opts.onError]
 * @param {() => void} [opts.onEnd]
 */
export const startKoreanRecognition = ({
  continuous = false,
  initialText = '',
  onInterim,
  onFinal,
  onError,
  onEnd,
} = {}) => {
  if (!isSpeechRecognitionSupported()) {
    onError?.('이 브라우저는 음성 인식을 지원하지 않습니다. Chrome, Edge 또는 Safari(HTTPS)를 이용해 주세요.');
    onEnd?.();
    return null;
  }

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

  let committed = String(initialText || '').trim();
  let manualStop = false;
  let aborted = false;
  let finished = false;
  let fatalError = false;
  let activeRec = null;
  let restartTimer = null;
  let restartCount = 0;
  const MAX_AUTO_RESTARTS = 25;

  const finalize = () => {
    if (finished) return;
    finished = true;
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (!aborted && committed.trim()) {
      onFinal?.(committed.trim());
    }
    onEnd?.();
  };

  const launchSession = () => {
    if (aborted || manualStop || finished) {
      finalize();
      return;
    }

    const recognition = new SpeechRec();
    activeRec = recognition;
    recognition.lang = 'ko-KR';
    recognition.interimResults = true;
    recognition.continuous = Boolean(continuous);
    recognition.maxAlternatives = 1;

    let sessionFinal = '';
    let sessionInterim = '';
    let lastSegment = '';

    recognition.onresult = (event) => {
      let nextFinal = '';
      let nextInterim = '';
      let prevSeg = '';

      // Rebuild from 0 to avoid Android Chrome duplicate resultIndex quirk
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = (res[0]?.transcript || '').trim();
        if (!piece) continue;
        if (res.isFinal) {
          if (piece !== prevSeg) {
            nextFinal = joinTranscript(nextFinal, piece);
            prevSeg = piece;
          }
        } else {
          nextInterim = joinTranscript(nextInterim, piece);
        }
      }

      sessionFinal = nextFinal;
      sessionInterim = nextInterim;
      lastSegment = prevSeg;

      const combined = joinTranscript(committed, joinTranscript(sessionFinal, sessionInterim));
      if (combined) {
        onInterim?.(combined, sessionInterim);
      }
    };

    recognition.onerror = (event) => {
      const code = event.error;
      // In continuous mode, a brief pause ("no-speech") should NOT abort or spam an error
      if (continuous && code === 'no-speech' && !manualStop && !aborted) {
        return;
      }
      if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
        fatalError = true;
      }
      const msg = translateRecognitionError(code);
      if (msg) onError?.(msg);
    };

    recognition.onend = () => {
      if (aborted || finished) return;

      // Commit whatever speech was recognized in this session (including pending interim if stopped cleanly)
      const sessionText = sessionFinal || ((manualStop || continuous) ? sessionInterim : '');
      if (sessionText) {
        committed = joinTranscript(committed, sessionText);
      }
      void lastSegment;

      if (continuous && !manualStop && !fatalError && restartCount < MAX_AUTO_RESTARTS) {
        restartCount += 1;
        onInterim?.(committed, '');
        restartTimer = setTimeout(() => {
          launchSession();
        }, 120);
        return;
      }

      finalize();
    };

    try {
      recognition.start();
    } catch (err) {
      fatalError = true;
      onError?.(err?.message || '음성 인식을 시작할 수 없습니다.');
      finalize();
    }
  };

  launchSession();

  return {
    stop: () => {
      manualStop = true;
      if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
        finalize();
        return;
      }
      try {
        activeRec?.stop();
      } catch {
        finalize();
      }
    },
    abort: () => {
      aborted = true;
      manualStop = true;
      if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
      }
      try {
        activeRec?.abort();
      } catch {}
      finalize();
    },
    getCurrentText: () => committed,
  };
};

export const stopSpeaking = () => {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {}
};

export const speakKorean = (text, { onStart, onEnd } = {}) => {
  if (!isSpeechSynthesisSupported() || !text) {
    onEnd?.();
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new window.SpeechSynthesisUtterance(String(text));
    utter.lang = 'ko-KR';
    utter.rate = 1.05;
    utter.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices?.() || [];
    const koVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('ko'));
    if (koVoice) utter.voice = koVoice;

    utter.onstart = () => onStart?.();
    utter.onend = () => onEnd?.();
    utter.onerror = () => onEnd?.();

    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
};

// ── 음성 메모 등록 파서 ───────────────────────────────────────────────────
export const parseVoiceMemoRegistration = (rawTranscript) => {
  const original = String(rawTranscript || '').trim();
  if (!original) return null;

  let working = original;
  let category = '일반';
  let pinned = false;
  const tags = ['음성메모'];

  working = working
    .replace(/^(?:새\s*)?메모\s*(?:등록|추가|저장|작성)?(?:해\s*줘|해줘|해주세요|해)?\s*[:\-]?\s*/i, '')
    .trim();

  if (/^(?:상단\s*)?(?:중요\s*)?고정\s*(?:메모)?\s+/i.test(working)) {
    pinned = true;
    working = working.replace(/^(?:상단\s*)?(?:중요\s*)?고정\s*(?:메모)?\s+/i, '').trim();
  } else if (/(?:상단\s*)?고정(?:해\s*줘|해줘|해)?$/i.test(working)) {
    pinned = true;
    working = working.replace(/(?:상단\s*)?고정(?:해\s*줘|해줘|해)?$/i, '').trim();
  }

  const normalizedWorking = working.replace(/^할\s*일/, '할일');
  for (const cat of KNOWN_CATEGORIES) {
    const re = new RegExp(`^${cat}\\s*(?:카테고리|메모|노트)?\\s*[:\\-]?\\s+`, 'i');
    if (re.test(normalizedWorking)) {
      category = cat;
      working = normalizedWorking.replace(re, '').trim();
      break;
    }
  }

  const tagMatch = working.match(/\s+태그\s+(.+)$/);
  if (tagMatch) {
    const extraTags = tagMatch[1]
      .split(/[,\s#]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const t of extraTags) {
      if (!tags.includes(t)) tags.push(t);
    }
    working = working.slice(0, tagMatch.index).trim();
  }

  working = working
    .replace(/\s*(?:이라고|라고)?\s*(?:메모|등록|저장|추가)(?:해\s*줘|해줘|해주세요|해)?$/i, '')
    .trim();

  if (!working) working = original;

  let title = '';
  let content = '';

  const explicitMatch = working.match(/^제목\s*[:\-]?\s*(.+?)\s+내용\s*[:\-]?\s*(.+)$/);
  if (explicitMatch) {
    title = explicitMatch[1].trim();
    content = explicitMatch[2].trim();
  } else if (/[:\-–]/.test(working)) {
    const splitIdx = working.search(/[:\-–]/);
    const left = working.slice(0, splitIdx).trim();
    const right = working.slice(splitIdx + 1).trim();
    if (left && right) {
      title = left.slice(0, 40);
      content = right;
    } else {
      title = working.slice(0, 26);
      content = working;
    }
  } else if (working.length <= 24) {
    title = working;
    content = working;
  } else {
    const words = working.split(/\s+/);
    let head = '';
    for (const w of words) {
      if ((head + ' ' + w).trim().length > 20 && head) break;
      head = (head + ' ' + w).trim();
    }
    title = head || working.slice(0, 20);
    content = working;
  }

  return {
    title,
    content,
    category,
    tags,
    pinned,
    color: '#FFFFFF',
    checklist: [],
    rawTranscript: original,
  };
};

// ── 음성 메모 조회 엔진 ───────────────────────────────────────────────────
const STOP_WORDS = new Set([
  '메모', '노트', '기록', '내용', '목록', '리스트', '관련', '대한', '들어간', '포함된', '포함',
  '찾아줘', '찾아', '찾아봐', '검색해줘', '검색해', '검색', '조회해줘', '조회해', '조회',
  '보여줘', '보여', '알려줘', '알려', '읽어줘', '읽어', '말해줘', '뭐야', '뭐였지', '있어',
  '있나', '좀', '줘', '해줘', '해주세요', '어디', '무슨', '어떤', '내가', '적은', '쓴', '저장한',
  '카테고리',
]);

const stripKoreanParticle = (token) => {
  if (token.length <= 1) return token;
  return token.replace(/(에서|으로|로|은|는|이|가|을|를|의|에|와|과|도|만|꺼|거)$/g, '') || token;
};

export const queryMemosByVoice = (rawTranscript, memos = []) => {
  const original = String(rawTranscript || '').trim();
  if (!original) {
    return {
      query: '',
      filterLabel: '',
      matches: [],
      speechText: '조회할 내용을 말씀해 주세요.',
    };
  }

  const normalized = original.replace(/할\s*일/g, '할일');
  const pinnedOnly = /(?:고정|중요한?)\s*(?:메모|노트|목록)?/.test(normalized);
  const wantAll = /(?:전체|모든|다|최근)\s*(?:메모|노트|목록)?/.test(normalized) && !pinnedOnly;

  let explicitCategoryPhrase = false;
  let categoryFilter = null;
  for (const cat of KNOWN_CATEGORIES) {
    if (new RegExp(`(?:^|\\s)${cat}\\s*카테고리`).test(normalized)) {
      categoryFilter = cat;
      explicitCategoryPhrase = true;
      break;
    }
    if (new RegExp(`(?:^|\\s)${cat}(?:\\s|메모|노트|$)`).test(normalized)) {
      categoryFilter = cat;
      break;
    }
  }

  // Keep both raw token & stripped token so 2-char Korean nouns ("치과", "포도", "사과") are never mangled
  const rawWords = normalized
    .replace(/[?!.,'"]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);

  const keywordPairs = [];
  for (const raw of rawWords) {
    const stripped = stripKoreanParticle(raw);
    if (STOP_WORDS.has(raw) || STOP_WORDS.has(stripped)) continue;
    if (pinnedOnly && /^(?:고정|중요|중요한)$/.test(stripped)) continue;
    if (wantAll && /^(?:전체|모든|다|최근)$/.test(stripped)) continue;
    if (categoryFilter && (raw === categoryFilter || stripped === categoryFilter)) {
      continue;
    }
    keywordPairs.push({
      raw: raw.toLowerCase(),
      stripped: stripped.length >= 2 ? stripped.toLowerCase() : raw.toLowerCase(),
    });
  }

  // Strict category filter ONLY when user explicitly said "<cat> 카테고리" OR gave no extra keywords
  const strictCategoryOnly = Boolean(categoryFilter) && (explicitCategoryPhrase || keywordPairs.length === 0);

  const sorted = [...memos].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
  });

  let candidates = sorted;
  if (pinnedOnly) candidates = candidates.filter((m) => m.pinned);
  if (strictCategoryOnly) {
    candidates = candidates.filter((m) => m.category === categoryFilter);
  }

  // Include soft category term in search if user gave extra keywords (so "업무 미팅" finds memos in "일반" too!)
  const searchTerms = [...keywordPairs];
  if (categoryFilter && !strictCategoryOnly) {
    searchTerms.push({ raw: categoryFilter.toLowerCase(), stripped: categoryFilter.toLowerCase() });
  }

  let matches = candidates;

  if (searchTerms.length > 0) {
    const scoreMemo = (m) => {
      const titleL = (m.title || '').toLowerCase();
      const contentL = (m.content || '').toLowerCase();
      const tagsL = (m.tags || []).join(' ').toLowerCase();
      const checkL = (m.checklist || []).map((c) => c.text).join(' ').toLowerCase();
      const catL = (m.category || '').toLowerCase();
      const combined = `${titleL} ${contentL} ${tagsL} ${checkL} ${catL}`;

      let matchedCount = 0;
      let score = 0;
      for (const term of searchTerms) {
        const hitRaw = combined.includes(term.raw);
        const hitStripped = term.stripped !== term.raw && combined.includes(term.stripped);
        if (hitRaw || hitStripped) {
          matchedCount += 1;
          const base = hitRaw ? 2 : 1;
          score += titleL.includes(term.raw) || titleL.includes(term.stripped)
            ? base + 3
            : tagsL.includes(term.raw) || tagsL.includes(term.stripped)
            ? base + 2
            : base;
        }
      }
      return { matchedCount, score };
    };

    const scored = candidates.map((m) => ({ m, ...scoreMemo(m) }));
    const allMatch = scored.filter((x) => x.matchedCount === searchTerms.length);
    const anyMatch = scored.filter((x) => x.matchedCount > 0);
    const picked = allMatch.length > 0 ? allMatch : anyMatch;
    matches = picked
      .sort((a, b) => b.matchedCount - a.matchedCount || b.score - a.score)
      .map((x) => x.m);
  }

  const labelParts = [];
  if (pinnedOnly) labelParts.push('고정');
  if (categoryFilter) labelParts.push(categoryFilter);
  if (keywordPairs.length > 0) labelParts.push(keywordPairs.map((k) => k.stripped).join(' '));
  const filterLabel = labelParts.length > 0 ? labelParts.join(' · ') : '전체 메모';

  let speechText = '';
  if (matches.length === 0) {
    speechText = `${filterLabel} 조건과 일치하는 메모를 찾지 못했습니다.`;
  } else {
    const top = matches.slice(0, 3);
    const readItems = top.map((m, idx) => {
      const titlePart = m.title || '제목 없음';
      const bodyPart =
        m.content && m.content !== m.title
          ? m.content.slice(0, 60)
          : (m.checklist || []).length > 0
          ? `체크리스트 ${m.checklist.map((c) => c.text).slice(0, 3).join(', ')}`
          : '';
      return `${idx + 1}번, ${titlePart}${bodyPart ? `. ${bodyPart}` : ''}.`;
    });
    const extra = matches.length > 3 ? ` 외 ${matches.length - 3}건이 화면에 표시되었습니다.` : '';
    speechText = `${filterLabel} 메모 ${matches.length}건을 찾았습니다. ${readItems.join(' ')}${extra}`;
  }

  return {
    query: original,
    filterLabel,
    keywords: keywordPairs.map((k) => k.stripped),
    categoryFilter,
    pinnedOnly,
    matches,
    speechText,
  };
};
