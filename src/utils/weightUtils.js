// Reference: D:\AI CLAUDE\order_app\line_chart (Weight Tracker)
// All weights & goals are ALWAYS stored in kg internally; unit conversion happens at UI boundary only.

import dayjs from 'dayjs';

export const LB_PER_KG = 2.2046226218;
export const MIN_WEIGHT_KG = 20;
export const MAX_WEIGHT_KG = 300;

export const toDisplayWeight = (kg, unit = 'kg') =>
  unit === 'lb' ? kg * LB_PER_KG : kg;

export const toStorageKg = (val, unit = 'kg') => {
  const num = Number(val);
  if (!Number.isFinite(num)) return NaN;
  const kg = unit === 'lb' ? num / LB_PER_KG : num;
  return Math.round(kg * 10) / 10;
};

export const unitLabel = (unit = 'kg') => (unit === 'lb' ? 'lb' : 'kg');

export const fmtWeight = (n, digits = 1) =>
  Number.isFinite(n) ? n.toFixed(digits) : '–';

// Collapse weights array into date-unique ascending series (latest update per date wins, matching line_chart's entries map)
export const buildDailySeries = (weights = []) => {
  const byDate = new Map();
  const sortedByTime = [...weights].sort((a, b) =>
    `${a.date} ${a.time || ''} ${a.updatedAt || ''}`.localeCompare(
      `${b.date} ${b.time || ''} ${b.updatedAt || ''}`
    )
  );
  for (const w of sortedByTime) {
    if (!w?.date || !Number.isFinite(Number(w.weight))) continue;
    byDate.set(w.date, {
      id: w.id,
      date: w.date,
      kg: Math.round(Number(w.weight) * 10) / 10,
      source: w.source || 'user',
    });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
};

export const sliceByRange = (series, range, todayStr = dayjs().format('YYYY-MM-DD')) => {
  if (range === 'all' || series.length === 0) return series;
  const cutoff = dayjs(todayStr)
    .subtract(Number(range) - 1, 'day')
    .format('YYYY-MM-DD');
  return series.filter((p) => p.date >= cutoff);
};

export const calcMovingAverage = (series, win = 7) =>
  series.map((_, i) => {
    const from = Math.max(0, i - win + 1);
    const slice = series.slice(from, i + 1);
    return slice.reduce((sum, p) => sum + p.kg, 0) / slice.length;
  });

// Exact line_chart CSV format: "date,weight_kg\nYYYY-MM-DD,72.4"
export const buildLineChartCSV = (series) => {
  const rows = [['date', 'weight_kg'], ...series.map((p) => [p.date, p.kg])];
  return rows.map((r) => r.join(',')).join('\n');
};

export const parseLineChartCSV = (text) => {
  const lines = String(text || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  const entries = {};
  let count = 0;

  for (const line of lines) {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 2) continue;
    const dateStr = cols[0];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
    // Support both line_chart (date,weight_kg) and my_life extended (date,time,weight_kg)
    let kg = parseFloat(cols[1]);
    if (!Number.isFinite(kg) && cols.length >= 3) {
      kg = parseFloat(cols[2]);
    }
    if (!Number.isFinite(kg) || kg < MIN_WEIGHT_KG || kg > MAX_WEIGHT_KG) continue;
    entries[dateStr] = Math.round(kg * 10) / 10;
    count += 1;
  }
  return { entries, count };
};

export const WEIGHT_LOSS_TIPS = [
  {
    title: '① 단백질 우선',
    body: '매 끼니 손바닥 1장 분량의 단백질(닭가슴살·계란·두부·생선)을 먼저 섭취하면 포만감이 길게 가고 근손실을 막습니다.',
  },
  {
    title: '② 수분 2L',
    body: '식전 물 1잔은 과식을 예방합니다. 갈증을 배고픔으로 착각하는 경우가 많습니다.',
  },
  {
    title: '③ 매일 같은 조건 측정',
    body: '기상 직후, 화장실 다녀온 후, 같은 옷차림으로 재면 변동성이 줄어 추세 파악이 정확해집니다.',
  },
  {
    title: '④ 걷기 8천 보',
    body: '식후 10분 산책만 추가해도 혈당 스파이크가 완화되고 야식 욕구가 줄어듭니다.',
  },
  {
    title: '⑤ 수면 7시간',
    body: '수면 부족은 식욕 호르몬(그렐린) ↑, 포만 호르몬(렙틴) ↓을 유발해 다음날 과식으로 이어집니다.',
  },
  {
    title: '⑥ 정제 탄수화물 줄이기',
    body: '흰쌀·빵·과자·음료수의 비중을 절반으로 줄이고 통곡물·채소로 대체하면 인슐린 부담이 낮아집니다.',
  },
  {
    title: '⑦ 추세를 보세요',
    body: '하루 ±1kg 변동은 대부분 수분입니다. 일희일비하지 말고 7일 이동평균선이 우하향인지 확인하세요.',
  },
  {
    title: '⑧ 주 2회 근력운동',
    body: '스쿼트·푸시업·플랭크 같은 맨몸 운동도 충분합니다. 기초대사량을 지키는 것이 장기적 핵심입니다.',
  },
];
