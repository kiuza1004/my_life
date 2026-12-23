#!/usr/bin/env node
/**
 * My Life Manager — AI Agent & Terminal CLI Helper
 * Usage examples:
 *   node scripts/ai-cli.js briefing [--date YYYY-MM-DD] [--days 7]
 *   node scripts/ai-cli.js schedule list [--date YYYY-MM-DD] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--keyword text]
 *   node scripts/ai-cli.js schedule add --date 2026-12-24 --memo "치과 예약" [--time 15:00] [--before 30min]
 *   node scripts/ai-cli.js schedule complete <id> [--undo]
 *   node scripts/ai-cli.js schedule delete <id>
 *   node scripts/ai-cli.js memo list [--keyword text] [--category 업무]
 *   node scripts/ai-cli.js memo add --title "제목" --content "내용" [--category 일반] [--pinned]
 *   node scripts/ai-cli.js memo delete <id>
 *   node scripts/ai-cli.js weight list [--limit 10]
 *   node scripts/ai-cli.js weight add --weight 72.5 [--date YYYY-MM-DD] [--bodyFat 18.2] [--memo "공복"]
 *   node scripts/ai-cli.js weight goal [--target 70] [--height 175]
 */
import dayjs from 'dayjs';
import {
  loadData,
  buildBriefing,
  createScheduleRecord,
  updateScheduleRecord,
  deleteScheduleRecord,
  createMemoRecord,
  deleteMemoRecord,
  addWeightRecord,
  updateWeightGoalRecord,
  createAnniversaryRecord,
  deleteAnniversaryRecord,
} from '../server/store.js';

const parseArgs = (argv) => {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(token);
    }
  }
  return { positional, flags };
};

const { positional, flags } = parseArgs(process.argv.slice(2));
const [domain, action, targetId] = positional;
const actor = flags.actor || 'cli-agent';

const out = (obj) => console.log(JSON.stringify(obj, null, 2));

try {
  if (!domain || domain === 'help' || flags.help) {
    console.log(`My Life AI CLI 사용법:
  briefing [--date YYYY-MM-DD] [--days 7]
  schedule list [--date YYYY-MM-DD] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--keyword 단어]
  schedule add --date YYYY-MM-DD --memo "내용" [--time HH:mm] [--before none|10min|30min|1hour|2hour|1day]
  schedule complete <id> [--undo]
  schedule delete <id>
  anniversary list | add --month 5 --day 5 --content "어린이날" | delete <id>
  memo list [--keyword 단어] [--category 카테고리]
  memo add --title "제목" --content "내용" [--category 일반] [--pinned]
  memo delete <id>
  weight list [--limit 30]
  weight add --weight 72.5 [--date YYYY-MM-DD] [--time HH:mm] [--bodyFat 18.5] [--memo "공복"]
  weight goal [--target 70] [--height 175]`);
    process.exit(0);
  }

  if (domain === 'briefing') {
    const data = loadData();
    out(buildBriefing(data, flags.date || dayjs().format('YYYY-MM-DD'), Number(flags.days) || 7));
    process.exit(0);
  }

  if (domain === 'schedule') {
    if (action === 'list') {
      const data = loadData();
      let list = data.schedules;
      if (flags.date) list = list.filter((s) => s.date === flags.date);
      if (flags.from) list = list.filter((s) => s.date >= flags.from);
      if (flags.to) list = list.filter((s) => s.date <= flags.to);
      if (flags.keyword) {
        const kw = String(flags.keyword).toLowerCase();
        list = list.filter((s) => s.memo.toLowerCase().includes(kw));
      }
      out({ count: list.length, schedules: list.sort((a, b) => a.date.localeCompare(b.date)) });
    } else if (action === 'add') {
      if (!flags.memo) throw new Error('--memo 값이 필요합니다.');
      const created = createScheduleRecord(
        {
          date: flags.date || dayjs().format('YYYY-MM-DD'),
          memo: flags.memo,
          alarmEnabled: Boolean(flags.time),
          alarmTime: flags.time || null,
          alarmBefore: flags.before || 'none',
        },
        actor
      );
      out({ ok: true, created });
    } else if (action === 'complete') {
      if (!targetId) throw new Error('일정 ID를 입력하세요.');
      const updated = updateScheduleRecord(targetId, { completed: !flags.undo }, actor);
      if (!updated) throw new Error('일정을 찾을 수 없습니다.');
      out({ ok: true, updated });
    } else if (action === 'delete') {
      if (!targetId) throw new Error('일정 ID를 입력하세요.');
      const ok = deleteScheduleRecord(targetId, actor);
      if (!ok) throw new Error('일정을 찾을 수 없습니다.');
      out({ ok: true, deleted: targetId });
    } else {
      throw new Error(`알 수 없는 schedule 명령: ${action}`);
    }
    process.exit(0);
  }

  if (domain === 'anniversary') {
    if (action === 'list') {
      const data = loadData();
      out({ count: data.anniversaries.length, anniversaries: data.anniversaries });
    } else if (action === 'add') {
      const created = createAnniversaryRecord(
        { month: Number(flags.month), day: Number(flags.day), content: flags.content },
        actor
      );
      out({ ok: true, created });
    } else if (action === 'delete') {
      const ok = deleteAnniversaryRecord(targetId, actor);
      if (!ok) throw new Error('기념일을 찾을 수 없습니다.');
      out({ ok: true, deleted: targetId });
    }
    process.exit(0);
  }

  if (domain === 'memo') {
    if (action === 'list') {
      const data = loadData();
      let list = data.memos;
      if (flags.category) list = list.filter((m) => m.category === flags.category);
      if (flags.keyword) {
        const kw = String(flags.keyword).toLowerCase();
        list = list.filter((m) => m.title.toLowerCase().includes(kw) || m.content.toLowerCase().includes(kw));
      }
      out({ count: list.length, memos: list });
    } else if (action === 'add') {
      const created = createMemoRecord(
        {
          title: flags.title || '',
          content: flags.content || '',
          category: flags.category || '일반',
          pinned: Boolean(flags.pinned),
        },
        actor
      );
      out({ ok: true, created });
    } else if (action === 'delete') {
      const ok = deleteMemoRecord(targetId, actor);
      if (!ok) throw new Error('메모를 찾을 수 없습니다.');
      out({ ok: true, deleted: targetId });
    }
    process.exit(0);
  }

  if (domain === 'weight') {
    if (action === 'list') {
      const data = loadData();
      const sorted = [...data.weights].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
      const limit = Number(flags.limit) || 30;
      out({ count: sorted.length, weightGoal: data.weightGoal, weights: sorted.slice(0, limit) });
    } else if (action === 'add') {
      if (!flags.weight) throw new Error('--weight 값이 필요합니다.');
      const created = addWeightRecord(
        {
          date: flags.date || dayjs().format('YYYY-MM-DD'),
          time: flags.time || dayjs().format('HH:mm'),
          weight: Number(flags.weight),
          bodyFat: flags.bodyFat ? Number(flags.bodyFat) : null,
          memo: flags.memo || '',
        },
        actor
      );
      out({ ok: true, created });
    } else if (action === 'goal') {
      const goal = updateWeightGoalRecord(
        {
          targetWeight: flags.target !== undefined ? Number(flags.target) : undefined,
          heightCm: flags.height !== undefined ? Number(flags.height) : undefined,
        },
        actor
      );
      out({ ok: true, weightGoal: goal });
    }
    process.exit(0);
  }

  throw new Error(`알 수 없는 명령입니다: ${domain}`);
} catch (err) {
  console.error(JSON.stringify({ ok: false, error: err.message }));
  process.exit(1);
}
