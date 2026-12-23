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
      ? dayjs(
          `${solar.year}-${String(solar.month).padStart(2, '0')}-${String(solar.day).padStart(2, '0')}`
        ).format('YYYY-MM-DD')
      : null;
    lunarSolarCache.set(key, result);
    return result;
  } catch {
    lunarSolarCache.set(key, null);
    return null;
  }
}

const yearCache = new Map();

// 공휴일법 기준 대체공휴일 대상:
// - 토요일 또는 일요일과 겹치면 대체공휴일: 삼일절, 어린이날, 부처님오신날, 광복절, 개천절, 한글날, 성탄절
// - 일요일과 겹치면 대체공휴일: 설날 연휴, 추석 연휴
// - 비대상: 신정(1/1), 현충일(6/6)
export function getHolidaysForYear(year) {
  if (yearCache.has(year)) return yearCache.get(year);

  const map = new Map();
  const satSunSubstitutes = new Set();
  const sunOnlySubstitutes = new Set();

  const set = (d, name, subRule = 'none') => {
    if (!d) return;
    if (!map.has(d)) map.set(d, name);
    if (subRule === 'sat_sun') satSunSubstitutes.add(d);
    else if (subRule === 'sun') sunOnlySubstitutes.add(d);
  };

  // 고정 공휴일
  set(`${year}-01-01`, '신정', 'none');
  set(`${year}-03-01`, '삼일절', 'sat_sun');
  set(`${year}-05-05`, '어린이날', 'sat_sun');
  set(`${year}-06-06`, '현충일', 'none');
  set(`${year}-08-15`, '광복절', 'sat_sun');
  set(`${year}-10-03`, '개천절', 'sat_sun');
  set(`${year}-10-09`, '한글날', 'sat_sun');
  set(`${year}-12-25`, '성탄절', 'sat_sun');

  // 설날 연휴 (음력 1/1 ± 1일)
  const seollal = lunarToSolar(year, 1, 1);
  if (seollal) {
    const d = dayjs(seollal);
    set(d.subtract(1, 'day').format('YYYY-MM-DD'), '설날연휴', 'sun');
    set(seollal, '설날', 'sun');
    set(d.add(1, 'day').format('YYYY-MM-DD'), '설날연휴', 'sun');
  }

  // 부처님오신날 (음력 4/8)
  set(lunarToSolar(year, 4, 8), '부처님오신날', 'sat_sun');

  // 추석 연휴 (음력 8/15 ± 1일)
  const chuseok = lunarToSolar(year, 8, 15);
  if (chuseok) {
    const d = dayjs(chuseok);
    set(d.subtract(1, 'day').format('YYYY-MM-DD'), '추석연휴', 'sun');
    set(chuseok, '추석', 'sun');
    set(d.add(1, 'day').format('YYYY-MM-DD'), '추석연휴', 'sun');
  }

  // 대체공휴일 계산 (겹친 날 이후 가장 가까운 비공휴일 평일)
  const origDates = [...map.keys()].sort();
  const substitutes = [];

  const isHolidayOrTaken = (dateStr) =>
    map.has(dateStr) || substitutes.some(([sd]) => sd === dateStr);

  for (const dateStr of origDates) {
    const d = dayjs(dateStr);
    const dow = d.day(); // 0=일, 6=토
    const allowSatSun = satSunSubstitutes.has(dateStr);
    const allowSun = sunOnlySubstitutes.has(dateStr);

    if ((dow === 0 && (allowSatSun || allowSun)) || (dow === 6 && allowSatSun)) {
      let sub = d.add(dow === 6 ? 2 : 1, 'day');
      while (sub.day() === 0 || sub.day() === 6 || isHolidayOrTaken(sub.format('YYYY-MM-DD'))) {
        sub = sub.add(1, 'day');
      }
      substitutes.push([sub.format('YYYY-MM-DD'), '대체공휴일']);
    }
  }

  substitutes.forEach(([d, n]) => {
    if (!map.has(d)) map.set(d, n);
  });

  yearCache.set(year, map);
  return map;
}
