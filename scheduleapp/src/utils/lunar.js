import KoreanLunarCalendar from 'korean-lunar-calendar';

const cache = new Map();

export const getLunarDate = (year, month, day) => {
  const key = `${year}-${month}-${day}`;
  if (cache.has(key)) return cache.get(key);

  try {
    const cal = new KoreanLunarCalendar();
    const ok = cal.setSolarDate(year, month, day);
    if (ok === false) {
      cache.set(key, null);
      return null;
    }
    const lunar = cal.getLunarCalendar();
    if (!lunar) {
      cache.set(key, null);
      return null;
    }
    const result = {
      month: lunar.month,
      day: lunar.day,
      intercalation: !!lunar.intercalation,
    };
    cache.set(key, result);
    return result;
  } catch (e) {
    cache.set(key, null);
    return null;
  }
};

export const formatLunarShort = (year, month, day) => {
  const l = getLunarDate(year, month, day);
  if (!l) return '';
  const prefix = l.intercalation ? '윤' : '';
  return `${prefix}${l.month}.${l.day}`;
};
