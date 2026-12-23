#!/usr/bin/env node
/**
 * My Life Manager — Model Context Protocol (MCP) stdio Server
 * Compatible with Antigravity, Claude Desktop, Claude Code, Gemini CLI, Cursor, etc.
 * Zero paid services, reads/writes shared data/my_life_data.json directly.
 */
import readline from 'readline';
import dayjs from 'dayjs';
import {
  DATA_PATH,
  loadData,
  saveData,
  loadSyncConfig,
  saveSyncConfig,
  createScheduleRecord,
  updateScheduleRecord,
  deleteScheduleRecord,
  createAnniversaryRecord,
  deleteAnniversaryRecord,
  createMemoRecord,
  updateMemoRecord,
  deleteMemoRecord,
  addWeightRecord,
  upsertWeightByDateRecord,
  updateWeightRecord,
  deleteWeightRecord,
  updateWeightGoalRecord,
  buildBriefing,
} from '../server/store.js';
import { syncWithGist } from '../server/gistSync.js';

const SERVER_INFO = {
  name: 'my-life-mcp-server',
  version: '1.0.0',
};

const PROTOCOL_VERSION = '2024-11-05';

const TOOLS = [
  {
    name: 'get_briefing',
    description: '오늘과 향후 N일간의 일정, 다가오는 기념일, 고정 메모, 최근 체중 및 목표 진행 상황을 한 번에 요약 조회합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: '기준 날짜 (YYYY-MM-DD, 생략 시 오늘)' },
        days: { type: 'number', description: '조회할 향후 일수 (기본 7일, 최대 90일)' },
      },
    },
  },
  {
    name: 'list_schedules',
    description: '일정 목록을 날짜, 기간, 키워드, 완료 여부로 검색합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: '특정 날짜 (YYYY-MM-DD)' },
        fromDate: { type: 'string', description: '시작 날짜 (YYYY-MM-DD)' },
        toDate: { type: 'string', description: '종료 날짜 (YYYY-MM-DD)' },
        keyword: { type: 'string', description: '일정 메모 검색 키워드' },
        completed: { type: 'boolean', description: '완료 여부 필터 (true/false)' },
      },
    },
  },
  {
    name: 'create_schedule',
    description: '새 일정을 등록합니다. 알람 시간과 사전 알림도 함께 설정할 수 있습니다.',
    inputSchema: {
      type: 'object',
      required: ['date', 'memo'],
      properties: {
        date: { type: 'string', description: '일정 날짜 (YYYY-MM-DD)' },
        memo: { type: 'string', description: '일정 내용' },
        alarmEnabled: { type: 'boolean', description: '알람 사용 여부' },
        alarmTime: { type: 'string', description: '알람 시각 (HH:mm, 예: 14:30)' },
        alarmBefore: {
          type: 'string',
          enum: ['none', '10min', '30min', '1hour', '2hour', '1day'],
          description: '사전 알림 설정',
        },
        alarmType: {
          type: 'string',
          enum: ['sound', 'vibration', 'both'],
          description: '알림 방식',
        },
        alarmSound: {
          type: 'string',
          enum: ['default', 'bell', 'chime', 'alert', 'melody'],
          description: '알림 소리',
        },
      },
    },
  },
  {
    name: 'update_schedule',
    description: '기존 일정의 날짜, 내용, 알람 설정 또는 완료 여부를 수정합니다.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: '수정할 일정 ID' },
        date: { type: 'string', description: '변경할 날짜 (YYYY-MM-DD)' },
        memo: { type: 'string', description: '변경할 일정 내용' },
        alarmEnabled: { type: 'boolean' },
        alarmTime: { type: 'string' },
        alarmBefore: { type: 'string' },
        completed: { type: 'boolean', description: '완료 처리 여부' },
      },
    },
  },
  {
    name: 'complete_schedule',
    description: '일정을 완료 또는 미완료 상태로 체크합니다.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: '일정 ID' },
        completed: { type: 'boolean', description: 'true=완료, false=미완료 (기본 true)' },
      },
    },
  },
  {
    name: 'delete_schedule',
    description: '일정을 삭제합니다.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: '삭제할 일정 ID' },
      },
    },
  },
  {
    name: 'list_anniversaries',
    description: '매년 반복되는 기념일 전체 목록을 조회합니다.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'create_anniversary',
    description: '매년 반복되는 기념일을 추가합니다.',
    inputSchema: {
      type: 'object',
      required: ['month', 'day', 'content'],
      properties: {
        month: { type: 'number', description: '월 (1~12)' },
        day: { type: 'number', description: '일 (1~31)' },
        content: { type: 'string', description: '기념일 내용' },
      },
    },
  },
  {
    name: 'delete_anniversary',
    description: '기념일을 삭제합니다.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' } },
    },
  },
  {
    name: 'list_memos',
    description: '메모 목록을 키워드, 카테고리, 고정 여부로 조회합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        keyword: { type: 'string', description: '제목/내용/태그 검색어' },
        category: { type: 'string', description: '카테고리 필터 (일반, 업무, 개인, 아이디어, 할일, 건강)' },
        pinnedOnly: { type: 'boolean', description: '고정된 메모만 조회' },
      },
    },
  },
  {
    name: 'create_memo',
    description: '새 메모를 작성합니다. 체크리스트 항목도 함께 추가할 수 있습니다.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '메모 제목' },
        content: { type: 'string', description: '메모 본문' },
        category: { type: 'string', description: '카테고리 (기본: 일반)' },
        tags: { type: 'array', items: { type: 'string' }, description: '태그 목록' },
        pinned: { type: 'boolean', description: '상단 고정 여부' },
        checklist: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string' },
              done: { type: 'boolean' },
            },
          },
          description: '체크리스트 항목 목록',
        },
      },
    },
  },
  {
    name: 'update_memo',
    description: '기존 메모를 수정합니다.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        content: { type: 'string' },
        category: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        pinned: { type: 'boolean' },
        checklist: { type: 'array' },
      },
    },
  },
  {
    name: 'delete_memo',
    description: '메모를 삭제합니다.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' } },
    },
  },
  {
    name: 'list_weights',
    description: '체중 기록 목록과 목표 체중/키/BMI 통계를 조회합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        fromDate: { type: 'string', description: '시작 날짜 (YYYY-MM-DD)' },
        toDate: { type: 'string', description: '종료 날짜 (YYYY-MM-DD)' },
        limit: { type: 'number', description: '최근 N건만 조회 (기본 30)' },
      },
    },
  },
  {
    name: 'add_weight',
    description: '체중 기록을 추가합니다.',
    inputSchema: {
      type: 'object',
      required: ['weight'],
      properties: {
        weight: { type: 'number', description: '체중 (kg, 예: 72.4)' },
        date: { type: 'string', description: '날짜 (YYYY-MM-DD, 생략 시 오늘)' },
        time: { type: 'string', description: '시각 (HH:mm, 생략 시 현재)' },
        bodyFat: { type: 'number', description: '체지방률 (%, 선택)' },
        memo: { type: 'string', description: '메모 (예: 아침 공복)' },
      },
    },
  },
  {
    name: 'update_weight_goal',
    description: '목표 체중(kg), 키(cm), 표시 단위(kg/lb)를 설정합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        targetWeight: { type: 'number', description: '목표 체중 (kg 기준)' },
        heightCm: { type: 'number', description: '키 (cm)' },
        unit: { type: 'string', enum: ['kg', 'lb'], description: '표시 단위' },
      },
    },
  },
  {
    name: 'delete_weight',
    description: '체중 기록을 삭제합니다.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' } },
    },
  },
  {
    name: 'sync_gist',
    description: 'GitHub Gist 클라우드 동기화가 설정된 경우 최신 데이터를 양방향 동기화합니다.',
    inputSchema: { type: 'object', properties: {} },
  },
];

