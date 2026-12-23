import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import dayjs from 'dayjs';
import {
  loadSchedules,
  loadAnniversaries,
  addSchedule,
  updateSchedule,
  deleteSchedule,
  saveSchedules,
  saveAnniversaries,
  addAnniversary,
  deleteAnniversary,
  generateId,
} from '../utils/storage';
import { scheduleAlarm, cancelAlarm } from '../utils/notifications';

const AppContext = createContext(null);

export const AppProvider = ({ children }) => {
  const today = dayjs().format('YYYY-MM-DD');

  const [schedules, setSchedules] = useState([]);
  const [anniversaries, setAnniversaries] = useState([]);
  const [selectedDate, setSelectedDate] = useState(today);
  const [currentMonth, setCurrentMonth] = useState(dayjs());
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const [s, a] = await Promise.all([loadSchedules(), loadAnniversaries()]);
    setSchedules(s);
    setAnniversaries(a);
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const getExistingNotifs = (item) => item?.notificationIds || item?.notificationId || null;

  const createSchedule = useCallback(async (data) => {
    const newSchedule = await addSchedule(data);
    if (newSchedule.alarmEnabled) {
      try {
        const notifIds = await scheduleAlarm({ ...newSchedule, alarmDate: newSchedule.date });
        if (notifIds) {
          await updateSchedule(newSchedule.id, { notificationIds: notifIds, notificationId: null });
          newSchedule.notificationIds = notifIds;
        }
      } catch (e) {
        console.warn('createSchedule alarm failed', e?.message);
      }
    }
    await refresh();
    return newSchedule;
  }, [refresh]);

  const editSchedule = useCallback(async (id, data) => {
    const existing = schedules.find((s) => s.id === id);
    try {
      const prev = getExistingNotifs(existing);
      if (prev) await cancelAlarm(prev);
    } catch (e) {
      console.warn('cancel previous alarm failed', e?.message);
    }

    let notifIds = null;
    if (data.alarmEnabled) {
      try {
        const updated = { ...existing, ...data };
        notifIds = await scheduleAlarm({ ...updated, alarmDate: updated.date });
      } catch (e) {
        console.warn('editSchedule alarm failed', e?.message);
      }
    }

    await updateSchedule(id, { ...data, notificationIds: notifIds, notificationId: null });
    await refresh();
  }, [schedules, refresh]);

  const removeSchedule = useCallback(async (id) => {
    const existing = schedules.find((s) => s.id === id);
    try {
      const prev = getExistingNotifs(existing);
      if (prev) await cancelAlarm(prev);
    } catch (e) {
      console.warn('remove alarm failed', e?.message);
    }
    await deleteSchedule(id);
    await refresh();
  }, [schedules, refresh]);

  const createAnniversary = useCallback(async (data) => {
    await addAnniversary(data);
    await refresh();
  }, [refresh]);

  const removeAnniversary = useCallback(async (id) => {
    await deleteAnniversary(id);
    await refresh();
  }, [refresh]);

  // mode: 'merge' | 'replace'
  const importData = useCallback(async ({ schedules: impSched, anniversaries: impAnniv }, mode) => {
    const now = new Date().toISOString();

    if (mode === 'replace') {
      const newSchedules = impSched.map((s) => ({ ...s, id: generateId(), createdAt: now, updatedAt: now }));
      const newAnniversaries = impAnniv.map((a) => ({ ...a, id: generateId() }));
      await saveSchedules(newSchedules);
      await saveAnniversaries(newAnniversaries);
    } else {
      const existing = await loadSchedules();
      const existingAnniv = await loadAnniversaries();

      const toAddSched = impSched
        .filter((s) => !existing.some((e) => e.date === s.date && e.memo === s.memo))
        .map((s) => ({ ...s, id: generateId(), createdAt: now, updatedAt: now }));

      const toAddAnniv = impAnniv
        .filter((a) => !existingAnniv.some((e) => e.month === a.month && e.day === a.day && e.content === a.content))
        .map((a) => ({ ...a, id: generateId() }));

      await saveSchedules([...existing, ...toAddSched]);
      await saveAnniversaries([...existingAnniv, ...toAddAnniv]);
    }

    await refresh();
  }, [refresh]);

  const getSchedulesForDate = useCallback((date) => {
    return schedules.filter((s) => s.date === date);
  }, [schedules]);

  const getAnniversariesForDate = useCallback((date) => {
    const d = dayjs(date);
    const month = d.month() + 1;
    const day = d.date();
    return anniversaries.filter((a) => a.month === month && a.day === day);
  }, [anniversaries]);

  const getDatesWithSchedule = useCallback((year, month) => {
    const set = new Set();
    schedules.forEach((s) => {
      const d = dayjs(s.date);
      if (d.year() === year && d.month() + 1 === month) {
        set.add(d.date());
      }
    });
    return set;
  }, [schedules]);

  const searchSchedules = useCallback(({ fromDate, toDate, keyword }) => {
    return schedules.filter((s) => {
      const inRange = (!fromDate || s.date >= fromDate) && (!toDate || s.date <= toDate);
      const matchKeyword = !keyword || s.memo?.toLowerCase().includes(keyword.toLowerCase());
      return inRange && matchKeyword;
    }).sort((a, b) => a.date.localeCompare(b.date));
  }, [schedules]);

  // 기념일은 월/일만 가지므로 범위 안 각 연도의 발생일을 계산해 매칭
  const searchAnniversaries = useCallback(({ fromDate, toDate, keyword }) => {
    const fy = fromDate ? dayjs(fromDate).year() : dayjs().year();
    const ty = toDate ? dayjs(toDate).year() : fy;
    const kw = keyword?.toLowerCase();
    const results = [];
    anniversaries.forEach((a) => {
      if (kw && !a.content?.toLowerCase().includes(kw)) return;
      for (let y = fy; y <= ty; y++) {
        const occurrence = dayjs(
          `${y}-${String(a.month).padStart(2, '0')}-${String(a.day).padStart(2, '0')}`
        );
        if (!occurrence.isValid()) continue;
        const dateStr = occurrence.format('YYYY-MM-DD');
        if ((!fromDate || dateStr >= fromDate) && (!toDate || dateStr <= toDate)) {
          results.push({ ...a, date: dateStr, isAnniversary: true });
        }
      }
    });
    return results;
  }, [anniversaries]);

  // 일정 + 기념일 통합 검색 (날짜순 정렬)
  const searchAll = useCallback((params) => {
    const sched = searchSchedules(params).map((s) => ({ ...s, kind: 'schedule' }));
    const anniv = searchAnniversaries(params).map((a) => ({ ...a, kind: 'anniversary' }));
    return [...sched, ...anniv].sort((a, b) => a.date.localeCompare(b.date));
  }, [searchSchedules, searchAnniversaries]);

  return (
    <AppContext.Provider
      value={{
        schedules,
        anniversaries,
        selectedDate,
        setSelectedDate,
        currentMonth,
        setCurrentMonth,
        today,
        loading,
        createSchedule,
        editSchedule,
        removeSchedule,
        createAnniversary,
        removeAnniversary,
        getSchedulesForDate,
        getAnniversariesForDate,
        getDatesWithSchedule,
        searchSchedules,
        searchAnniversaries,
        searchAll,
        refresh,
        importData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
};
