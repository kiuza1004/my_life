import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Alert, ActivityIndicator,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { useResponsive } from '../utils/responsive';
import { exportAsCSV, exportAsJSON, importFromFile } from '../utils/exportImport';

export default function ExportImportSection({ isOpen, onToggle }) {
  const { s, fs } = useResponsive();
  const { schedules, anniversaries, importData } = useApp();
  const [loading, setLoading] = useState(false);

  const run = async (action) => {
    setLoading(true);
    try {
      await action();
    } catch (e) {
      Alert.alert('오류', e?.message || '작업 중 문제가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleExportCSV = () =>
    run(async () => {
      await exportAsCSV(schedules, anniversaries);
    });

  const handleExportJSON = () =>
    run(async () => {
      await exportAsJSON(schedules, anniversaries);
    });

  const handleImport = () =>
    run(async () => {
      const result = await importFromFile();
      if (!result) return;

      const { schedules: impSched, anniversaries: impAnniv } = result;
      const schedCount = impSched.length;
      const annivCount = impAnniv.length;

      if (schedCount === 0 && annivCount === 0) {
        Alert.alert('알림', '가져올 데이터가 없습니다.');
        return;
      }

      Alert.alert(
        '가져오기 방식 선택',
        `일정 ${schedCount}건, 기념일 ${annivCount}건을 발견했습니다.\n\n어떻게 가져올까요?`,
        [
          { text: '취소', style: 'cancel' },
          {
            text: '병합 (기존 유지)',
            onPress: () =>
              run(() => importData(result, 'merge')),
          },
          {
            text: '덮어쓰기',
            style: 'destructive',
            onPress: () => {
              Alert.alert(
                '덮어쓰기 확인',
                '기존 데이터가 모두 삭제되고 가져온 데이터로 교체됩니다.\n계속하시겠습니까?',
                [
                  { text: '취소', style: 'cancel' },
                  {
                    text: '덮어쓰기',
                    style: 'destructive',
                    onPress: () => run(() => importData(result, 'replace')),
                  },
                ]
              );
            },
          },
        ]
      );
    });

  const styles = makeStyles(s, fs);

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity style={styles.titleBar} onPress={onToggle}>
        <Text style={styles.titleText}>📤 내보내기 / 가져오기</Text>
        <Text style={styles.arrow}>{isOpen ? '▲' : '▼'}</Text>
      </TouchableOpacity>

      {isOpen && (
        <View style={styles.body}>
          {loading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#4A90D9" />
            </View>
          )}

          <Text style={styles.sectionLabel}>내보내기</Text>
          <Text style={styles.hint}>
            일정 {schedules.length}건, 기념일 {anniversaries.length}건
          </Text>

          <View style={styles.btnRow}>
            <TouchableOpacity
              style={[styles.btn, styles.csvBtn]}
              onPress={handleExportCSV}
              disabled={loading}
            >
              <Text style={styles.btnIcon}>📊</Text>
              <Text style={styles.btnText}>CSV{'\n'}(엑셀)</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.btn, styles.jsonBtn]}
              onPress={handleExportJSON}
              disabled={loading}
            >
              <Text style={styles.btnIcon}>💾</Text>
              <Text style={styles.btnText}>JSON{'\n'}(백업)</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.divider} />

          <Text style={styles.sectionLabel}>가져오기</Text>
          <Text style={styles.hint}>CSV 또는 JSON 파일을 선택하세요</Text>

          <TouchableOpacity
            style={[styles.importBtn]}
            onPress={handleImport}
            disabled={loading}
          >
            <Text style={styles.importBtnText}>📂 파일 선택하여 가져오기</Text>
          </TouchableOpacity>

          <Text style={styles.formatNote}>
            지원 형식: .csv (엑셀 내보내기 파일) · .json (백업 파일)
          </Text>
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
    loadingOverlay: {
      position: 'absolute',
      top: 0, left: 0, right: 0, bottom: 0,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: 'rgba(255,255,255,0.7)',
      zIndex: 10,
    },
    sectionLabel: {
      fontSize: fs(13),
      fontWeight: '700',
      color: '#555',
      marginBottom: s(2),
    },
    hint: {
      fontSize: fs(12),
      color: '#999',
      marginBottom: s(10),
    },
    btnRow: {
      flexDirection: 'row',
      gap: s(10),
      marginBottom: s(4),
    },
    btn: {
      flex: 1,
      paddingVertical: s(14),
      borderRadius: s(8),
      alignItems: 'center',
      justifyContent: 'center',
    },
    csvBtn: { backgroundColor: '#E8F5E9' },
    jsonBtn: { backgroundColor: '#E3F2FD' },
    btnIcon: { fontSize: fs(22), marginBottom: s(4) },
    btnText: {
      fontSize: fs(13),
      fontWeight: '700',
      color: '#333',
      textAlign: 'center',
      lineHeight: fs(18),
    },
    divider: {
      height: 1,
      backgroundColor: '#EEE',
      marginVertical: s(14),
    },
    importBtn: {
      backgroundColor: '#4A90D9',
      borderRadius: s(8),
      paddingVertical: s(13),
      alignItems: 'center',
      marginBottom: s(8),
    },
    importBtnText: {
      color: '#fff',
      fontSize: fs(14),
      fontWeight: '700',
    },
    formatNote: {
      fontSize: fs(11),
      color: '#AAA',
      textAlign: 'center',
    },
  });