const RESOURCES = [
  {
    uri: 'mylife://briefing/today',
    name: '오늘의 라이프 브리핑',
    description: '오늘 일정, 다가오는 일정/기념일, 고정 메모, 최근 체중 요약',
    mimeType: 'application/json',
  },
  {
    uri: 'mylife://data/all',
    name: '전체 마이 라이프 JSON 데이터',
    description: `공용 JSON 데이터 (${DATA_PATH})`,
    mimeType: 'application/json',
  },
];

const executeTool = async (name, args = {}) => {
  const actor = 'mcp-agent';

  switch (name) {
    case 'get_briefing': {
      const data = loadData();
      return buildBriefing(data, args.date || dayjs().format('YYYY-MM-DD'), Number(args.days) || 7);
    }
    case 'list_schedules': {
      const data = loadData();
      let items = data.schedules;
      if (args.date) items = items.filter((s) => s.date === args.date);
      if (args.fromDate) items = items.filter((s) => s.date >= args.fromDate);
      if (args.toDate) items = items.filter((s) => s.date <= args.toDate);
      if (args.keyword) {
        const kw = String(args.keyword).toLowerCase();
        items = items.filter((s) => s.memo.toLowerCase().includes(kw));
      }
      if (typeof args.completed === 'boolean') {
        items = items.filter((s) => Boolean(s.completed) === args.completed);
      }
      items = [...items].sort((a, b) => a.date.localeCompare(b.date));
      return { count: items.length, schedules: items };
    }
    case 'create_schedule': {
      const alarmEnabled = args.alarmEnabled !== undefined ? Boolean(args.alarmEnabled) : Boolean(args.alarmTime);
      const created = createScheduleRecord(
        {
          date: args.date,
          memo: args.memo,
          alarmEnabled,
          alarmTime: alarmEnabled ? (args.alarmTime || '09:00') : null,
          alarmBefore: args.alarmBefore || 'none',
          alarmType: args.alarmType || 'both',
          alarmSound: args.alarmSound || 'default',
        },
        actor
      );
      return { created };
    }
    case 'update_schedule': {
      const { id, ...rest } = args;
      const updated = updateScheduleRecord(id, rest, actor);
      if (!updated) throw new Error(`일정 ID(${id})를 찾을 수 없습니다.`);
      return { updated };
    }
    case 'complete_schedule': {
      const completed = args.completed !== undefined ? Boolean(args.completed) : true;
      const updated = updateScheduleRecord(args.id, { completed }, actor);
      if (!updated) throw new Error(`일정 ID(${args.id})를 찾을 수 없습니다.`);
      return { updated };
    }
    case 'delete_schedule': {
      const ok = deleteScheduleRecord(args.id, actor);
      if (!ok) throw new Error(`일정 ID(${args.id})를 찾을 수 없습니다.`);
      return { deleted: true, id: args.id };
    }
    case 'list_anniversaries': {
      const data = loadData();
      const sorted = [...data.anniversaries].sort((a, b) => a.month - b.month || a.day - b.day);
      return { count: sorted.length, anniversaries: sorted };
    }
    case 'create_anniversary': {
      const created = createAnniversaryRecord(args, actor);
      return { created };
    }
    case 'delete_anniversary': {
      const ok = deleteAnniversaryRecord(args.id, actor);
      if (!ok) throw new Error(`기념일 ID(${args.id})를 찾을 수 없습니다.`);
      return { deleted: true, id: args.id };
    }
    case 'list_memos': {
      const data = loadData();
      let items = data.memos;
      if (args.category) items = items.filter((m) => m.category === args.category);
      if (args.pinnedOnly) items = items.filter((m) => m.pinned);
      if (args.keyword) {
        const kw = String(args.keyword).toLowerCase();
        items = items.filter(
          (m) =>
            m.title.toLowerCase().includes(kw) ||
            m.content.toLowerCase().includes(kw) ||
            (m.tags || []).some((t) => t.toLowerCase().includes(kw))
        );
      }
      return { count: items.length, memos: items };
    }
    case 'create_memo': {
      const created = createMemoRecord(args, actor);
      return { created };
    }
    case 'update_memo': {
      const { id, ...rest } = args;
      const updated = updateMemoRecord(id, rest, actor);
      if (!updated) throw new Error(`메모 ID(${id})를 찾을 수 없습니다.`);
      return { updated };
    }
    case 'delete_memo': {
      const ok = deleteMemoRecord(args.id, actor);
      if (!ok) throw new Error(`메모 ID(${args.id})를 찾을 수 없습니다.`);
      return { deleted: true, id: args.id };
    }
    case 'list_weights': {
      const data = loadData();
      let items = data.weights;
      if (args.fromDate) items = items.filter((w) => w.date >= args.fromDate);
      if (args.toDate) items = items.filter((w) => w.date <= args.toDate);
      items = [...items].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
      const limit = Number(args.limit) || 30;
      const sliced = items.slice(0, limit);
      const avg = sliced.length
        ? Math.round((sliced.reduce((acc, w) => acc + w.weight, 0) / sliced.length) * 10) / 10
        : null;
      return {
        count: items.length,
        weightGoal: data.weightGoal,
        averageWeight: avg,
        weights: sliced,
      };
    }
    case 'add_weight': {
      const created = upsertWeightByDateRecord(
        {
          date: args.date || dayjs().format('YYYY-MM-DD'),
          time: args.time || dayjs().format('HH:mm'),
          weight: Number(args.weight),
          bodyFat: args.bodyFat ?? null,
          memo: args.memo || '',
        },
        actor
      );
      return { created };
    }
    case 'update_weight_goal': {
      const goal = updateWeightGoalRecord(args, actor);
      return { weightGoal: goal };
    }
    case 'delete_weight': {
      const ok = deleteWeightRecord(args.id, actor);
      if (!ok) throw new Error(`체중 ID(${args.id})를 찾을 수 없습니다.`);
      return { deleted: true, id: args.id };
    }
    case 'sync_gist': {
      const cfg = loadSyncConfig();
      if (!cfg.gist.token) throw new Error('GitHub Gist 토큰이 설정되지 않았습니다.');
      const res = await syncWithGist(cfg.gist, loadData());
      saveData(res.data);
      if (res.gistId && res.gistId !== cfg.gist.gistId) {
        saveSyncConfig({ gist: { gistId: res.gistId } });
      }
      return { ok: true, mode: res.mode, gistId: res.gistId };
    }
    default:
      throw new Error(`알 수 없는 도구입니다: ${name}`);
  }
};

