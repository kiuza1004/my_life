import React, { useMemo } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
} from 'react-native';
import dayjs from 'dayjs';
import { useApp } from '../context/AppContext';
import { useResponsive } from '../utils/responsive';
import { formatLunarShort } from '../utils/lunar';
import { getHolidaysForYear } from '../utils/holidays';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function chunkArray(arr, size) {
  const result = [];
  for (let i = 0; i < arr.length; i += size) result.push(arr.slice(i, i + size));
  return result;
}

export default function CalendarSection({ onDatePress }) {
  const { s, fs, width } = useResponsive();
  const {
    currentMonth, setCurrentMonth,
    selectedDate, today,
    getDatesWithSchedule, getAnniversariesForDate,
  } = useApp();

  const year = currentMonth.year();
  const month = currentMonth.month() + 1;

  const datesWithSchedule = useMemo(
    () => getDatesWithSchedule(year, month),
    [getDatesWithSchedule, year, month]
  );

  const holidays = useMemo(() => getHolidaysForYear(year), [year]);

  // 7열이 정확히 맞도록 뒤를 null로 패딩
  const calendarRows = useMemo(() => {
    const firstDay = currentMonth.startOf('month').day();
    const daysInMonth = currentMonth.daysInMonth();
    const days = [];
    for (let i = 0; i < firstDay; i++) days.push(null);
    for (let d = 1; d <= daysInMonth; d++) days.push(d);
    while (days.length % 7 !== 0) days.push(null);
    return chunkArray(days, 7);
  }, [currentMonth]);

  const cellSize = useMemo(() => Math.floor((width - s(12) * 2) / 7), [width, s]);
  const cellHeight = cellSize + s(14);

  const handlePrevMonth = () => setCurrentMonth((m) => m.subtract(1, 'month'));
  const handleNextMonth = () => setCurrentMonth((m) => m.add(1, 'month'));

  const getAnnivLabel = (day) => {
    if (!day) return null;
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const annivs = getAnniversariesForDate(dateStr);
    return annivs.length > 0 ? annivs[0].content : null;
  };

  const styles = makeStyles(s, fs, cellSize, cellHeight);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handlePrevMonth} style={styles.navBtn}>
          <Text style={styles.navText}>{'◀'}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {year}년 {String(month).padStart(2, '0')}월
        </Text>
        <TouchableOpacity onPress={handleNextMonth} style={styles.navBtn}>
          <Text style={styles.navText}>{'▶'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onDatePress(today, true)}
          style={styles.todayBtn}
        >
          <Text style={styles.todayBtnText}>당일</Text>
        </TouchableOpacity>
      </View>

      {/* Weekday labels */}
      <View style={styles.weekRow}>
        {WEEKDAYS.map((w, i) => (
          <View key={w} style={[styles.weekCell, { width: cellSize }]}>
            <Text style={[styles.weekText, i === 0 && styles.sun, i === 6 && styles.sat]}>
              {w}
            </Text>
          </View>
        ))}
      </View>

      {/* Days grid — row-based to guarantee 7 columns */}
      <View>
        {calendarRows.map((row, rowIdx) => (
          <View key={rowIdx} style={styles.gridRow}>
            {row.map((day, colIdx) => {
              if (!day) {
                return <View key={`empty-${rowIdx}-${colIdx}`} style={{ width: cellSize, height: cellHeight }} />;
              }

              const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const isToday = dateStr === today;
              const isSelected = dateStr === selectedDate;
              const hasSchedule = datesWithSchedule.has(day);
              const annivLabel = getAnnivLabel(day);
              const holidayName = holidays.get(dateStr) || null;
              const lunarLabel = formatLunarShort(year, month, day);
              const isSun = colIdx === 0;
              const isSat = colIdx === 6;
              const isRed = isSun || !!holidayName;

              return (
                <TouchableOpacity
                  key={dateStr}
                  onPress={() => onDatePress(dateStr, false)}
                  style={[
                    styles.dayCell,
                    { width: cellSize, height: cellHeight },
                    annivLabel && styles.annivCell,
                    isSelected && styles.selectedCell,
                    isSelected && annivLabel && styles.selectedAnnivCell,
                  ]}
                >
                  <View style={[styles.dayNumWrap, isToday && styles.todayCircle]}>
                    <Text style={[
                      styles.dayNum,
                      isRed && styles.sun,
                      isSat && !isRed && styles.sat,
                      isToday && styles.todayText,
                      isSelected && !isToday && styles.selectedText,
                    ]}>
                      {day}
                    </Text>
                  </View>
                  {holidayName ? (
                    <Text style={styles.holidayLabel} numberOfLines={1} ellipsizeMode="tail">
                      {holidayName}
                    </Text>
                  ) : (
                    !!lunarLabel && (
                      <Text style={styles.lunarLabel} numberOfLines={1}>{lunarLabel}</Text>
                    )
                  )}
                  <View style={styles.markerRow}>
                    {hasSchedule && <View style={styles.dot} />}
                    {annivLabel && <View style={styles.annivDot} />}
                  </View>
                  {annivLabel && (
                    <Text style={styles.annivLabel} numberOfLines={1} ellipsizeMode="tail">
                      🎉{annivLabel}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const makeStyles = (s, fs, cellSize, cellHeight) =>
  StyleSheet.create({
    container: {
      backgroundColor: '#fff',
      paddingHorizontal: s(12),
      paddingBottom: s(4),
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: s(6),
    },
    navBtn: {
      padding: s(6),
    },
    navText: {
      fontSize: fs(15),
      color: '#555',
    },
    headerTitle: {
      fontSize: fs(16),
      fontWeight: '700',
      color: '#222',
      marginHorizontal: s(10),
      minWidth: s(96),
      textAlign: 'center',
    },
    todayBtn: {
      marginLeft: s(8),
      backgroundColor: '#4A90D9',
      paddingHorizontal: s(10),
      paddingVertical: s(3),
      borderRadius: s(10),
    },
    todayBtnText: {
      color: '#fff',
      fontSize: fs(11),
      fontWeight: '600',
    },
    weekRow: {
      flexDirection: 'row',
      marginBottom: s(1),
    },
    weekCell: {
      alignItems: 'center',
      paddingVertical: s(2),
    },
    weekText: {
      fontSize: fs(11),
      color: '#555',
      fontWeight: '600',
    },
    gridRow: {
      flexDirection: 'row',
    },
    dayCell: {
      alignItems: 'center',
      paddingTop: s(1),
      borderRadius: s(4),
    },
    annivCell: {
      backgroundColor: '#FFF3E0',
      borderWidth: 1,
      borderColor: '#FFB74D',
    },
    selectedCell: {
      backgroundColor: '#EAF2FF',
    },
    selectedAnnivCell: {
      backgroundColor: '#FFE0B2',
      borderColor: '#FB8C00',
    },
    dayNumWrap: {
      width: s(22),
      height: s(22),
      borderRadius: s(11),
      alignItems: 'center',
      justifyContent: 'center',
    },
    todayCircle: {
      backgroundColor: '#4A90D9',
    },
    dayNum: {
      fontSize: fs(13),
      color: '#333',
    },
    todayText: {
      color: '#fff',
      fontWeight: '700',
    },
    selectedText: {
      color: '#4A90D9',
      fontWeight: '700',
    },
    sun: { color: '#E53935' },
    sat: { color: '#1565C0' },
    markerRow: {
      flexDirection: 'row',
      gap: s(2),
      height: s(6),
      alignItems: 'center',
      justifyContent: 'center',
    },
    dot: {
      width: s(4),
      height: s(4),
      borderRadius: s(2),
      backgroundColor: '#FF7043',
    },
    annivDot: {
      width: s(4),
      height: s(4),
      borderRadius: s(2),
      backgroundColor: '#FB8C00',
    },
    annivLabel: {
      fontSize: fs(8),
      color: '#E65100',
      fontWeight: '700',
      textAlign: 'center',
      width: cellSize - s(2),
    },
    holidayLabel: {
      fontSize: fs(8),
      color: '#E53935',
      fontWeight: '600',
      textAlign: 'center',
      width: cellSize - s(2),
    },
    lunarLabel: {
      fontSize: fs(8),
      color: '#888',
      textAlign: 'center',
    },
  });
