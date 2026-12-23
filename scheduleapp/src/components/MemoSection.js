import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Switch, Alert,
} from 'react-native';
import dayjs from 'dayjs';
import { useApp } from '../context/AppContext';
import { useResponsive } from '../utils/responsive';
import {
  ALARM_BEFORE_OPTIONS,
  ALARM_TYPES,
  SOUND_OPTIONS,
} from '../utils/notifications';
import {
  startRecording, stopRecording, playAudio, stopAudio,
  isRecording as recIsActive, isPlaying as audioIsPlaying,
} from '../utils/audioRecorder';
import ComboBox from './ComboBox';

const HOURS = Array.from({ length: 24 }, (_, i) => ({
  label: `${String(i).padStart(2, '0')}시`,
  value: String(i).padStart(2, '0'),
}));

// 1분 단위 (00 ~ 59)
const MINUTES = Array.from({ length: 60 }, (_, i) => ({
  label: `${String(i).padStart(2, '0')}분`,
  value: String(i).padStart(2, '0'),
}));

export default function MemoSection({ isOpen, onToggle, pendingMemo, onPendingMemoChange, editItemId, onEditItemConsumed }) {
  const { s, fs } = useResponsive();
  const {
    selectedDate,
    schedules,
    anniversaries,
    createSchedule, editSchedule, removeSchedule,
  } = useApp();

  const memo = pendingMemo !== undefined ? pendingMemo : '';
  const setMemo = onPendingMemoChange || (() => {});

  const [alarmEnabled, setAlarmEnabled] = useState(false);
  const [alarmHour, setAlarmHour] = useState('09');
  const [alarmMinute, setAlarmMinute] = useState('00');
  const [alarmBefore, setAlarmBefore] = useState('none');
  const [alarmType, setAlarmType] = useState('both');
  const [alarmSound, setAlarmSound] = useState('default');
  const [customSoundUri, setCustomSoundUri] = useState(null);
  const [recState, setRecState] = useState('idle'); // idle | recording | done
  const [playState, setPlayState] = useState('idle'); // idle | playing
  const [editingId, setEditingId] = useState(null);
  const [daySchedules, setDaySchedules] = useState([]);
  const [dayAnnivs, setDayAnnivs] = useState([]);

  useEffect(() => {
    setDaySchedules(schedules.filter((s) => s.date === selectedDate));
    const d = dayjs(selectedDate);
    const month = d.month() + 1;
    const day = d.date();
    setDayAnnivs(anniversaries.filter((a) => a.month === month && a.day === day));
  }, [schedules, anniversaries, selectedDate]);

  useEffect(() => {
    if (!editItemId) return;
    const item = schedules.find((s) => s.id === editItemId);
    if (item) handleItemPress(item);
    if (onEditItemConsumed) onEditItemConsumed();
  }, [editItemId]);

  const clearForm = useCallback(() => {
    setMemo('');
    setAlarmEnabled(false);
    const now = new Date();
    setAlarmHour(String(now.getHours()).padStart(2, '0'));
    setAlarmMinute(String(now.getMinutes()).padStart(2, '0'));
    setAlarmBefore('none');
    setAlarmType('both');
    setAlarmSound('default');
    setCustomSoundUri(null);
    setRecState('idle');
    setPlayState('idle');
    setEditingId(null);
  }, [setMemo]);

  const handleSave = async () => {
    if (!memo.trim()) {
      Alert.alert('알림', '메모를 입력해주세요.');
      return;
    }
    if (alarmEnabled && alarmSound === 'recorded' && !customSoundUri) {
      Alert.alert('알림', '녹음 파일이 없습니다. 녹음 후 저장해주세요.');
      return;
    }
    const data = {
      date: selectedDate,
      memo: memo.trim(),
      alarmEnabled,
      alarmTime: alarmEnabled ? `${alarmHour}:${alarmMinute}` : null,
      alarmBefore: alarmEnabled ? alarmBefore : 'none',
      alarmType: alarmEnabled ? alarmType : 'both',
      alarmSound: alarmEnabled ? alarmSound : 'default',
      customSoundUri: alarmEnabled && alarmSound === 'recorded' ? customSoundUri : null,
    };

    try {
      if (editingId) {
        await editSchedule(editingId, data);
      } else {
        await createSchedule(data);
      }
      clearForm();
    } catch (e) {
      console.warn('handleSave failed', e?.message);
      Alert.alert('오류', '저장 중 문제가 발생했습니다.');
    }
  };

  const handleItemPress = (item) => {
    setMemo(item.memo);
    setAlarmEnabled(item.alarmEnabled || false);
    if (item.alarmTime) {
      const [h, m] = item.alarmTime.split(':');
      setAlarmHour((h || '09').padStart(2, '0'));
      setAlarmMinute((m || '00').padStart(2, '0'));
    } else {
      setAlarmHour('09');
      setAlarmMinute('00');
    }
    setAlarmBefore(item.alarmBefore || 'none');
    setAlarmType(item.alarmType || 'both');
    setAlarmSound(item.alarmSound || 'default');
    setCustomSoundUri(item.customSoundUri || null);
    setRecState(item.customSoundUri ? 'done' : 'idle');
    setPlayState('idle');
    setEditingId(item.id);
  };

  const handleDelete = async (id) => {
    Alert.alert('삭제', '이 일정을 삭제하시겠습니까?', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제', style: 'destructive',
        onPress: async () => {
          try {
            await removeSchedule(id);
            if (editingId === id) clearForm();
          } catch (e) {
            console.warn('delete failed', e?.message);
          }
        },
      },
    ]);
  };

  const styles = makeStyles(s, fs);
  const dateLabel = dayjs(selectedDate).format('YYYY년 MM월 DD일');

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity style={styles.titleBar} onPress={onToggle}>
        <Text style={styles.titleText}>📝 일정 메모 입력</Text>
        <Text style={styles.arrow}>{isOpen ? '▲' : '▼'}</Text>
      </TouchableOpacity>

      {isOpen && (
        <View style={styles.body}>
          <Text style={styles.dateLabel}>{dateLabel}</Text>

          <TextInput
            style={styles.input}
            placeholder="메모를 입력하세요"
            value={memo}
            onChangeText={setMemo}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />

          <View style={styles.row}>
            <Text style={styles.label}>알람 설정</Text>
            <Switch
              value={alarmEnabled}
              onValueChange={(val) => {
                setAlarmEnabled(val);
                if (val) {
                  const now = new Date();
                  setAlarmHour(String(now.getHours()).padStart(2, '0'));
                  setAlarmMinute(String(now.getMinutes()).padStart(2, '0'));
                }
              }}
              trackColor={{ false: '#ccc', true: '#4A90D9' }}
            />
          </View>

          {alarmEnabled && (
            <>
              <View style={styles.alarmTimeRow}>
                <View style={styles.timeLabel}>
                  <Text style={styles.subLabel}>알람 시간</Text>
                </View>
                <View style={styles.timeCombo}>
                  <ComboBox
                    options={HOURS}
                    value={alarmHour}
                    onChange={setAlarmHour}
                    placeholder="시"
                  />
                </View>
                <View style={styles.timeCombo}>
                  <ComboBox
                    options={MINUTES}
                    value={alarmMinute}
                    onChange={setAlarmMinute}
                    placeholder="분"
                  />
                </View>
              </View>

              <View style={styles.alarmBeforeRow}>
                <Text style={styles.subLabel}>사전 알림</Text>
                <View style={styles.beforeCombo}>
                  <ComboBox
                    options={ALARM_BEFORE_OPTIONS}
                    value={alarmBefore}
                    onChange={setAlarmBefore}
                    placeholder="없음"
                  />
                </View>
              </View>

              <View style={styles.alarmBeforeRow}>
                <Text style={styles.subLabel}>알림 방식</Text>
                <View style={styles.beforeCombo}>
                  <ComboBox
                    options={ALARM_TYPES}
                    value={alarmType}
                    onChange={setAlarmType}
                    placeholder="벨+진동"
                  />
                </View>
              </View>

              <View style={styles.alarmBeforeRow}>
                <Text style={styles.subLabel}>알림 소리</Text>
                <View style={styles.beforeCombo}>
                  <ComboBox
                    options={SOUND_OPTIONS}
                    value={alarmSound}
                    onChange={(v) => {
                      setAlarmSound(v);
                      if (v !== 'recorded') {
                        setRecState('idle');
                        setPlayState('idle');
                        setCustomSoundUri(null);
                      }
                    }}
                    placeholder="기본음"
                  />
                </View>
              </View>

              {alarmSound === 'recorded' && (
                <View style={styles.recordSection}>
                  <Text style={styles.recordTitle}>🎙 내 녹음</Text>
                  <Text style={styles.recordStatus}>
                    {recState === 'recording' ? '● 녹음 중...' :
                     recState === 'done' && customSoundUri ? '✅ 녹음 완료' :
                     '녹음 파일 없음'}
                  </Text>
                  <View style={styles.recordBtnRow}>
                    <TouchableOpacity
                      style={[styles.recBtn, recState === 'recording' ? styles.recBtnStop : styles.recBtnStart]}
                      onPress={async () => {
                        try {
                          if (recState === 'recording') {
                            const uri = await stopRecording();
                            setCustomSoundUri(uri);
                            setRecState(uri ? 'done' : 'idle');
                          } else {
                            await startRecording();
                            setRecState('recording');
                            setCustomSoundUri(null);
                            setPlayState('idle');
                          }
                        } catch (e) {
                          Alert.alert('오류', e?.message || '녹음 중 문제가 발생했습니다.');
                          setRecState('idle');
                        }
                      }}
                    >
                      <Text style={styles.recBtnText}>
                        {recState === 'recording' ? '⏹ 녹음 중지' : '🎙 녹음 시작'}
                      </Text>
                    </TouchableOpacity>

                    {recState === 'done' && customSoundUri && (
                      <>
                        <TouchableOpacity
                          style={[styles.recBtn, styles.recBtnPlay]}
                          onPress={async () => {
                            try {
                              if (playState === 'playing') {
                                await stopAudio();
                                setPlayState('idle');
                              } else {
                                await playAudio(customSoundUri, () => setPlayState('idle'));
                                setPlayState('playing');
                              }
                            } catch (e) {
                              Alert.alert('오류', '재생 중 문제가 발생했습니다.');
                              setPlayState('idle');
                            }
                          }}
                        >
                          <Text style={styles.recBtnText}>
                            {playState === 'playing' ? '⏹ 중지' : '▶ 미리듣기'}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[styles.recBtn, styles.recBtnDel]}
                          onPress={() => {
                            stopAudio();
                            setCustomSoundUri(null);
                            setRecState('idle');
                            setPlayState('idle');
                          }}
                        >
                          <Text style={styles.recBtnText}>🗑 삭제</Text>
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </View>
              )}
            </>
          )}

          <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
            <Text style={styles.saveBtnText}>{editingId ? '일정 수정' : '일정 저장'}</Text>
          </TouchableOpacity>

          {editingId && (
            <TouchableOpacity style={styles.cancelBtn} onPress={clearForm}>
              <Text style={styles.cancelBtnText}>취소</Text>
            </TouchableOpacity>
          )}

          {(daySchedules.length > 0 || dayAnnivs.length > 0) && (
            <View style={styles.listSection}>
              <Text style={styles.listTitle}>등록된 일정 내역</Text>
              {dayAnnivs.map((a) => (
                <View key={a.id} style={styles.annivItem}>
                  <Text style={styles.annivItemText}>🎉 기념일: {a.content}</Text>
                </View>
              ))}
              {daySchedules.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.scheduleItem, editingId === item.id && styles.editingItem]}
                  onPress={() => handleItemPress(item)}
                  onLongPress={() => handleDelete(item.id)}
                >
                  <Text style={styles.scheduleText} numberOfLines={2}>{item.memo}</Text>
                  {item.alarmEnabled && (
                    <Text style={styles.alarmBadge}>
                      🔔 {item.alarmTime}
                      {item.alarmBefore !== 'none'
                        ? ` (${ALARM_BEFORE_OPTIONS.find((o) => o.value === item.alarmBefore)?.label})`
                        : ''}
                    </Text>
                  )}
                </TouchableOpacity>
              ))}
              {daySchedules.length > 0 && (
                <Text style={styles.hint}>탭 → 수정 / 길게 누르기 → 삭제</Text>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const makeStyles = (s, fs) =>
  StyleSheet.create({
    wrapper: {
      backgroundColor: '#fff',
      marginTop: s(6),
      borderRadius: s(8),
      overflow: 'hidden',
      elevation: 1,
      shadowColor: '#000',
      shadowOpacity: 0.06,
      shadowOffset: { width: 0, height: 1 },
      shadowRadius: 2,
    },
    titleBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: s(16),
      paddingVertical: s(12),
      backgroundColor: '#F5F7FA',
    },
    titleText: { fontSize: fs(15), fontWeight: '700', color: '#333' },
    arrow: { fontSize: fs(12), color: '#888' },
    body: { padding: s(16) },
    dateLabel: {
      fontSize: fs(14),
      fontWeight: '700',
      color: '#4A90D9',
      marginBottom: s(8),
    },
    input: {
      borderWidth: 1,
      borderColor: '#DDE3EE',
      borderRadius: s(8),
      padding: s(10),
      fontSize: fs(14),
      minHeight: s(72),
      backgroundColor: '#FAFBFD',
      marginBottom: s(10),
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: s(8),
    },
    label: { fontSize: fs(14), color: '#444' },
    alarmTimeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: s(8),
      gap: s(6),
    },
    timeLabel: {
      justifyContent: 'center',
    },
    timeCombo: { width: s(80) },
    subLabel: { fontSize: fs(12), color: '#666', marginRight: s(4), width: s(70) },
    alarmBeforeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: s(8),
    },
    beforeCombo: { flex: 1 },
    saveBtn: {
      backgroundColor: '#4A90D9',
      borderRadius: s(8),
      paddingVertical: s(12),
      alignItems: 'center',
      marginTop: s(4),
    },
    saveBtnText: { color: '#fff', fontSize: fs(15), fontWeight: '700' },
    cancelBtn: {
      borderWidth: 1,
      borderColor: '#ccc',
      borderRadius: s(8),
      paddingVertical: s(10),
      alignItems: 'center',
      marginTop: s(6),
    },
    cancelBtnText: { color: '#666', fontSize: fs(14) },
    listSection: {
      marginTop: s(16),
      borderTopWidth: 1,
      borderTopColor: '#EEE',
      paddingTop: s(10),
    },
    listTitle: {
      fontSize: fs(13),
      fontWeight: '700',
      color: '#555',
      marginBottom: s(8),
    },
    annivItem: {
      backgroundColor: '#F3E5F5',
      borderRadius: s(6),
      padding: s(8),
      marginBottom: s(4),
    },
    annivItemText: { fontSize: fs(13), color: '#6A1B9A' },
    scheduleItem: {
      backgroundColor: '#F0F4FF',
      borderRadius: s(6),
      padding: s(10),
      marginBottom: s(6),
    },
    editingItem: {
      borderWidth: 1.5,
      borderColor: '#4A90D9',
    },
    scheduleText: { fontSize: fs(14), color: '#333' },
    alarmBadge: { fontSize: fs(11), color: '#E65100', marginTop: s(4) },
    hint: {
      fontSize: fs(11),
      color: '#AAA',
      textAlign: 'center',
      marginTop: s(4),
    },
    recordSection: {
      backgroundColor: '#F3F8FF',
      borderRadius: s(8),
      padding: s(12),
      marginBottom: s(8),
      borderWidth: 1,
      borderColor: '#C8DEFF',
    },
    recordTitle: { fontSize: fs(13), fontWeight: '700', color: '#2563AB', marginBottom: s(4) },
    recordStatus: { fontSize: fs(12), color: '#555', marginBottom: s(8) },
    recordBtnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: s(6) },
    recBtn: {
      borderRadius: s(6),
      paddingVertical: s(7),
      paddingHorizontal: s(12),
      alignItems: 'center',
    },
    recBtnStart: { backgroundColor: '#E53935' },
    recBtnStop:  { backgroundColor: '#888' },
    recBtnPlay:  { backgroundColor: '#2E7D32' },
    recBtnDel:   { backgroundColor: '#BF360C' },
    recBtnText:  { color: '#fff', fontSize: fs(12), fontWeight: '700' },
  });
