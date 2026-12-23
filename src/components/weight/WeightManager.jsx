import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  MIN_WEIGHT_KG,
  MAX_WEIGHT_KG,
  toDisplayWeight,
  toStorageKg,
  unitLabel,
  fmtWeight,
  buildDailySeries,
  sliceByRange,
  calcMovingAverage,
  buildLineChartCSV,
  parseLineChartCSV,
  WEIGHT_LOSS_TIPS,
} from '../../utils/weightUtils';

const RANGES = [
  { label: '30일', value: 30 },
  { label: '90일', value: 90 },
  { label: '1년', value: 365 },
  { label: '전체', value: 'all' },
];

function TrendLineChart({ filtered, goalKg, unit }) {
  const [activeIdx, setActiveIdx] = useState(null);
  const u = unitLabel(unit);

  const maValues = useMemo(() => calcMovingAverage(filtered, 7), [filtered]);

  useEffect(() => {
    setActiveIdx(null);
  }, [filtered.length, unit]);

  if (filtered.length === 0) {
    return (
      <div className="chart-empty">
        체중을 기록하면 추세선과 7일 이동평균선이 여기에 표시됩니다.
      </div>
    );
  }

  const W = 600;
  const H = 240;
  const padL = 48;
  const padR = 18;
  const padT = 18;
  const padB = 32;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const displayWeights = filtered.map((p) => toDisplayWeight(p.kg, unit));
  const displayMa = maValues.map((v) => toDisplayWeight(v, unit));
  const displayGoal = goalKg != null && Number.isFinite(goalKg) ? toDisplayWeight(goalKg, unit) : null;

  const allVals = [...displayWeights, ...displayMa];
  if (displayGoal != null) allVals.push(displayGoal);

  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const margin = Math.max(0.8, (rawMax - rawMin) * 0.18);
  const minY = Math.floor((rawMin - margin) * 2) / 2;
  const maxY = Math.ceil((rawMax + margin) * 2) / 2;
  const spanY = Math.max(1, maxY - minY);

  const getX = (idx) =>
    filtered.length === 1 ? padL + plotW / 2 : padL + (idx / (filtered.length - 1)) * plotW;
  const getY = (val) => padT + plotH - ((val - minY) / spanY) * plotH;

  const points = filtered.map((p, i) => ({
    x: getX(i),
    y: getY(displayWeights[i]),
    maY: getY(displayMa[i]),
    val: displayWeights[i],
    ma: displayMa[i],
    date: p.date,
  }));

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L${points[points.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${points[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : '';
  const maPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.maY.toFixed(1)}`)
    .join(' ');

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = minY + spanY * t;
    return { val, y: getY(val) };
  });

  const goalY = displayGoal != null ? getY(displayGoal) : null;
  const focus = activeIdx != null && points[activeIdx] ? points[activeIdx] : points[points.length - 1];

  return (
    <div className="wt-chart-box">
      <div className="wt-legend-row">
        <span className="wt-legend-item">
          <span className="wt-legend-line solid" />
          체중 ({u})
        </span>
        <span className="wt-legend-item">
          <span className="wt-legend-line dashed" />
          7일 이동평균
        </span>
        {displayGoal != null && (
          <span className="wt-legend-item">
            <span className="wt-legend-line dotted" />
            목표 ({fmtWeight(displayGoal)} {u})
          </span>
        )}
      </div>

      {focus && (
        <div className="chart-readout">
          <span>{focus.date}</span>
          <strong>체중 {fmtWeight(focus.val)} {u}</strong>
          <span className="wt-ma-readout">7일 평균 {fmtWeight(focus.ma)} {u}</span>
        </div>
      )}

      <svg viewBox={`0 0 ${W} ${H}`} className="weight-svg" role="img" aria-label="체중 추세 및 7일 이동평균 그래프">
        <defs>
          <linearGradient id="wtAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#2563EB" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((t, i) => (
          <g key={i}>
            <line x1={padL} y1={t.y} x2={W - padR} y2={t.y} stroke="#E2E8F0" strokeWidth="1" />
            <text x={padL - 7} y={t.y + 4} textAnchor="end" fontSize="10.5" fill="#64748B">
              {t.val.toFixed(1)}
            </text>
          </g>
        ))}

        {goalY != null && (
          <line
            x1={padL}
            y1={goalY}
            x2={W - padR}
            y2={goalY}
            stroke="#D97706"
            strokeWidth="1.6"
            strokeDasharray="3 4"
          />
        )}

        {areaPath && <path d={areaPath} fill="url(#wtAreaGrad)" />}
        {points.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="#2563EB"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {points.length > 1 && (
          <path
            d={maPath}
            fill="none"
            stroke="#059669"
            strokeWidth="2"
            strokeDasharray="6 4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {points.map((p, idx) => {
          const isSelected = activeIdx === idx || (activeIdx == null && idx === points.length - 1);
          const showXLabel =
            filtered.length <= 6 ||
            idx === 0 ||
            idx === points.length - 1 ||
            idx === Math.floor(filtered.length / 2);
          return (
            <g key={p.date}>
              <circle
                cx={p.x}
                cy={p.y}
                r={isSelected ? 5 : 3.2}
                fill={isSelected ? '#2563EB' : '#4F86E8'}
                stroke="#fff"
                strokeWidth="1.8"
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => setActiveIdx(idx)}
              />
              {showXLabel && (
                <text x={p.x} y={H - 8} textAnchor="middle" fontSize="10" fill="#64748B">
                  {p.date.slice(5)}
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
    upsertWeightByDate,
    removeWeightByDate,
    updateWeightGoal,
    importWeightEntriesMap,
    clearAllWeights,
    showToast,
  } = useApp();

  const unit = weightGoal?.unit === 'lb' ? 'lb' : 'kg';
  const u = unitLabel(unit);
  const goalKg = weightGoal?.targetWeight != null && Number.isFinite(Number(weightGoal.targetWeight))
    ? Number(weightGoal.targetWeight)
    : null;
  const heightCm = weightGoal?.heightCm != null && Number.isFinite(Number(weightGoal.heightCm))
    ? Number(weightGoal.heightCm)
    : null;

  const series = useMemo(() => buildDailySeries(weights), [weights]);
  const entryMap = useMemo(() => {
    const m = new Map();
    for (const p of series) m.set(p.date, p.kg);
    return m;
  }, [series]);

  const [entryDate, setEntryDate] = useState(today);
  const [entryWeight, setEntryWeight] = useState(() => {
    const existing = entryMap.get(today);
    return existing != null ? fmtWeight(toDisplayWeight(existing, unit)) : '';
  });
  const [currentRange, setCurrentRange] = useState(30);
  const hydratedTodayRef = useRef(false);
  const prevUnitRef = useRef(unit);

  // Hydrate input when async sync arrives or unit switches; avoid clobbering manual clears after submit
  useEffect(() => {
    const existing = entryMap.get(entryDate);
    if (prevUnitRef.current !== unit) {
      prevUnitRef.current = unit;
      setEntryWeight(existing != null ? fmtWeight(toDisplayWeight(existing, unit)) : '');
      return;
    }
    if (!hydratedTodayRef.current && entryDate === today && existing != null && entryWeight === '') {
      hydratedTodayRef.current = true;
      setEntryWeight(fmtWeight(toDisplayWeight(existing, unit)));
    }
  }, [entryDate, entryMap, unit, today, entryWeight]);

  // Settings modal state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [setGoalInput, setSetGoalInput] = useState('');
  const [setHeightInput, setSetHeightInput] = useState('');
  const [setUnitInput, setSetUnitInput] = useState(unit);

  const fileInputRef = useRef(null);

  // Sync entry weight field when switching date
  const handleDateChange = (nextDate) => {
    setEntryDate(nextDate);
    const existing = entryMap.get(nextDate);
    if (existing != null) {
      setEntryWeight(fmtWeight(toDisplayWeight(existing, unit)));
    } else {
      setEntryWeight('');
    }
  };

  // Filtered chart series
  const filteredSeries = useMemo(
    () => sliceByRange(series, currentRange, today),
    [series, currentRange, today]
  );

  // Reverse chronological list for log table
  const logRows = useMemo(() => [...series].reverse(), [series]);

  // 6 stats + goal progress (exact line_chart formulas)
  const stats = useMemo(() => {
    if (series.length === 0) return null;
    const start = series[0].kg;
    const current = series[series.length - 1].kg;
    const delta = current - start;
    const min = Math.min(...series.map((p) => p.kg));
    const last7 = series.slice(-7);
    const avg7 = last7.reduce((sum, p) => sum + p.kg, 0) / last7.length;

    let bmi = null;
    let bmiClass = '';
    if (heightCm && heightCm > 0) {
      const m = heightCm / 100;
      bmi = current / (m * m);
      bmiClass = bmi >= 25 || bmi < 18.5 ? 'warn' : 'down';
    }

    let goalProgress = null;
    if (goalKg != null && Number.isFinite(goalKg)) {
      const isGainGoal = goalKg > start;
      const totalSpan = Math.abs(start - goalKg);
      const achieved = isGainGoal ? current - start : start - current;
      const pct =
        totalSpan > 0
          ? Math.max(0, Math.min(100, (achieved / totalSpan) * 100))
          : 100;
      const remain = isGainGoal ? goalKg - current : current - goalKg;
      const remainTxt =
        remain > 0
          ? `목표까지 ${fmtWeight(toDisplayWeight(remain, unit))} ${u} 남음`
          : isGainGoal
          ? `🎉 목표 달성! (+${fmtWeight(toDisplayWeight(-remain, unit))} ${u})`
          : `🎉 목표 달성! (${fmtWeight(toDisplayWeight(-remain, unit))} ${u} 초과 감량)`;
      goalProgress = {
        pct,
        text: `목표 ${fmtWeight(toDisplayWeight(goalKg, unit))} ${u} · 진행률 ${pct.toFixed(0)}% · ${remainTxt}`,
      };
    }

    return { start, current, delta, min, avg7, bmi, bmiClass, goalProgress };
  }, [series, heightCm, goalKg, unit, u]);

  const handleRecordSubmit = async (e) => {
    e.preventDefault();
    const raw = parseFloat(entryWeight);
    if (!entryDate || !Number.isFinite(raw)) {
      showToast('날짜와 체중을 입력해 주세요.', 'warn');
      return;
    }
    const kg = toStorageKg(raw, unit);
    if (!Number.isFinite(kg) || kg < MIN_WEIGHT_KG || kg > MAX_WEIGHT_KG) {
      showToast('체중 범위가 올바르지 않습니다 (20~300kg).', 'warn');
      return;
    }
    await upsertWeightByDate(entryDate, kg);
    setEntryWeight('');
    showToast(`${entryDate} 체중 ${fmtWeight(toDisplayWeight(kg, unit))} ${u} 기록 완료`, 'success');
  };

  const handleDeleteRow = async (dateStr) => {
    if (!window.confirm(`${dateStr} 기록을 삭제할까요?`)) return;
    await removeWeightByDate(dateStr);
    if (entryDate === dateStr) setEntryWeight('');
    showToast(`${dateStr} 기록을 삭제했습니다.`, 'info');
  };

  const handleExportCSV = () => {
    const csv = buildLineChartCSV(series);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `weight-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`weight-${today}.csv 내보내기 완료`, 'success');
  };

  const handleImportCSV = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const { entries, count } = parseLineChartCSV(String(reader.result || ''));
        if (count === 0) {
          showToast('가져올 유효한 체중 기록(date,weight_kg)이 없습니다.', 'warn');
          return;
        }
        await importWeightEntriesMap(entries);
        showToast(`${count}건을 가져왔습니다.`, 'success');
      } catch {
        showToast('CSV 가져오기에 실패했습니다.', 'error');
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const openSettings = () => {
    setSetGoalInput(goalKg != null ? fmtWeight(toDisplayWeight(goalKg, unit)) : '');
    setSetHeightInput(heightCm != null ? String(heightCm) : '');
    setSetUnitInput(unit);
    setSettingsOpen(true);
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const goalNum = parseFloat(setGoalInput);
    const heightNum = parseFloat(setHeightInput);
    const nextUnit = setUnitInput === 'lb' ? 'lb' : 'kg';
    // Convert goal to internal kg using the selected unit (matching line_chart invariant)
    const nextGoalKg = Number.isFinite(goalNum) ? toStorageKg(goalNum, nextUnit) : null;
    const nextHeight = Number.isFinite(heightNum) && heightNum >= 100 && heightNum <= 230 ? heightNum : null;

    await updateWeightGoal({
      targetWeight: nextGoalKg,
      heightCm: nextHeight,
      unit: nextUnit,
    });
    setSettingsOpen(false);
    showToast('체중 관리 설정을 저장했습니다.', 'success');
  };

  const handleResetAllWeights = async () => {
    if (!window.confirm('모든 체중 기록과 체중 설정을 삭제합니다. 계속할까요? (일정·메모는 유지됩니다)')) {
      return;
    }
    await clearAllWeights();
    setSettingsOpen(false);
    setEntryWeight('');
    showToast('모든 체중 기록을 삭제했습니다.', 'info');
  };

  return (
    <div className="module-stack">
      {/* 상단 툴바 (line_chart 기준: 내보내기 / 가져오기 / 설정) */}
      <section className="card wt-topbar-card">
        <div className="wt-topbar">
          <h2 className="module-title">⚖️ 체중 기록</h2>
          <div className="wt-topbar-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={handleExportCSV} title="CSV로 내보내기">
              ⬇ 내보내기
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => fileInputRef.current?.click()}
              title="기존 체중기록 앱 CSV 가져오기"
            >
              ⬆ 가져오기
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              style={{ display: 'none' }}
              onChange={handleImportCSV}
            />
            <button type="button" className="btn btn-outline btn-sm" onClick={openSettings} title="설정">
              ⚙
            </button>
          </div>
        </div>
      </section>

      {/* 오늘의 체중 입력 카드 */}
      <section className="card">
        <h3 className="section-subtitle mb-10">오늘의 체중</h3>
        <form className="wt-entry-form" onSubmit={handleRecordSubmit} autoComplete="off">
          <div className="wt-field">
            <label className="small-label" htmlFor="wt-entry-date">날짜</label>
            <input
              id="wt-entry-date"
              type="date"
              className="input"
              value={entryDate}
              onChange={(e) => handleDateChange(e.target.value)}
              required
            />
          </div>
          <div className="wt-field">
            <label className="small-label" htmlFor="wt-entry-weight">체중 ({u})</label>
            <input
              id="wt-entry-weight"
              type="number"
              inputMode="decimal"
              step="0.1"
              min={unit === 'lb' ? 44 : MIN_WEIGHT_KG}
              max={unit === 'lb' ? 662 : MAX_WEIGHT_KG}
              className="input"
              placeholder={unit === 'lb' ? '예: 159.6' : '예: 72.4'}
              value={entryWeight}
              onChange={(e) => setEntryWeight(e.target.value)}
              required
            />
          </div>
          <div className="wt-field-action">
            <button type="submit" className="btn btn-primary btn-block">
              기록
            </button>
          </div>
        </form>
        <p className="hint-text left">
          같은 날짜를 다시 기록하면 덮어씁니다. (기존 체중기록 앱 CSV 그대로 가져오기 가능)
        </p>
      </section>

      {/* 6종 통계 카드: 시작 / 현재 / 변화 / 최저 / 7일 평균 / BMI */}
      <section className="wt-stats-grid" aria-label="체중 통계">
        <div className="wt-stat-card">
          <span className="wt-stat-label">시작</span>
          <span className="wt-stat-value">
            {stats ? `${fmtWeight(toDisplayWeight(stats.start, unit))} ${u}` : '–'}
          </span>
        </div>
        <div className="wt-stat-card">
          <span className="wt-stat-label">현재</span>
          <span className="wt-stat-value">
            {stats ? `${fmtWeight(toDisplayWeight(stats.current, unit))} ${u}` : '–'}
          </span>
        </div>
        <div className="wt-stat-card">
          <span className="wt-stat-label">변화</span>
          <span
            className={`wt-stat-value ${
              stats ? (stats.delta > 0.05 ? 'up' : stats.delta < -0.05 ? 'down' : '') : ''
            }`}
          >
            {stats
              ? `${stats.delta > 0 ? '+' : ''}${fmtWeight(toDisplayWeight(stats.delta, unit))} ${u}`
              : '–'}
          </span>
        </div>
        <div className="wt-stat-card">
          <span className="wt-stat-label">최저</span>
          <span className="wt-stat-value">
            {stats ? `${fmtWeight(toDisplayWeight(stats.min, unit))} ${u}` : '–'}
          </span>
        </div>
        <div className="wt-stat-card">
          <span className="wt-stat-label">7일 평균</span>
          <span className="wt-stat-value">
            {stats ? `${fmtWeight(toDisplayWeight(stats.avg7, unit))} ${u}` : '–'}
          </span>
        </div>
        <div className="wt-stat-card">
          <span className="wt-stat-label">BMI</span>
          <span className={`wt-stat-value ${stats?.bmiClass || ''}`}>
            {stats?.bmi != null ? fmtWeight(stats.bmi, 1) : '–'}
          </span>
        </div>
      </section>

      {/* 추세 차트 + 7일 이동평균 + 목표 진행률 바 */}
      <section className="card">
        <div className="card-top-row mb-10">
          <h3 className="section-subtitle">추세</h3>
          <div className="wt-seg" role="tablist" aria-label="기간">
            {RANGES.map((r) => (
              <button
                key={String(r.value)}
                type="button"
                className={currentRange === r.value ? 'active' : ''}
                onClick={() => setCurrentRange(r.value)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <TrendLineChart filtered={filteredSeries} goalKg={goalKg} unit={unit} />

        {stats?.goalProgress && (
          <div className="wt-goal-progress">
            <div className="wt-goal-bar">
              <div style={{ width: `${stats.goalProgress.pct}%` }} />
            </div>
            <div className="wt-goal-text">{stats.goalProgress.text}</div>
          </div>
        )}
      </section>

      {/* 기록 목록 테이블 (날짜 / 체중 / 전일 대비 / 삭제) */}
      <section className="card">
        <div className="card-top-row mb-10">
          <h3 className="section-subtitle">기록 목록</h3>
          <span className="muted small">{logRows.length}건</span>
        </div>

        {logRows.length === 0 ? (
          <p className="empty-text">아직 기록이 없습니다. 위에서 첫 체중을 입력해 보세요.</p>
        ) : (
          <div className="wt-table-wrap">
            <table className="wt-log-table">
              <thead>
                <tr>
                  <th>날짜</th>
                  <th>체중 ({u})</th>
                  <th>전일 대비</th>
                  <th aria-label="삭제" />
                </tr>
              </thead>
              <tbody>
                {logRows.map((p, idx) => {
                  const prev = logRows[idx + 1];
                  const diff = prev ? p.kg - prev.kg : null;
                  const diffClass =
                    diff == null
                      ? 'muted'
                      : diff > 0.05
                      ? 'delta-up'
                      : diff < -0.05
                      ? 'delta-down'
                      : 'muted';
                  return (
                    <tr
                      key={p.date}
                      onClick={() => {
                        setEntryDate(p.date);
                        setEntryWeight(fmtWeight(toDisplayWeight(p.kg, unit)));
                      }}
                      title="클릭하여 날짜/체중 수정"
                    >
                      <td>
                        {p.date}
                        {p.source && p.source !== 'user' && <span className="ai-tag ml-6">🤖</span>}
                      </td>
                      <td className="num">
                        {fmtWeight(toDisplayWeight(p.kg, unit))} {u}
                      </td>
                      <td className={`num ${diffClass}`}>
                        {diff == null
                          ? '–'
                          : `${diff > 0 ? '+' : ''}${fmtWeight(toDisplayWeight(diff, unit))} ${u}`}
                      </td>
                      <td className="del-col">
                        <button
                          type="button"
                          className="icon-btn danger"
                          aria-label={`${p.date} 기록 삭제`}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            handleDeleteRow(p.date);
                          }}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 체중 감량 팁 8종 (line_chart 동일 구성) */}
      <section className="card">
        <h3 className="section-subtitle mb-10">💡 체중 감량에 도움되는 것들</h3>
        <div className="wt-tips-grid">
          {WEIGHT_LOSS_TIPS.map((tip) => (
            <div key={tip.title} className="wt-tip-item">
              <h4>{tip.title}</h4>
              <p>{tip.body}</p>
            </div>
          ))}
        </div>
        <p className="hint-text left mt-10">
          ※ 일반적인 가이드이며 의학적 조언이 아닙니다. 기저질환이 있다면 전문가와 상의하세요.
        </p>
      </section>

      {/* 설정 모달 (목표 체중 / 키 / 단위 / 체중 데이터 초기화) */}
      {settingsOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" onClick={() => setSettingsOpen(false)}>
          <div className="wt-settings-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="wt-modal-title">체중 기록 설정</h3>
            <form onSubmit={handleSaveSettings} className="form-stack">
              <div>
                <label className="small-label" htmlFor="wt-set-goal">
                  목표 체중 ({unitLabel(setUnitInput)})
                </label>
                <input
                  id="wt-set-goal"
                  type="number"
                  step="0.1"
                  min={setUnitInput === 'lb' ? 44 : 20}
                  max={setUnitInput === 'lb' ? 662 : 300}
                  className="input"
                  placeholder={setUnitInput === 'lb' ? '예: 143' : '예: 65'}
                  value={setGoalInput}
                  onChange={(e) => setSetGoalInput(e.target.value)}
                />
              </div>

              <div>
                <label className="small-label" htmlFor="wt-set-height">
                  키 (cm) <span className="muted">— BMI 계산용</span>
                </label>
                <input
                  id="wt-set-height"
                  type="number"
                  step="0.1"
                  min="100"
                  max="230"
                  className="input"
                  placeholder="예: 175"
                  value={setHeightInput}
                  onChange={(e) => setSetHeightInput(e.target.value)}
                />
              </div>

              <div>
                <label className="small-label" htmlFor="wt-set-unit">단위</label>
                <select
                  id="wt-set-unit"
                  className="select"
                  value={setUnitInput}
                  onChange={(e) => setSetUnitInput(e.target.value)}
                >
                  <option value="kg">kg</option>
                  <option value="lb">lb (파운드)</option>
                </select>
              </div>

              <div className="divider" />

              <div className="wt-danger-zone">
                <button type="button" className="btn btn-outline-danger btn-sm" onClick={handleResetAllWeights}>
                  모든 체중 데이터 삭제
                </button>
              </div>

              <div className="btn-group mt-6" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setSettingsOpen(false)}>
                  취소
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  저장
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
