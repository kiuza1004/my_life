import KoreanLunarCalendar from 'korean-lunar-calendar';
import dayjs from 'dayjs';

const lunarSolarCache = new Map();

function lunarToSolar(year, lunarMonth, lunarDay) {
  const key = `${year}-${lunarMonth}-${lunarDay}`;
  if (lunarSolarCache.has(key)) return lunarSolarCache.get(key);
  try {
    const cal = new KoreanLunarCalendar();
    cal.setLunarDate(year, lunarMonth, lunarDay, false);
    const solar = cal.getSolarCalendar();
    const result = solar
      ? dayjs(`${solar.year}-${String(solar.month).padStart(2, '0')}-${String(solar.day).padStart(2, '0')}`).format('YYYY-MM-DD')
      : null;
    lunarSolarCache.set(key, result);
    return result;
  } catch {
    lunarSolarCache.set(key, null);
    return null;
  }
}

const yearCache = new Map();

export function getHolidaysForYear(year) {
  if (yearCache.has(year)) return yearCache.get(year);

  const map = new Map();
  const set = (d, name) => { if (d && !map.has(d)) map.set(d, name); };

  // 고정 공휴일
  set(`${year}-01-01`, '신정');
  set(`${year}-03-01`, '삼일절');
  set(`${year}-05-05`, '어린이날');
  set(`${year}-06-06`, '현충일');
  set(`${year}-08-15`, '광복절');
  set(`${year}-10-03`, '개천절');
  set(`${year}-10-09`, '한글날');
  set(`${year}-12-25`, '성탄절');

  // 설날 연휴 (음력 1/1 ± 1일)
  const seollal = lunarToSolar(year, 1, 1);
  if (seollal) {
    const d = dayjs(seollal);
    set(d.subtract(1, 'day').format('YYYY-MM-DD'), '설날연휴');
    set(seollal, '설날');
    set(d.add(1, 'day').format('YYYY-MM-DD'), '설날연휴');
  }

  // 부처님오신날 (음력 4/8)
  set(lunarToSolar(year, 4, 8), '부처님오신날');

  // 추석 연휴 (음력 8/15 ± 1일)
  const chuseok = lunarToSolar(year, 8, 15);
  if (chuseok) {
    const d = dayjs(chuseok);
    set(d.subtract(1, 'day').format('YYYY-MM-DD'), '추석연휴');
    set(chuseok, '추석');
    set(d.add(1, 'day').format('YYYY-MM-DD'), '추석연휴');
  }

  // 대체공휴일
  // - 일요일과 겹치면 다음 평일(공휴일 아닌 날)로 대체
  // - 어린이날이 토요일이면 다음 월요일로 대체
  const origDates = [...map.keys()];
  const substitutes = [];

  origDates.forEach(dateStr => {
    const d = dayjs(dateStr);
    const dow = d.day(); // 0=일, 6=토

    if (dow === 0) {
      let sub = d.add(1, 'day');
      while (map.has(sub.format('YYYY-MM-DD'))) sub = sub.add(1, 'day');
      substitutes.push([sub.format('YYYY-MM-DD'), '대체공휴일']);
    } else if (dow === 6 && dateStr === `${year}-05-05`) {
      let sub = d.add(2, 'day'); // 월요일
      while (map.has(sub.format('YYYY-MM-DD'))) sub = sub.add(1, 'day');
      substitutes.push([sub.format('YYYY-MM-DD'), '대체공휴일']);
    }
  });

  substitutes.forEach(([d, n]) => set(d, n));

  yearCache.set(year, map);
  return map;
}
