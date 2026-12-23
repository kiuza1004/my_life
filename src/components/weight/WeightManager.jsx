import React, { useState, useMemo } from 'react';
import dayjs from 'dayjs';
import { useApp } from '../../context/AppContext';

const PERIODS = [
  { label: '7일', days: 7 },
  { label: '30일', days: 30 },
  { label: '90일', days: 90 },
  { label: '전체', days: 9999 },
];

const getBmiStatus = (bmi) => {
  if (!bmi) return null;
  if (bmi < 18.5) return { label: '저체중', color: '#1E88E5' };
  if (bmi < 23) return { label: '정상', color: '#2E7D32' };
  if (bmi < 25) return { label: '과체중', color: '#F57C00' };
  return { label: '비만', color: '#D32F2F' };
};

function WeightChart({ records, targetWeight }) {
  const [activeIdx, setActiveIdx] = useState(null);

  if (records.length === 0) {
    return (
      <div className="chart-empty">
        체중을 기록하면 변화 그래프가 여기에 표시됩니다.
      </div>
    );
  }

  const W = 560;
  const H = 210;
  const padL = 44;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const vals = records.map((r) => r.weight);
  if (targetWeight != null) vals.push(targetWeight);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const margin = Math.max(1, (rawMax - rawMin) * 0.2);
  const minY = Math.floor((rawMin - margin) * 2) / 2;
  const maxY = Math.ceil((rawMax + margin) * 2) / 2;
  const spanY = Math.max(1, maxY - minY);

  const getX = (idx) =>
    records.length === 1 ? padL + plotW / 2 : padL + (idx / (records.length - 1)) * plotW;
  const getY = (val) => padT + plotH - ((val - minY) / spanY) * plotH;

  const points = records.map((r, i) => ({ x: getX(i), y: getY(r.weight), r }));
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L${points[points.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${points[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const v = minY + spanY * t;
    return { val: Math.round(v * 10) / 10, y: getY(v) };
  });

  const targetY = targetWeight != null ? getY(targetWeight) : null;
  const hovered = activeIdx != null ? points[activeIdx] : points[points.length - 1];

  return (
    <div className="chart-container">
      {hovered && (
        <div className="chart-readout">
          <span>{hovered.r.date} ({hovered.r.time})</span>
          <strong>{hovered.r.weight} kg</strong>
          {hovered.r.bodyFat != null && <span>체지방 {hovered.r.bodyFat}%</span>}
          {hovered.r.memo && <span className="muted">· {hovered.r.memo}</span>}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="weight-svg" role="img" aria-label="체중 변화 차트">
        <defs>
          <linearGradient id="weightAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4A90D9" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#4A90D9" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((t, i) => (
          <g key={i}>
            <line x1={padL} y1={t.y} x2={W - padR} y2={t.y} stroke="#E8EDF5" strokeWidth="1" />
            <text x={padL - 6} y={t.y + 4} textAnchor="end" fontSize="10" fill="#7A869A">
              {t.val.toFixed(1)}
            </text>
          </g>
        ))}

        {targetY != null && (
          <g>
            <line
              x1={padL}
              y1={targetY}
              x2={W - padR}
              y2={targetY}
              stroke="#2E7D32"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <text x={W - padR - 2} y={targetY - 5} textAnchor="end" fontSize="10" fontWeight="700" fill="#2E7D32">
              목표 {targetWeight}kg
            </text>
          </g>
        )}

        {areaPath && <path d={areaPath} fill="url(#weightAreaGrad)" />}
        {points.length > 1 && (
          <path d={linePath} fill="none" stroke="#4A90D9" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        )}

        {points.map((p, idx) => {
          const isSelected = activeIdx === idx || (activeIdx == null && idx === points.length - 1);
          const showLabel =
            records.length <= 7 ||
            idx === 0 ||
            idx === points.length - 1 ||
            idx === Math.floor(records.length / 2);
          return (
            <g key={p.r.id}>
              <circle
                cx={p.x}
                cy={p.y}
                r={isSelected ? 5.5 : 3.8}
                fill={isSelected ? '#FF7043' : '#4A90D9'}
                stroke="#fff"
                strokeWidth="2"
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => setActiveIdx(idx)}
              />
              {showLabel && (
                <text x={p.x} y={H - 8} textAnchor="middle" fontSize="10" fill="#7A869A">
                  {p.r.date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function WeightManager() {
  const {
    weights,
    weightGoal,
    today,
    addWeight,
    editWeight,
    removeWeight,
    updateWeightGoal,
    showToast,
  } = useApp();

  const [date, setDate] = useState(today);
  const [time, setTime] = useState(() => dayjs().format('HH:mm'));
  const [weightInput, setWeightInput] = useState('');
  const [bodyFatInput, setBodyFatInput] = useState('');
  const [memo, setMemo] = useState('');
  const [editingId, setEditingId] = useState(null);

  const [periodDays, setPeriodDays] = useState(30);
  const [goalOpen, setGoalOpen] = useState(false);
  const [targetWeightInput, setTargetWeightInput] = useState(weightGoal?.targetWeight ?? '');
  const [heightInput, setHeightInput] = useState(weightGoal?.heightCm ?? '');

  const sortedDesc = useMemo(
    () => [...weights].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)),
    [weights]
  );

  const chartRecords = useMemo(() => {
    const cutoff =
      periodDays >= 9999
        ? '0000-00-00'
        : dayjs(today).subtract(periodDays - 1, 'day').format('YYYY-MM-DD');
    return [...weights]
      .filter((w) => w.date >= cutoff)
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }, [weights, periodDays, today]);

  const stats = useMemo(() => {
    const latest = sortedDesc[0] || null;
    const prev = sortedDesc[1] || null;
    const delta = latest && prev ? Math.round((latest.weight - prev.weight) * 10) / 10 : null;
    const vals = chartRecords.map((r) => r.weight);
    const avg = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
    const min = vals.length ? Math.min(...vals) : null;
    const max = vals.length ? Math.max(...vals) : null;

    let bmi = null;
    if (latest && weightGoal?.heightCm > 0) {
      const h = weightGoal.heightCm / 100;
      bmi = Math.round((latest.weight / (h * h)) * 10) / 10;
    }

    const toGoal =
      latest && weightGoal?.targetWeight != null
        ? Math.round((latest.weight - weightGoal.targetWeight) * 10) / 10
        : null;

    return { latest, delta, avg, min, max, bmi, bmiStatus: getBmiStatus(bmi), toGoal };
  }, [sortedDesc, chartRecords, weightGoal]);

  const resetForm = () => {
    setDate(today);
    setTime(dayjs().format('HH:mm'));
    setWeightInput('');
    setBodyFatInput('');
    setMemo('');
    setEditingId(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const w = Number(weightInput);
    if (!Number.isFinite(w) || w <= 0 || w > 400) {
      showToast('올바른 체중(kg)을 입력해 주세요.', 'warn');
      return;
    }
    const payload = {
      date,
      time,
      weight: w,
      bodyFat: bodyFatInput === '' ? null : Number(bodyFatInput),
      memo: memo.trim(),
    };
    if (editingId) {
      await editWeight(editingId, payload);
      showToast('체중 기록을 수정했습니다.', 'success');
    } else {
      await addWeight(payload);
      showToast(`${w}kg 체중을 기록했습니다.`, 'success');
    }
    resetForm();
  };

  const handleSaveGoal = async (e) => {
    e.preventDefault();
    await updateWeightGoal({
      targetWeight: targetWeightInput === '' ? null : Number(targetWeightInput),
      heightCm: heightInput === '' ? null : Number(heightInput),
    });
    setGoalOpen(false);
    showToast('목표 체중/신장 정보를 저장했습니다.', 'success');
  };

  const handleEdit = (item) => {
    setEditingId(item.id);
    setDate(item.date);
    setTime(item.time || '08:00');
    setWeightInput(String(item.weight));
    setBodyFatInput(item.bodyFat != null ? String(item.bodyFat) : '');
    setMemo(item.memo || '');
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`${item.date} (${item.weight}kg) 기록을 삭제하시겠습니까?`)) return;
    await removeWeight(item.id);
    if (editingId === item.id) resetForm();
    showToast('기록을 삭제했습니다.', 'info');
  };

  return (
    <div className="module-stack">
      {/* Stats Summary */}
      <section className="card">
        <div className="card-top-row mb-10">
          <div>
            <h2 className="module-title">⚖️ 체중 관리</h2>
            <p className="module-sub">총 {weights.length}회 기록 · 목표와 BMI 자동 추적</p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setTargetWeightInput(weightGoal?.targetWeight ?? '');
              setHeightInput(weightGoal?.heightCm ?? '');
              setGoalOpen((v) => !v);
            }}
          >
            🎯 목표 설정
          </button>
        </div>

        {goalOpen && (
          <form onSubmit={handleSaveGoal} className="goal-panel mb-12">
            <div className="inline-group">
              <div className="flex-1">
                <label className="small-label">목표 체중 (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  className="input"
                  placeholder="예: 70.0"
                  value={targetWeightInput}
                  onChange={(e) => setTargetWeightInput(e.target.value)}
                />
              </div>
              <div className="flex-1">
                <label className="small-label">키 (cm, BMI 계산)</label>
                <input
                  type="number"
                  step="0.5"
                  className="input"
                  placeholder="예: 175"
                  value={heightInput}
                  onChange={(e) => setHeightInput(e.target.value)}
                />
              </div>
            </div>
            <div className="btn-group mt-8">
              <button type="submit" className="btn btn-primary btn-sm flex-1">저장</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setGoalOpen(false)}>닫기</button>
            </div>
          </form>
        )}

        <div className="stat-grid">
          <div className="stat-card">
            <span className="stat-label">현재 체중</span>
            <strong className="stat-value">
              {stats.latest ? `${stats.latest.weight} kg` : '--'}
            </strong>
            {stats.delta != null && (
              <span className={`stat-delta ${stats.delta <= 0 ? 'down' : 'up'}`}>
                직전 대비 {stats.delta > 0 ? `+${stats.delta}` : stats.delta} kg
              </span>
            )}
          </div>

          <div className="stat-card">
            <span className="stat-label">목표까지</span>
            <strong className="stat-value">
              {stats.toGoal != null
                ? stats.toGoal === 0
                  ? '달성! 🎉'
                  : `${stats.toGoal > 0 ? '-' : '+'}${Math.abs(stats.toGoal)} kg`
                : '--'}
            </strong>
            <span className="stat-meta">
              {weightGoal?.targetWeight ? `목표 ${weightGoal.targetWeight}kg` : '목표 미설정'}
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-label">BMI 지수</span>
            <strong className="stat-value">{stats.bmi ?? '--'}</strong>
            {stats.bmiStatus ? (
              <span className="stat-meta" style={{ color: stats.bmiStatus.color, fontWeight: 700 }}>
                {stats.bmiStatus.label}
              </span>
            ) : (
              <span className="stat-meta">키 입력 시 계산</span>
            )}
          </div>

          <div className="stat-card">
            <span className="stat-label">기간 통계</span>
            <strong className="stat-value">{stats.avg ? `${stats.avg} kg` : '--'}</strong>
            <span className="stat-meta">
              {stats.min != null ? `최저 ${stats.min} / 최고 ${stats.max}` : '평균 체중'}
            </span>
          </div>
        </div>
      </section>

      {/* Quick Entry Form */}
      <section className="card">
        <div className="section-subtitle mb-8">{editingId ? '체중 기록 수정' : '오늘 체중 기록'}</div>
        <form onSubmit={handleSubmit}>
          <div className="weight-form-grid">
            <div>
              <label className="small-label">날짜</label>
              <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div>
              <label className="small-label">시각</label>
              <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
            <div>
              <label className="small-label">체중 (kg) *</label>
              <input
                type="number"
                step="0.1"
                className="input"
                placeholder="72.5"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="small-label">체지방률 (%, 선택)</label>
              <input
                type="number"
                step="0.1"
                className="input"
                placeholder="18.5"
                value={bodyFatInput}
                onChange={(e) => setBodyFatInput(e.target.value)}
              />
            </div>
          </div>

          <input
            type="text"
            className="input mt-8"
            placeholder="메모 (예: 아침 공복, 운동 후, 저녁 식후)"
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
          />

          <div className="btn-group mt-10">
            <button type="submit" className="btn btn-primary flex-1">
              {editingId ? '수정 저장' : '체중 기록'}
            </button>
            {editingId && (
              <button type="button" className="btn btn-outline" onClick={resetForm}>
                취소
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Chart */}
      <section className="card">
        <div className="card-top-row mb-8">
          <span className="section-subtitle">📈 체중 변화 추이</span>
          <div className="chip-row compact">
            {PERIODS.map((p) => (
              <button
                key={p.days}
                type="button"
                className={`chip ${periodDays === p.days ? 'active' : ''}`}
                onClick={() => setPeriodDays(p.days)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <WeightChart records={chartRecords} targetWeight={weightGoal?.targetWeight ?? null} />
      </section>

      {/* History List */}
      <section className="card">
        <div className="section-subtitle mb-8">기록 내역 ({sortedDesc.length}건)</div>
        {sortedDesc.length === 0 ? (
          <p className="empty-text">아직 체중 기록이 없습니다.</p>
        ) : (
          <div className="weight-history-list">
            {sortedDesc.map((item, idx) => {
              const prev = sortedDesc[idx + 1];
              const diff = prev ? Math.round((item.weight - prev.weight) * 10) / 10 : null;
              return (
                <div key={item.id} className="weight-row">
                  <div className="weight-row-left">
                    <div className="weight-row-date">
                      {item.date} <span className="muted">{item.time}</span>
                      {item.source && item.source !== 'user' && <span className="ai-tag ml-6">🤖 AI</span>}
                    </div>
                    {item.memo && <div className="weight-row-memo">{item.memo}</div>}
                  </div>
                  <div className="weight-row-right">
                    <div className="weight-val-group">
                      <strong>{item.weight.toFixed(1)} kg</strong>
                      {item.bodyFat != null && <span className="muted small">({item.bodyFat}%)</span>}
                      {diff != null && (
                        <span className={`diff-badge ${diff <= 0 ? 'down' : 'up'}`}>
                          {diff > 0 ? `+${diff}` : diff}
                        </span>
                      )}
                    </div>
                    <div className="item-actions">
                      <button type="button" className="icon-btn" onClick={() => handleEdit(item)} title="수정">
                        ✏️
                      </button>
                      <button type="button" className="icon-btn danger" onClick={() => handleDelete(item)} title="삭제">
                        ✕
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
