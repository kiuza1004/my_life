// 무료 브라우저 내장 Web Speech API (음성 인식 STT + 음성 합성 TTS) 기반
// 한국어 음성 메모 등록/조회 파서 및 엔진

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

export const startKoreanRecognition = ({ onInterim, onFinal, onError, onEnd }) => {
  if (!isSpeechRecognitionSupported()) {
    onError?.('이 브라우저는 음성 인식을 지원하지 않습니다. Chrome, Edge 또는 Safari(HTTPS)를 이용해 주세요.');
    onEnd?.();
    return null;
  }

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recognition = new SpeechRec();
  recognition.lang = 'ko-KR';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  let finalText = '';
  let finished = false;

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const piece = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) {
        finalText += piece;
      } else {
        interim += piece;
      }
    }
    const combined = (finalText + interim).trim();
    if (combined) onInterim?.(combined);
  };

  recognition.onerror = (event) => {
    const msg = translateRecognitionError(event.error);
    if (msg) onError?.(msg);
  };

  recognition.onend = () => {
    if (finished) return;
    finished = true;
    const cleaned = finalText.trim();
    if (cleaned) {
      onFinal?.(cleaned);
    }
    onEnd?.();
  };

  try {
    recognition.start();
  } catch (err) {
    onError?.(err?.message || '음성 인식을 시작할 수 없습니다.');
    onEnd?.();
    return null;
  }

  return {
    stop: () => {
      try { recognition.stop(); } catch {}
    },
    abort: () => {
      finished = true;
      try { recognition.abort(); } catch {}
      onEnd?.();
    },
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

  // 1. 앞부분 안내어 정리 ("메모 등록해줘", "새 메모", "메모 추가" 등)
  working = working
    .replace(/^(?:새\s*)?메모\s*(?:등록|추가|저장|작성)(?:해\s*줘|해줘|해주세요|해)?\s*[:\-]?\s*/i, '')
    .trim();

  // 2. 고정 키워드 감지 ("고정 메모 ...", "중요 고정 ...", "... 상단 고정해줘")
  if (/^(?:상단\s*)?(?:중요\s*)?고정\s*(?:메모)?\s+/i.test(working)) {
    pinned = true;
    working = working.replace(/^(?:상단\s*)?(?:중요\s*)?고정\s*(?:메모)?\s+/i, '').trim();
  } else if (/(?:상단\s*)?고정(?:해\s*줘|해줘|해)?$/i.test(working)) {
    pinned = true;
    working = working.replace(/(?:상단\s*)?고정(?:해\s*줘|해줘|해)?$/i, '').trim();
  }

  // 3. 카테고리 감지 (예: "업무 메모 ...", "건강 카테고리 ...", "할 일 메모 ...")
  const normalizedWorking = working.replace(/^할\s*일/, '할일');
  for (const cat of KNOWN_CATEGORIES) {
    const re = new RegExp(`^${cat}\\s*(?:카테고리|메모|노트)?\\s*[:\\-]?\\s+`, 'i');
    if (re.test(normalizedWorking)) {
      category = cat;
      working = normalizedWorking.replace(re, '').trim();
      break;
    }
  }

  // 4. 끝부분 태그 추출 (예: "... 태그 장보기 마트")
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

  // 5. 끝부분 종결어 정리 ("... 라고 저장해줘", "... 등록해줘", "... 메모해줘")
  working = working
    .replace(/\s*(?:이라고|라고)?\s*(?:메모|등록|저장|추가)(?:해\s*줘|해줘|해주세요|해)?$/i, '')
    .trim();

  if (!working) working = original;

  // 6. 제목 / 내용 분리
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
    // 첫 어절/구절을 제목으로, 전체 발언을 내용으로 보존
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

  // 카테고리 필터 감지
  let categoryFilter = null;
  for (const cat of KNOWN_CATEGORIES) {
    if (new RegExp(`(?:^|\\s)${cat}(?:\\s|카테고리|메모|$)`).test(normalized)) {
      categoryFilter = cat;
      break;
    }
  }

  // 키워드 토큰 추출
  const rawTokens = normalized
    .replace(/[?!.,'"]/g, ' ')
    .split(/\s+/)
    .map((t) => stripKoreanParticle(t.trim()))
    .filter((t) => t.length > 0 && !STOP_WORDS.has(t));

  const keywords = rawTokens.filter((t) => {
    if (categoryFilter && t === categoryFilter) return false;
    if (pinnedOnly && /^(?:고정|중요|중요한)$/.test(t)) return false;
    if (wantAll && /^(?:전체|모든|다|최근)$/.test(t)) return false;
    return true;
  });

  // 기본 정렬: 고정 우선 + 최신 수정순
  const sorted = [...memos].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
  });

  let candidates = sorted;
  if (pinnedOnly) candidates = candidates.filter((m) => m.pinned);
  if (categoryFilter) candidates = candidates.filter((m) => m.category === categoryFilter);

  let matches = candidates;

  if (keywords.length > 0) {
    const scoreMemo = (m) => {
      const titleL = (m.title || '').toLowerCase();
      const contentL = (m.content || '').toLowerCase();
      const tagsL = (m.tags || []).join(' ').toLowerCase();
      const checkL = (m.checklist || []).map((c) => c.text).join(' ').toLowerCase();
      const combined = `${titleL} ${contentL} ${tagsL} ${checkL} ${(m.category || '').toLowerCase()}`;

      let matchedCount = 0;
      let score = 0;
      for (const kw of keywords) {
        const k = kw.toLowerCase();
        if (combined.includes(k)) {
          matchedCount += 1;
          score += titleL.includes(k) ? 3 : tagsL.includes(k) ? 2 : 1;
        }
      }
      return { matchedCount, score };
    };

    const scored = candidates.map((m) => ({ m, ...scoreMemo(m) }));
    const allMatch = scored.filter((x) => x.matchedCount === keywords.length);
    const anyMatch = scored.filter((x) => x.matchedCount > 0);
    const picked = allMatch.length > 0 ? allMatch : anyMatch;
    matches = picked
      .sort((a, b) => b.matchedCount - a.matchedCount || b.score - a.score)
      .map((x) => x.m);
  }

  const labelParts = [];
  if (pinnedOnly) labelParts.push('고정');
  if (categoryFilter) labelParts.push(categoryFilter);
  if (keywords.length > 0) labelParts.push(keywords.join(' '));
  const filterLabel = labelParts.length > 0 ? labelParts.join(' · ') : '전체 메모';

  // 음성 안내 문장 생성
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
    keywords,
    categoryFilter,
    pinnedOnly,
    matches,
    speechText,
  };
};
