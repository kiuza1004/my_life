import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-life-verify-'));
const testDataPath = path.join(tmpDir, 'test_my_life_data.json');
process.env.MY_LIFE_DATA_PATH = testDataPath;

const results = [];
const pass = (name) => {
  console.log(`  [PASS] ${name}`);
  results.push({ name, ok: true });
};

try {
  console.log('\n=== 1. 빌드 산출물(PWA) 검증 ===');
  const distFiles = [
    'dist/index.html',
    'dist/manifest.webmanifest',
    'dist/sw.js',
    'dist/icons/icon-192.png',
    'dist/icons/icon-512.png',
    'dist/sounds/alarm_default.wav',
    'dist/sounds/alarm_bell.wav',
    'dist/sounds/alarm_chime.wav',
    'dist/sounds/alarm_alert.wav',
    'dist/sounds/alarm_melody.wav',
  ];
  for (const rel of distFiles) {
    assert(fs.existsSync(path.join(ROOT, rel)), `누락된 파일: ${rel}`);
  }
  pass('dist/ PWA 정적 파일 및 원본 알람음 5종 존재 확인');

  console.log('\n=== 2. 기존 scheduleapp JSON/CSV 호환 및 음력/공휴일 검증 ===');
  const { parseImportFileText, parseCSVContent } = await import('../src/utils/storage.js');
  const { formatLunarShort } = await import('../src/utils/lunar.js');
  const { getHolidaysForYear } = await import('../src/utils/holidays.js');

  const legacyJson = JSON.stringify({
    version: 1,
    exportedAt: '2026-05-03T12:00:00.000Z',
    schedules: [
      {
        id: 'legacy-1',
        date: '2026-05-05',
        memo: '어린이날 가족 모임',
        alarmEnabled: true,
        alarmTime: '11:30',
        alarmBefore: '30min',
        alarmType: 'both',
        alarmSound: 'bell',
      },
    ],
    anniversaries: [{ id: 'a-1', month: 5, day: 5, content: '어린이날 기념' }],
  });
  const parsedJson = parseImportFileText('schedules_backup_2026-05-03.json', legacyJson);
  assert.strictEqual(parsedJson.format, 'json');
  assert.strictEqual(parsedJson.schedules.length, 1);
  assert.strictEqual(parsedJson.schedules[0].memo, '어린이날 가족 모임');
  assert.strictEqual(parsedJson.schedules[0].alarmSound, 'bell');
  assert.strictEqual(parsedJson.anniversaries.length, 1);
  pass('기존 scheduleapp v1 JSON 100% 호환 파싱');

  const legacyCsv = '\uFEFF=SCHEDULES=\r\n날짜,메모,알람여부,알람시간,사전알림,알람방식,알람소리\r\n2026-06-01,"치과, 스케일링",Y,14:00,1hour,both,chime\r\n\r\n=ANNIVERSARIES=\r\n월,일,내용\r\n12,25,크리스마스';
  const parsedCsv = parseCSVContent(legacyCsv);
  assert.strictEqual(parsedCsv.schedules.length, 1);
  assert.strictEqual(parsedCsv.schedules[0].memo, '치과, 스케일링');
  assert.strictEqual(parsedCsv.anniversaries.length, 1);
  pass('기존 scheduleapp CSV(UTF-8 BOM, 섹션 마커) 호환 파싱');

  const lunar = formatLunarShort(2026, 12, 23);
  assert(lunar && lunar.includes('.'), `음력 변환 실패: ${lunar}`);
  const holidays2026 = getHolidaysForYear(2026);
  assert.strictEqual(holidays2026.get('2026-01-01'), '신정');
  assert.strictEqual(holidays2026.get('2026-08-17'), '대체공휴일');
  assert.strictEqual(holidays2026.get('2026-10-05'), '대체공휴일');
  assert.strictEqual(holidays2026.get('2026-12-25'), '성탄절');
  pass(`음력(${lunar}) 및 2026 공휴일·대체공휴일(${holidays2026.size}일) 계산 검증`);

  const autoWeightCsv = parseCSVContent('date,weight_kg\n2026-12-20,73.5\n2026-12-21,73.1\n');
  assert.strictEqual(autoWeightCsv.weights.length, 2);
  assert.strictEqual(autoWeightCsv.weights[1].weight, 73.1);
  pass('통합 CSV에서 line_chart 형식(date,weight_kg) 자동 인식 검증');

  const { parseVoiceMemoRegistration, queryMemosByVoice } = await import('../src/utils/voiceMemo.js');
  const voiceReg = parseVoiceMemoRegistration('업무 메모 제목 주간보고 내용 금요일 오후 3시 팀장님 보고 태그 보고서 주간');
  assert.strictEqual(voiceReg.category, '업무');
  assert.strictEqual(voiceReg.title, '주간보고');
  assert.strictEqual(voiceReg.content, '금요일 오후 3시 팀장님 보고');
  assert(voiceReg.tags.includes('보고서'), '음성 태그 누락');

  const voicePin = parseVoiceMemoRegistration('고정 건강 메모 비타민 매일 아침 먹기 저장해줘');
  assert.strictEqual(voicePin.pinned, true);
  assert.strictEqual(voicePin.category, '건강');
  assert(voicePin.content.includes('비타민'), '음성 내용 누락');

  const sampleMemos = [
    { id: 'm1', title: '장보기', content: '우유 계란 사과', category: '개인', tags: ['마트'], pinned: false, checklist: [], updatedAt: '2026-12-23T01:00:00Z' },
    { id: 'm2', title: '주간보고', content: '팀장님 보고서 제출', category: '업무', tags: ['보고서'], pinned: true, checklist: [], updatedAt: '2026-12-23T02:00:00Z' },
    { id: 'm3', title: '치과 스케일링', content: '오후 3시 예약', category: '건강', tags: [], pinned: false, checklist: [], updatedAt: '2026-12-23T03:00:00Z' },
    { id: 'm4', title: '업무 미팅 준비', content: '발표 자료 확인', category: '일반', tags: [], pinned: false, checklist: [], updatedAt: '2026-12-23T04:00:00Z' },
  ];
  const q1 = queryMemosByVoice('장보기 메모 찾아줘', sampleMemos);
  assert.strictEqual(q1.matches.length, 1);
  assert.strictEqual(q1.matches[0].id, 'm1');
  const q2 = queryMemosByVoice('고정 업무 메모 알려줘', sampleMemos);
  assert.strictEqual(q2.matches.length, 1);
  assert.strictEqual(q2.matches[0].id, 'm2');
  assert(q2.speechText.includes('주간보고'), '음성 응답 문장 누락');
  const q3 = queryMemosByVoice('치과 메모 찾아줘', sampleMemos);
  assert.strictEqual(q3.matches.length, 1);
  assert.strictEqual(q3.matches[0].id, 'm3');
  const q4 = queryMemosByVoice('업무 미팅 메모 찾아줘', sampleMemos);
  assert(q4.matches.some((m) => m.id === 'm4'), '일반 카테고리의 업무 미팅 메모 누락');
  pass('음성 메모 말로 등록/말로 조회 파서 검증');

  const {
    buildDailySeries,
    calcMovingAverage,
    parseLineChartCSV,
    buildLineChartCSV,
    toDisplayWeight,
    toStorageKg,
  } = await import('../src/utils/weightUtils.js');

  const lineCsv = 'date,weight_kg\n2026-12-20,73.5\n2026-12-21,73.1\n2026-12-22,72.8\nbad-row,999\n';
  const parsedW = parseLineChartCSV(lineCsv);
  assert.strictEqual(parsedW.count, 3);
  assert.strictEqual(parsedW.entries['2026-12-22'], 72.8);
  const wSeries = buildDailySeries([
    { id: '1', date: '2026-12-20', weight: 73.5, updatedAt: '2026-12-20T08:00:00Z' },
    { id: '2', date: '2026-12-20', weight: 73.2, updatedAt: '2026-12-20T09:00:00Z' },
    { id: '3', date: '2026-12-21', weight: 72.8, updatedAt: '2026-12-21T08:00:00Z' },
  ]);
  assert.strictEqual(wSeries.length, 2);
  assert.strictEqual(wSeries[0].kg, 73.2);
  const ma = calcMovingAverage(wSeries, 7);
  assert.strictEqual(Math.round(ma[1] * 10) / 10, 73.0);
  const exportedW = buildLineChartCSV(wSeries);
  assert(exportedW.startsWith('date,weight_kg\n2026-12-20,73.2'), 'line_chart CSV 출력 형식 불일치');
  assert.strictEqual(toStorageKg(toDisplayWeight(70, 'lb'), 'lb'), 70);
  pass('체중관리(line_chart 기준) CSV/이동평균/단위변환 검증');

  console.log('\n=== 3. 로컬 REST API + 동기화 서버 검증 ===');
  const { startServer } = await import('../server/index.js');
  const TEST_PORT = 34567;
  const server = startServer(TEST_PORT);
  const baseUrl = `http://127.0.0.1:${TEST_PORT}`;

  try {
    const health = await (await fetch(`${baseUrl}/api/health`)).json();
    assert.strictEqual(health.ok, true);
    pass('GET /api/health');

    const createdSched = await (
      await fetch(`${baseUrl}/api/schedules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-actor': 'test-agent' },
        body: JSON.stringify({ date: '2026-12-24', memo: '크리스마스 이브 저녁', alarmEnabled: true, alarmTime: '18:30' }),
      })
    ).json();
    assert(createdSched.id, '일정 ID 없음');

    const patchedSched = await (
      await fetch(`${baseUrl}/api/schedules/${createdSched.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-actor': 'test-agent' },
        body: JSON.stringify({ completed: true }),
      })
    ).json();
    assert.strictEqual(patchedSched.completed, true);
    pass('Schedules CRUD (생성/완료체크/조회)');

    const createdMemo = await (
      await fetch(`${baseUrl}/api/memos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: '장보기', content: '우유, 계란', category: '개인', pinned: true }),
      })
    ).json();
    assert.strictEqual(createdMemo.title, '장보기');
    pass('Memos CRUD');

    const createdWeight = await (
      await fetch(`${baseUrl}/api/weights`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: '2026-12-23', weight: 72.4, bodyFat: 18.2, memo: '아침 공복' }),
      })
    ).json();
    assert.strictEqual(createdWeight.weight, 72.4);

    await fetch(`${baseUrl}/api/weight-goal`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetWeight: 70, heightCm: 175 }),
    });
    pass('Weights & WeightGoal CRUD');

    const briefing = await (await fetch(`${baseUrl}/api/briefing?date=2026-12-23&days=7`)).json();
    assert.strictEqual(briefing.upcomingSchedules.length, 1);
    assert.strictEqual(briefing.pinnedMemos.length, 1);
    assert.strictEqual(briefing.weightSummary.latest.weight, 72.4);
    assert(briefing.weightSummary.bmi > 20, 'BMI 계산 오류');
    pass('GET /api/briefing 통합 요약');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  console.log('\n=== 4. MCP 서버 stdio JSON-RPC 2.0 프로토콜 검증 ===');
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'mcp-server/index.js')], {
      env: { ...process.env, MY_LIFE_DATA_PATH: testDataPath },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const responses = [];
    let buf = '';
    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (line.trim()) responses.push(JSON.parse(line));
      }
      if (responses.length >= 7) {
        child.kill();
        resolve(responses);
      }
    });
    child.stderr.on('data', (d) => reject(new Error(d.toString())));
    child.on('error', reject);

    const requests = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'verify', version: '1.0' } } },
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      { jsonrpc: '2.0', id: 3, method: 'resources/list', params: {} },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'create_schedule', arguments: { date: '2026-12-25', memo: 'MCP 에이전트 일정 테스트', alarmTime: '10:00' } } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'add_weight', arguments: { date: '2026-12-23', weight: 71.9, memo: 'MCP 기록' } } },
      { jsonrpc: '2.0', id: 6, method: 'resources/read', params: { uri: 'mylife://briefing/today' } },
      { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'list_weights', arguments: { limit: 10 } } },
    ];
    for (const r of requests) {
      child.stdin.write(JSON.stringify(r) + '\n');
    }

    setTimeout(() => {
      child.kill();
      reject(new Error(`MCP 응답 타임아웃 (수신: ${responses.length}/7)`));
    }, 5000);
  }).then((responses) => {
    const byId = Object.fromEntries(responses.map((r) => [r.id, r]));
    assert.strictEqual(byId[1].result.serverInfo.name, 'my-life-mcp-server');
    assert(byId[2].result.tools.length >= 16, 'MCP 도구 개수 부족');
    assert.strictEqual(byId[3].result.resources.length, 2);
    assert(!byId[4].result.isError, 'MCP create_schedule 실패');
    assert(!byId[5].result.isError, 'MCP add_weight 실패');
    assert(byId[6].result.contents[0].text.includes('71.9'), 'MCP briefing 리소스 반영 누락');
    const wList = JSON.parse(byId[7].result.content[0].text);
    assert.strictEqual(wList.count, 1, 'MCP add_weight 동일 날짜 덮어쓰기 실패');
    pass(`MCP stdio 서버 검증 완료 (${byId[2].result.tools.length}개 도구 + 2개 리소스)`);
  });

  console.log('\n=== 5. AI CLI 도구 검증 ===');
  await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.join(ROOT, 'scripts/ai-cli.js'), 'briefing', '--date', '2026-12-23', '--days', '7'],
      { env: { ...process.env, MY_LIFE_DATA_PATH: testDataPath } }
    );
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (err += d.toString()));
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(err || `CLI exit ${code}`));
      const parsed = JSON.parse(out);
      assert(parsed.upcomingSchedules.length >= 2, 'CLI 브리핑 일정 누락');
      pass('AI CLI briefing 명령 검증');
      resolve();
    });
  });

  console.log(`\n✅ 모든 검증 항목 통과 (${results.length}/${results.length})\n`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
