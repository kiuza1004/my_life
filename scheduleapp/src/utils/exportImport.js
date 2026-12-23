import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system/next';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';

// ── CSV helpers ────────────────────────────────────────────────
const escapeCsv = (val) => {
  if (val == null) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const rowToCsv = (cols) => cols.map(escapeCsv).join(',');

const parseCsvRow = (line) => {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current); current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
};

const dateStamp = () => new Date().toISOString().slice(0, 10);

// ── Export ─────────────────────────────────────────────────────

export const exportAsCSV = async (schedules, anniversaries) => {
  const lines = [];

  lines.push('=SCHEDULES=');
  lines.push(rowToCsv(['날짜', '메모', '알람여부', '알람시간', '사전알림', '알람방식', '알람소리']));
  for (const s of schedules) {
    lines.push(rowToCsv([
      s.date,
      s.memo,
      s.alarmEnabled ? 'Y' : 'N',
      s.alarmTime || '',
      s.alarmBefore || 'none',
      s.alarmType || 'both',
      s.alarmSound || 'default',
    ]));
  }

  lines.push('');
  lines.push('=ANNIVERSARIES=');
  lines.push(rowToCsv(['월', '일', '내용']));
  for (const a of anniversaries) {
    lines.push(rowToCsv([a.month, a.day, a.content]));
  }

  // UTF-8 BOM for Excel compatibility
  const content = '\uFEFF' + lines.join('\r\n');
  const filename = `schedules_${dateStamp()}.csv`;

  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return filename;
  }

  const file = new File(Paths.document, filename);
  await file.write(content);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: '일정 CSV 내보내기',
      UTI: 'public.comma-separated-values-text',
    });
  }
  return file.uri;
};

export const exportAsJSON = async (schedules, anniversaries) => {
  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    schedules,
    anniversaries,
  };
  const content = JSON.stringify(data, null, 2);
  const filename = `schedules_backup_${dateStamp()}.json`;

  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return filename;
  }

  const file = new File(Paths.document, filename);
  await file.write(content);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: '일정 JSON 백업',
    });
  }
  return file.uri;
};

// ── Parse ──────────────────────────────────────────────────────

const parseCSVContent = (text) => {
  const content = text.replace(/^\uFEFF/, '');
  const lines = content.split(/\r?\n/);

  let mode = null;
  let headerParsed = false;
  const schedules = [];
  const anniversaries = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed === '=SCHEDULES=') { mode = 'schedules'; headerParsed = false; continue; }
    if (trimmed === '=ANNIVERSARIES=') { mode = 'anniversaries'; headerParsed = false; continue; }

    if (!headerParsed) { headerParsed = true; continue; }

    const cols = parseCsvRow(trimmed);

    if (mode === 'schedules' && cols.length >= 2) {
      const [date, memo, alarmEnabled, alarmTime, alarmBefore, alarmType, alarmSound] = cols;
      if (!date || !memo) continue;
      schedules.push({
        date,
        memo,
        alarmEnabled: alarmEnabled === 'Y',
        alarmTime: alarmTime || null,
        alarmBefore: alarmBefore || 'none',
        alarmType: alarmType || 'both',
        alarmSound: alarmSound || 'default',
      });
    } else if (mode === 'anniversaries' && cols.length >= 3) {
      const [month, day, content] = cols;
      if (!month || !day || !content) continue;
      anniversaries.push({
        month: parseInt(month, 10),
        day: parseInt(day, 10),
        content,
      });
    }
  }

  return { schedules, anniversaries };
};

// ── Import ─────────────────────────────────────────────────────

const importFromFileWeb = () =>
  new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.json,text/csv,application/json,text/plain';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) { resolve(null); return; }
      const reader = new FileReader();
      reader.onload = (ev) => resolve({ name: file.name, content: ev.target.result });
      reader.readAsText(file, 'utf-8');
    };
    input.oncancel = () => resolve(null);
    input.click();
  });

export const importFromFile = async () => {
  if (Platform.OS === 'web') {
    const result = await importFromFileWeb();
    if (!result) return null;
    const filename = result.name.toLowerCase();
    const content = result.content;
    if (filename.endsWith('.json')) {
      const data = JSON.parse(content);
      return {
        format: 'json',
        schedules: (data.schedules || []).map((s) => ({
          date: s.date, memo: s.memo,
          alarmEnabled: s.alarmEnabled || false,
          alarmTime: s.alarmTime || null,
          alarmBefore: s.alarmBefore || 'none',
          alarmType: s.alarmType || 'both',
          alarmSound: s.alarmSound || 'default',
        })),
        anniversaries: (data.anniversaries || []).map((a) => ({
          month: a.month, day: a.day, content: a.content,
        })),
      };
    } else {
      return { format: 'csv', ...parseCSVContent(content) };
    }
  }

  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });

  if (result.canceled) return null;

  const asset = result.assets[0];
  const content = await new File(asset.uri).text();

  const filename = (asset.name || '').toLowerCase();
  const mimeType = (asset.mimeType || '').toLowerCase();
  const isJson =
    filename.endsWith('.json') ||
    mimeType === 'application/json' ||
    (!filename.endsWith('.csv') && content.trimStart().startsWith('{'));

  if (isJson) {
    const data = JSON.parse(content);
    return {
      format: 'json',
      schedules: (data.schedules || []).map((s) => ({
        date: s.date,
        memo: s.memo,
        alarmEnabled: s.alarmEnabled || false,
        alarmTime: s.alarmTime || null,
        alarmBefore: s.alarmBefore || 'none',
        alarmType: s.alarmType || 'both',
        alarmSound: s.alarmSound || 'default',
      })),
      anniversaries: (data.anniversaries || []).map((a) => ({
        month: a.month,
        day: a.day,
        content: a.content,
      })),
    };
  } else {
    const parsed = parseCSVContent(content);
    return { format: 'csv', ...parsed };
  }
};
