import React from 'react';
import dayjs from 'dayjs';
import { useApp } from '../context/AppContext';
import { buildDailySeries, toDisplayWeight, unitLabel, fmtWeight } from '../utils/weightUtils';

export default function HomeScreen({ onSelectModule }) {
  const { schedules, anniversaries, memos, weights, weightGoal, today } = useApp();

  const todaySchedules = schedules.filter((s) => s.date === today);
  const undoneToday = todaySchedules.filter((s) => !s.completed).length;

  const unit = weightGoal?.unit === 'lb' ? 'lb' : 'kg';
  const u = unitLabel(unit);
  const dailySeries = buildDailySeries(weights);
  const latestWeight = dailySeries[dailySeries.length - 1] || null;

  const menuCards = [
    {
      id: 'schedule',
      icon: '📅',
      title: '일정관리',
      desc: '달력 · 음력/공휴일 · 알람 · 기념일 · JSON 가져오기',
      badge:
        todaySchedules.length > 0
          ? `오늘 ${todaySchedules.length}건 (미완료 ${undoneToday})`
          : `전체 ${schedules.length}건 · 기념일 ${anniversaries.length}건`,
      accent: 'blue',
    },
    {
      id: 'memo',
      icon: '🗒️',
      title: '메모관리',
      desc: '말로 등록 · 말로 조회 · 메모 및 체크리스트 관리',
      badge: `등록된 메모 ${memos.length}건`,
      accent: 'amber',
    },
    {
      id: 'weight',
      icon: '⚖️',
      title: '체중관리',
      desc: '일자별 기록 · 7일 이동평균 추세 · BMI · CSV 연동',
      badge: latestWeight
        ? `최근 ${fmtWeight(toDisplayWeight(latestWeight.kg, unit))}${u} (${latestWeight.date})`
        : '체중 기록 시작하기',
      accent: 'green',
    },
  ];

  return (
    <div className="home-container">
      <section className="home-hero card">
        <div className="home-hero-date">{dayjs(today).format('YYYY년 MM월 DD일')}</div>
        <h1 className="home-hero-title">무엇을 관리할까요?</h1>
        <p className="home-hero-sub">원하는 기능을 선택해 시작하세요.</p>
      </section>

      <section className="home-menu-grid" aria-label="주요 기능 선택">
        {menuCards.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`home-menu-card accent-${item.accent}`}
            onClick={() => onSelectModule(item.id)}
          >
            <div className="home-menu-icon">{item.icon}</div>
            <div className="home-menu-body">
              <div className="home-menu-title-row">
                <span className="home-menu-title">{item.title}</span>
                <span className="home-menu-arrow">›</span>
              </div>
              <p className="home-menu-desc">{item.desc}</p>
              <span className="home-menu-badge">{item.badge}</span>
            </div>
          </button>
        ))}
      </section>

      <section className="home-sub-actions" aria-label="보조 도구">
        <button
          type="button"
          className="home-sub-btn"
          onClick={() => onSelectModule('ai')}
        >
          <span>🤖</span>
          <span>AI 비서</span>
        </button>
        <button
          type="button"
          className="home-sub-btn"
          onClick={() => onSelectModule('settings')}
        >
          <span>⚙️</span>
          <span>AI 연동 · 동기화</span>
        </button>
      </section>
    </div>
  );
}
