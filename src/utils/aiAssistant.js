import dayjs from 'dayjs';
import {
  buildDailySeries,
  toDisplayWeight,
  toStorageKg,
  unitLabel,
  fmtWeight,
  MIN_WEIGHT_KG,
  MAX_WEIGHT_KG,
} from './weightUtils';

/**
 * Dual-mode In-App AI Assistant:
 * 1) Free Local Korean Command Parser (works offline with $0 and NO API key)
 * 2) Optional Free Gemini API Mode with full Function Calling (user provides own Gemini API key)
 */

const parseKoreanDate = (text, todayStr) => {
  const base = dayjs(todayStr);
  if (/오늘/.test(text)) return base.format('YYYY-MM-DD');
  if (/내일모레|모레/.test(text)) return base.add(2, 'day').format('YYYY-MM-DD');
  if (/내일/.test(text)) return base.add(1, 'day').format('YYYY-MM-DD');
  if (/어제/.test(text)) return base.subtract(1, 'day').format('YYYY-MM-DD');

  const isoMatch = text.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${String(isoMatch[2]).padStart(2, '0')}-${String(isoMatch[3]).padStart(2, '0')}`;
  }

  const mdMatch = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (mdMatch) {
    return `${base.year()}-${String(mdMatch[1]).padStart(2, '0')}-${String(mdMatch[2]).padStart(2, '0')}`;
  }

  const slashMatch = text.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (slashMatch) {
    return `${base.year()}-${String(slashMatch[1]).padStart(2, '0')}-${String(slashMatch[2]).padStart(2, '0')}`;
  }

  return null;
};

const parseKoreanTime = (text) => {
  const colonMatch = text.match(/(오전|오후|저녁|밤)?\s*(\d{1,2}):(\d{2})/);
  if (colonMatch) {
    let h = Number(colonMatch[2]);
    const m = Number(colonMatch[3]);
    if (/(오후|저녁|밤)/.test(colonMatch[1] || '') && h < 12) h += 12;
    if (colonMatch[1] === '오전' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  const krMatch = text.match(/(오전|오후|저녁|밤|아침)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|\s*반)?/);
  if (krMatch) {
    let h = Number(krMatch[2]);
    let m = 0;
    if (krMatch[3]) m = Number(krMatch[3]);
    else if (krMatch[0].includes('반')) m = 30;
    if (/(오후|저녁|밤)/.test(krMatch[1] || '') && h < 12) h += 12;
    if (krMatch[1] === '오전' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  return null;
};

const formatBriefingText = (data, targetDate, days = 7) => {
  const base = dayjs(targetDate);
  const endStr = base.add(days - 1, 'day').format('YYYY-MM-DD');

  const todayList = data.schedules.filter((s) => s.date === targetDate);
  const upcoming = data.schedules
    .filter((s) => s.date > targetDate && s.date <= endStr)
    .sort((a, b) => a.date.localeCompare(b.date));

  const lines = [`📅 **${targetDate} 기준 브리핑**`];

  if (todayList.length === 0) {
    lines.push('\n• 오늘 등록된 일정이 없습니다.');
  } else {
    lines.push(`\n**오늘 일정 (${todayList.length}건)**`);
    for (const s of todayList) {
      const check = s.completed ? '✅' : '⬜';
      const time = s.alarmEnabled && s.alarmTime ? ` [🔔 ${s.alarmTime}]` : '';
      lines.push(`• ${check} ${s.memo}${time}`);
    }
  }

  if (upcoming.length > 0) {
    lines.push(`\n**다가오는 ${days}일 일정 (${upcoming.length}건)**`);
    for (const s of upcoming.slice(0, 10)) {
      const time = s.alarmEnabled && s.alarmTime ? ` (${s.alarmTime})` : '';
      lines.push(`• ${s.date}: ${s.memo}${time}`);
    }
  }

  // Anniversaries in range
  const annivs = [];
  for (let i = 0; i < days; i++) {
    const d = base.add(i, 'day');
    for (const a of data.anniversaries) {
      if (a.month === d.month() + 1 && a.day === d.date()) {
        annivs.push(`${d.format('MM/DD')} ${a.content}`);
      }
    }
  }
  if (annivs.length > 0) {
    lines.push(`\n🎉 **다가오는 기념일**: ${annivs.join(', ')}`);
  }

  // Pinned memos
  const pinned = data.memos.filter((m) => m.pinned);
  if (pinned.length > 0) {
    lines.push(`\n📌 **고정 메모 (${pinned.length}건)**: ${pinned.map((m) => m.title || m.content.slice(0, 20)).join(', ')}`);
  }

  // Weight summary (aligned with WeightManager daily series & unit)
  const unit = data.weightGoal?.unit === 'lb' ? 'lb' : 'kg';
  const u = unitLabel(unit);
  const dailySeries = buildDailySeries(data.weights);
  if (dailySeries.length > 0) {
    const latest = dailySeries[dailySeries.length - 1];
    const prev = dailySeries[dailySeries.length - 2];
    const diff = prev ? latest.kg - prev.kg : null;
    const diffStr =
      diff != null
        ? ` (직전 대비 ${diff > 0 ? '+' : ''}${fmtWeight(toDisplayWeight(diff, unit))}${u})`
        : '';
    const goalStr =
      data.weightGoal?.targetWeight != null
        ? ` · 목표까지 ${fmtWeight(toDisplayWeight(Math.abs(latest.kg - data.weightGoal.targetWeight), unit))}${u}`
        : '';
    lines.push(
      `\n⚖️ **최근 체중**: ${fmtWeight(toDisplayWeight(latest.kg, unit))}${u} (${latest.date})${diffStr}${goalStr}`
    );
  }

  return lines.join('\n');
};

// ── Mode 1: Free Local Korean Parser ──────────────────────────────────────
export const runLocalAiCommand = async (prompt, context) => {
  const { data, today, actions } = context;
  const text = prompt.trim();

  // 1. Add weight (daily upsert + kg/lb support)
  const weightMatch = text.match(/(?:체중|몸무게)\s*(?:기록|추가|등록|입력)?[:\s]*(\d{2,3}(?:\.\d)?)\s*(kg|킬로|lb|파운드)?/i)
    || text.match(/(\d{2,3}(?:\.\d)?)\s*(kg|킬로|lb|파운드)\s*(?:체중|몸무게)?\s*(?:기록|추가|등록|저장)?/i);
  if (weightMatch) {
    const rawVal = Number(weightMatch[1]);
    const unitToken = (weightMatch[2] || '').toLowerCase();
    const userUnit = data.weightGoal?.unit === 'lb' ? 'lb' : 'kg';
    const inputUnit = /(lb|파운드)/.test(unitToken)
      ? 'lb'
      : /(kg|킬로)/.test(unitToken)
      ? 'kg'
      : userUnit;
    const kg = toStorageKg(rawVal, inputUnit);
    if (!Number.isFinite(kg) || kg < MIN_WEIGHT_KG || kg > MAX_WEIGHT_KG) {
      return `⚖️ 체중 범위(20~300kg)를 벗어났습니다: ${rawVal}${inputUnit}`;
    }
    const date = parseKoreanDate(text, today) || today;
    const saved = actions.upsertWeightByDate
      ? await actions.upsertWeightByDate(date, kg, 'local-ai')
      : await actions.addWeight({ date, time: dayjs().format('HH:mm'), weight: kg, memo: 'AI 빠른 기록' }, 'local-ai');
    const dispU = unitLabel(userUnit);
    return `⚖️ **체중 기록 완료**\n• 날짜: ${saved.date}\n• 체중: ${fmtWeight(toDisplayWeight(saved.weight, userUnit))} ${dispU}`;
  }

  // 2. Weight summary (aligned with WeightManager stats)
  if (/(?:체중|몸무게).*(?:통계|추이|분석|현황|알려|보여|얼마)/.test(text)) {
    const unit = data.weightGoal?.unit === 'lb' ? 'lb' : 'kg';
    const u = unitLabel(unit);
    const series = buildDailySeries(data.weights);
    if (series.length === 0) return '⚖️ 아직 기록된 체중 데이터가 없습니다. 예: "오늘 몸무게 72.5kg 기록해줘"';
    const start = series[0];
    const latest = series[series.length - 1];
    const delta = latest.kg - start.kg;
    const min = Math.min(...series.map((p) => p.kg));
    const last7 = series.slice(-7);
    const avg7 = last7.reduce((s, p) => s + p.kg, 0) / last7.length;
    return `⚖️ **체중 통계 (${series.length}일 기록)**\n• 현재 체중: **${fmtWeight(toDisplayWeight(latest.kg, unit))} ${u}** (${latest.date})\n• 시작: ${fmtWeight(toDisplayWeight(start.kg, unit))} ${u} / 변화: ${delta > 0 ? '+' : ''}${fmtWeight(toDisplayWeight(delta, unit))} ${u}\n• 최저: ${fmtWeight(toDisplayWeight(min, unit))} ${u} / 7일 평균: ${fmtWeight(toDisplayWeight(avg7, unit))} ${u}${
      data.weightGoal?.targetWeight != null
        ? `\n• 목표 체중: ${fmtWeight(toDisplayWeight(data.weightGoal.targetWeight, unit))} ${u}`
        : ''
    }`;
  }

  // 3. Create memo
  const memoCmd = text.match(/^메모\s*(?:추가|등록|작성|저장)?\s*[:\-]?\s*(.+)$/i);
  if (memoCmd && !/(?:보여|알려|목록|검색)/.test(text)) {
    const body = memoCmd[1].trim();
    const parts = body.split(/[-–:]/);
    const title = parts.length > 1 ? parts[0].trim() : body.slice(0, 24);
    const content = parts.length > 1 ? parts.slice(1).join(':').trim() : body;
    const created = await actions.createMemo(
      { title, content, category: '일반', tags: ['AI등록'] },
      'local-ai'
    );
    return `🗒️ **메모 저장 완료**\n• 제목: ${created.title}\n• 내용: ${created.content}`;
  }

  // 4. List memos
  if (/메모.*(?:목록|보여|알려|조회|검색)/.test(text)) {
    if (data.memos.length === 0) return '🗒️ 등록된 메모가 없습니다. 예: "메모 추가: 장보기 - 우유, 계란"';
    const lines = [`🗒️ **등록된 메모 (총 ${data.memos.length}건)**`];
    for (const m of data.memos.slice(0, 10)) {
      lines.push(`• ${m.pinned ? '📌 ' : ''}[${m.category}] **${m.title || '(제목 없음)'}** — ${m.content.slice(0, 40)}`);
    }
    return lines.join('\n');
  }

  // 5. Complete schedule
  if (/(?:완료|체크|끝났|마쳤)/.test(text) && !/(?:추가|등록)/.test(text)) {
    const kw = text
      .replace(/(?:일정|완료|처리|체크|해줘|해주세요|했어|끝났어|마쳤어|오늘|내일)/g, '')
      .trim();
    const target = data.schedules.find(
      (s) => !s.completed && (!kw || s.memo.toLowerCase().includes(kw.toLowerCase()))
    );
    if (!target) return `일치하는 미완료 일정을 찾지 못했습니다${kw ? ` ("${kw}")` : ''}.`;
    await actions.updateSchedule(target.id, { completed: true }, 'local-ai');
    return `✅ **일정 완료 처리됨**\n• [${target.date}] ${target.memo}`;
  }

  // 6. Query briefing / schedules
  if (/(?:브리핑|요약|이번\s*주|오늘\s*일정|내일\s*일정|일정\s*알려|일정\s*보여|일정\s*조회|스케줄)/.test(text) && !/(?:추가|등록|잡아|넣어)/.test(text)) {
    const parsedDate = parseKoreanDate(text, today) || today;
    const days = /이번\s*달|한\s*달/.test(text) ? 30 : /이번\s*주|주간/.test(text) ? 7 : /오늘|내일|모레/.test(text) ? 1 : 7;
    if (days === 1) {
      const list = data.schedules.filter((s) => s.date === parsedDate);
      if (list.length === 0) return `📅 **${parsedDate}**에는 등록된 일정이 없습니다.`;
      return (
        `📅 **${parsedDate} 일정 (${list.length}건)**\n` +
        list.map((s) => `• ${s.completed ? '✅' : '⬜'} ${s.memo}${s.alarmEnabled && s.alarmTime ? ` (🔔 ${s.alarmTime})` : ''}`).join('\n')
      );
    }
    return formatBriefingText(data, parsedDate, days);
  }

  // 7. Create schedule (date/time + memo or "일정 추가")
  const parsedDate = parseKoreanDate(text, today);
  const parsedTime = parseKoreanTime(text);
  if (parsedDate || parsedTime || /(?:일정|스케줄).*(?:추가|등록|잡아|넣어)/.test(text)) {
    const date = parsedDate || today;
    const cleanedMemo = text
      .replace(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/g, '')
      .replace(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/g, '')
      .replace(/\b(\d{1,2})\/(\d{1,2})\b/g, '')
      .replace(/(오전|오후|저녁|밤|아침)?\s*\d{1,2}:\d{2}/g, '')
      .replace(/(오전|오후|저녁|밤|아침)?\s*\d{1,2}\s*시(?:\s*\d{1,2}\s*분|\s*반)?/g, '')
      .replace(/(?:오늘|내일모레|모레|내일|어제|에|일정|스케줄|추가해줘|등록해줘|잡아줘|넣어줘|추가|등록|알람|알림)/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanedMemo) {
      return '일정 내용을 함께 입력해 주세요. 예: "내일 오후 3시 치과 예약 추가해줘"';
    }

    const created = await actions.createSchedule(
      {
        date,
        memo: cleanedMemo,
        alarmEnabled: Boolean(parsedTime),
        alarmTime: parsedTime,
        alarmBefore: 'none',
        alarmType: 'both',
        alarmSound: 'default',
      },
      'local-ai'
    );

    return `📅 **일정 등록 완료**\n• 날짜: ${created.date}\n• 내용: ${created.memo}${
      created.alarmEnabled ? `\n• 알람: 🔔 ${created.alarmTime}` : ''
    }`;
  }

  return [
    '🤖 **로컬 AI 비서 (무료 오프라인 모드)**가 다음 명령을 바로 처리할 수 있습니다:',
    '• **"오늘 브리핑"** / **"이번 주 일정 알려줘"**',
    '• **"내일 오후 3시 치과 예약 추가해줘"**',
    '• **"치과 일정 완료 처리해줘"**',
    '• **"오늘 몸무게 72.4kg 기록해줘"** / **"체중 통계 알려줘"**',
    '• **"메모 추가: 장보기 - 우유, 달걀"** / **"메모 목록 보여줘"**',
    '',
    '💡 자유로운 대화·일정 추천·분석까지 원하시면 **설정**에서 본인의 무료 Gemini API 키를 입력할 수 있습니다.',
  ].join('\n');
};

// ── Mode 2: Optional Free Gemini API with Tool/Function Calling ───────────
const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'get_briefing',
        description: '오늘 및 향후 N일 일정, 기념일, 고정 메모, 체중 요약 조회',
        parameters: {
          type: 'OBJECT',
          properties: {
            date: { type: 'STRING', description: 'YYYY-MM-DD' },
            days: { type: 'NUMBER', description: '일수 (기본 7)' },
          },
        },
      },
      {
        name: 'list_schedules',
        description: '일정 목록 조회 (기간/키워드/완료여부 필터)',
        parameters: {
          type: 'OBJECT',
          properties: {
            fromDate: { type: 'STRING' },
            toDate: { type: 'STRING' },
            keyword: { type: 'STRING' },
          },
        },
      },
      {
        name: 'create_schedule',
        description: '새 일정 등록',
        parameters: {
          type: 'OBJECT',
          required: ['date', 'memo'],
          properties: {
            date: { type: 'STRING', description: 'YYYY-MM-DD' },
            memo: { type: 'STRING' },
            alarmTime: { type: 'STRING', description: 'HH:mm (선택)' },
            alarmBefore: { type: 'STRING', description: 'none|10min|30min|1hour|2hour|1day' },
          },
        },
      },
      {
        name: 'complete_schedule',
        description: '일정 완료 또는 미완료 처리',
        parameters: {
          type: 'OBJECT',
          required: ['id'],
          properties: {
            id: { type: 'STRING' },
            completed: { type: 'BOOLEAN' },
          },
        },
      },
      {
        name: 'delete_schedule',
        description: '일정 삭제',
        parameters: {
          type: 'OBJECT',
          required: ['id'],
          properties: { id: { type: 'STRING' } },
        },
      },
      {
        name: 'list_memos',
        description: '메모 목록 조회',
        parameters: {
          type: 'OBJECT',
          properties: { keyword: { type: 'STRING' }, category: { type: 'STRING' } },
        },
      },
      {
        name: 'create_memo',
        description: '새 메모 작성',
        parameters: {
          type: 'OBJECT',
          required: ['title', 'content'],
          properties: {
            title: { type: 'STRING' },
            content: { type: 'STRING' },
            category: { type: 'STRING' },
            pinned: { type: 'BOOLEAN' },
          },
        },
      },
      {
        name: 'list_weights',
        description: '체중 기록과 목표 체중 조회',
        parameters: {
          type: 'OBJECT',
          properties: { limit: { type: 'NUMBER' } },
        },
      },
      {
        name: 'add_weight',
        description: '체중 기록 추가',
        parameters: {
          type: 'OBJECT',
          required: ['weight'],
          properties: {
            weight: { type: 'NUMBER', description: 'kg' },
            date: { type: 'STRING', description: 'YYYY-MM-DD' },
            bodyFat: { type: 'NUMBER' },
            memo: { type: 'STRING' },
          },
        },
      },
    ],
  },
];

const executeClientTool = async (name, args = {}, context) => {
  const { data, today, actions } = context;

  switch (name) {
    case 'get_briefing':
      return { text: formatBriefingText(data, args.date || today, Number(args.days) || 7) };
    case 'list_schedules': {
      let items = data.schedules;
      if (args.fromDate) items = items.filter((s) => s.date >= args.fromDate);
      if (args.toDate) items = items.filter((s) => s.date <= args.toDate);
      if (args.keyword) {
        const kw = String(args.keyword).toLowerCase();
        items = items.filter((s) => s.memo.toLowerCase().includes(kw));
      }
      return { schedules: items.slice(0, 40) };
    }
    case 'create_schedule': {
      const created = await actions.createSchedule(
        {
          date: args.date || today,
          memo: args.memo,
          alarmEnabled: Boolean(args.alarmTime),
          alarmTime: args.alarmTime || null,
          alarmBefore: args.alarmBefore || 'none',
          alarmType: 'both',
          alarmSound: 'default',
        },
        'gemini-ai'
      );
      return { created };
    }
    case 'complete_schedule': {
      const updated = await actions.updateSchedule(
        args.id,
        { completed: args.completed !== false },
        'gemini-ai'
      );
      return { updated };
    }
    case 'delete_schedule': {
      await actions.deleteSchedule(args.id, 'gemini-ai');
      return { deleted: true, id: args.id };
    }
    case 'list_memos': {
      let items = data.memos;
      if (args.category) items = items.filter((m) => m.category === args.category);
      if (args.keyword) {
        const kw = String(args.keyword).toLowerCase();
        items = items.filter((m) => m.title.toLowerCase().includes(kw) || m.content.toLowerCase().includes(kw));
      }
      return { memos: items.slice(0, 30) };
    }
    case 'create_memo': {
      const created = await actions.createMemo(
        {
          title: args.title || '',
          content: args.content || '',
          category: args.category || '일반',
          pinned: Boolean(args.pinned),
        },
        'gemini-ai'
      );
      return { created };
    }
    case 'list_weights': {
      const sorted = [...data.weights].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
      return {
        weightGoal: data.weightGoal,
        weights: sorted.slice(0, Number(args.limit) || 30),
      };
    }
    case 'add_weight': {
      const dateStr = args.date || today;
      const kg = Math.round(Number(args.weight) * 10) / 10;
      const created = actions.upsertWeightByDate
        ? await actions.upsertWeightByDate(dateStr, kg, 'gemini-ai')
        : await actions.addWeight(
            {
              date: dateStr,
              time: dayjs().format('HH:mm'),
              weight: kg,
              bodyFat: args.bodyFat ?? null,
              memo: args.memo || '',
            },
            'gemini-ai'
          );
      return { created };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
};

export const runGeminiAssistant = async (prompt, history, context, { apiKey, model = 'gemini-2.5-flash' }) => {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemInstruction = {
    parts: [
      {
        text: `당신은 사용자의 개인 라이프 비서(일정관리, 메모관리, 체중관리)입니다.
오늘 날짜는 ${context.today} (${dayjs(context.today).format('dddd')})입니다.
필요한 경우 제공된 도구를 호출해 실제 일정·메모·체중 데이터를 조회하거나 등록·완료·삭제하세요.
항상 간결하고 명확한 한국어로 답하세요.`,
      },
    ],
  };

  const contents = [
    ...history.slice(-8).map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    })),
    { role: 'user', parts: [{ text: prompt }] },
  ];

  // Up to 4 tool-call rounds
  for (let round = 0; round < 4; round++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction,
        contents,
        tools: GEMINI_TOOLS,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API 오류 (${res.status}): ${errText.slice(0, 180)}`);
    }

    const json = await res.json();
    const candidate = json.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const functionCalls = parts.filter((p) => p.functionCall);

    if (functionCalls.length === 0) {
      const textParts = parts.filter((p) => p.text).map((p) => p.text);
      return textParts.join('\n') || '응답을 생성하지 못했습니다.';
    }

    // Append model function calls & execute each tool
    contents.push({ role: 'model', parts });
    const responseParts = [];
    for (const part of functionCalls) {
      const { name, args } = part.functionCall;
      const result = await executeClientTool(name, args || {}, context);
      responseParts.push({
        functionResponse: {
          name,
          response: result,
        },
      });
    }
    contents.push({ role: 'user', parts: responseParts });
  }

  return '작업을 완료했습니다.';
};