const send = (msg) => {
  process.stdout.write(JSON.stringify(msg) + '\n');
};

const sendError = (id, code, message) => {
  send({ jsonrpc: '2.0', id, error: { code, message } });
};

const handleMessage = async (msg) => {
  const { id, method, params } = msg;

  // Notifications have no id and expect no response
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {
            tools: {},
            resources: {},
          },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }

    if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      try {
        const result = await executeTool(toolName, toolArgs);
        send({
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
          },
        });
      } catch (toolErr) {
        send({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: `오류: ${toolErr.message}` }],
          },
        });
      }
      return;
    }

    if (method === 'resources/list') {
      send({ jsonrpc: '2.0', id, result: { resources: RESOURCES } });
      return;
    }

    if (method === 'resources/read') {
      const uri = params?.uri;
      if (uri === 'mylife://briefing/today') {
        const briefing = buildBriefing(loadData());
        send({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(briefing, null, 2) }],
          },
        });
        return;
      }
      if (uri === 'mylife://data/all') {
        const data = loadData();
        send({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }],
          },
        });
        return;
      }
      sendError(id, -32602, `알 수 없는 리소스 URI: ${uri}`);
      return;
    }

    sendError(id, -32601, `지원하지 않는 메서드: ${method}`);
  } catch (err) {
    sendError(id, -32603, err.message || '내부 오류');
  }
};

const rl = readline.createInterface({
  input: process.stdin,
  terminal: false,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const parsed = JSON.parse(trimmed);
    handleMessage(parsed);
  } catch (err) {
    sendError(null, -32700, `JSON 파싱 오류: ${err.message}`);
  }
});
