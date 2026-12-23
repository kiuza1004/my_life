// 앱 버전 및 변경 이력 단일 관리 파일
// 새 버전 배포 시 package.json version, public/sw.js CACHE_NAME과 함께 갱신합니다.

export const APP_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.4.0';

export const BUILD_TIME =
  typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : '';

export const VERSION_HISTORY = [
  {
    version: '1.4.0',
    date: '2026-12-24',
    summary: '음성 메모 연속 듣기·이어 말하기 개선 및 전반적 버그·동기화 안정화',
    changes: [
      '메모관리 [말로 등록] 연속 듣기(중간 멈춤 끊김 방지) + 초안 확인 + [이어 말하기] 지원',
      '음성 조회 한국어 명사 매칭(치과·포도 등 2음절 보존) 및 카테고리 키워드 검색 정확도 개선',
      '자정 날짜 자동 갱신, Gist 덮어쓰기 tombstone 동기화, 동시 알람 큐, 2026 토요일 대체공휴일(광복절·개천절) 보완',
      '체중관리 증량 목표 진행률·단위 연동 통일, AI 비서 대화 유지·음성 입력, PWA 앱 바로가기(shortcuts) 추가',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-23',
    summary: '체중관리 화면을 기존 체중기록 앱(line_chart) 기준으로 개편',
    changes: [
      '일자별 체중 입력(같은 날짜 덮어쓰기) 및 6종 통계(시작·현재·변화·최저·7일 평균·BMI) 적용',
      '30일/90일/1년/전체 추세 차트에 7일 이동평균선·목표선·목표 진행률 바 추가',
      '기존 체중기록 앱 CSV(date,weight_kg) 내보내기/가져오기, kg/lb 단위 전환, 감량 팁 8종 반영',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-23',
    summary: '메모관리 말로 등록 및 말로 조회(음성 인식·음성 안내) 기능 추가',
    changes: [
      '메모관리 상단에 [말로 등록] / [말로 조회] 음성 버튼 추가 (무료 브라우저 Web Speech API)',
      '카테고리·고정·제목/내용·태그 한국어 음성 자동 파싱 및 즉시 저장/수정 취소 지원',
      '자연어 키워드·카테고리·고정 메모 음성 검색 및 결과 TTS 음성 읽어주기(카드별 듣기 포함)',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-23',
    summary: '메인 선택 화면(일정관리 / 메모관리 / 체중관리) 구성 및 하단 버전관리 추가',
    changes: [
      '메인 화면에서 일정관리 · 메모관리 · 체중관리를 선택해 진입하는 런처 구조로 개편',
      '화면 최하단에 현재 버전, 빌드 시각, 버전 변경 이력 및 PWA 캐시 초기화 기능 추가',
      '헤더에 메인 복귀 버튼 및 AI 비서·연동 설정 바로가기 배치',
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-23',
    summary: 'GitHub Pages HTTPS PWA 자동 배포 및 정적 호스팅 호환 적용',
    changes: [
      'GitHub Actions 기반 자동 빌드/배포 워크플로 구성',
      '서브경로(/my_life/) PWA 매니페스트·서비스워커·알람음 경로 대응',
      '정적 호스팅 환경에서 GitHub Gist 클라우드 동기화 자동 분기 지원',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-23',
    summary: '마이 라이프 초기 버전 구축',
    changes: [
      '기존 scheduleapp JSON/CSV 100% 호환 일정관리(음력·공휴일·알람·기념일·검색)',
      '메모관리 및 체중관리 기본 모듈 구성',
      'AI 에이전트 연동(MCP 서버 18개 도구 · 로컬 REST/SSE 서버 · CLI · 앱 내 AI 비서)',
    ],
  },
];
