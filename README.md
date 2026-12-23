# 마이 라이프 (일정관리 · 메모관리 · 체중관리 + AI 에이전트 연동 PWA)

> 🌐 **웹앱 바로 실행 (GitHub Pages HTTPS PWA)**: https://kiuza1004.github.io/my_life/
>
> ⚠️ **PWA 설치 필수 안내**
> **캐시가 꼬일 수 있으니 꼭 기존 앱을 완전히 삭제하고 설치하셔야 합니다.**

## 개요

기존 `scheduleapp`의 일정관리 기능과 **동일한 JSON/CSV 형식**을 그대로 호환하면서, **메모관리**, **체중관리**, **AI 에이전트 실시간 연동(로컬 JSON + REST API + MCP 서버 + 선택적 GitHub Gist 클라우드 동기화)**을 하나로 통합한 웹앱/PWA입니다.

- `scheduleapp/` — 원본 `D:\AI CLAUDE\claude_projece_schedule2_SCHEDULE\scheduleapp` 백업 사본 (수정 없이 그대로 보존)
- `data/my_life_data.json` — 앱과 AI 에이전트가 함께 사용하는 공용 JSON 데이터 파일 (기존 `scheduleapp` JSON v1 형식 100% 호환)
- `server/` — Express 로컬 동기화 서버 + SSE 실시간 반영 + 무료 GitHub Gist 동기화
- `mcp-server/` — Antigravity, Claude Desktop/Code 등 AI 에이전트용 MCP(Model Context Protocol) 서버
- `scripts/ai-cli.js` — 터미널/에이전트용 CLI 제어 도구
- `src/` — React 18 + Vite 5 기반 모바일/PC 반응형 PWA

## 비용 안내
- **기본 구성 전체 무료(0원)**: 로컬 서버, 공용 JSON, MCP 서버, 로컬 AI 명령 모드, GitHub Gist 동기화 모두 무료입니다.
- **선택 사항(Gemini API 키)**: 앱 내 `AI비서` 탭에 본인의 Google AI Studio 무료 Gemini API 키를 넣으면 LLM 대화+도구 실행이 활성화됩니다. (Google AI Studio 무료 티어 한도 내 무료, 유료 결제 수단 등록 후 전환 시에만 비용 발생)

## 실행 방법

```bash
# 1. 프로덕션 PWA 빌드
npm run build

# 2. 통합 서버 실행 (PC: http://localhost:3001 / 같은 Wi-Fi 폰: 콘솔에 표시되는 LAN IP)
npm start
```
또는 Windows에서 `start-my-life.bat`를 더블클릭하면 서버와 브라우저가 한 번에 열립니다.

개발 모드(HMR) 실행 시 터미널 2개:
```bash
npm run server   # 백엔드 API + SSE (포트 3001)
npm run dev      # Vite 개발 서버 (포트 5173, /api 자동 프록시)
```

## 기존 일정 JSON 가져오기
1. 앱 하단 **📅 일정** 탭 → **📤 내보내기 / 가져오기** 열기
2. **📂 파일 선택하여 가져오기** 클릭 후 기존 `scheduleapp`에서 내보낸 `.json` 또는 `.csv` 선택
3. **병합(기존 유지)** 또는 **덮어쓰기** 선택

## AI 에이전트 연동 방법 (Antigravity / Claude 등)

`mcp-config.example.json` 내용을 사용 중인 AI 에이전트의 MCP 설정에 추가하세요:
```json
{
  "mcpServers": {
    "my-life": {
      "command": "node",
      "args": ["D:/AI_Antigravity/my_life/mcp-server/index.js"],
      "env": {
        "MY_LIFE_DATA_PATH": "D:/AI_Antigravity/my_life/data/my_life_data.json"
      }
    }
  }
}
```
AI 에이전트가 일정을 추가·수정·완료 체크하면 로컬 서버의 파일 감시 + SSE를 통해 열려 있는 PWA 화면이 즉시 새로고침됩니다.

### CLI 명령 예시
```bash
node scripts/ai-cli.js briefing
node scripts/ai-cli.js schedule add --date 2026-12-24 --memo "치과 예약" --time 15:00
node scripts/ai-cli.js schedule list
node scripts/ai-cli.js memo add --title "장보기" --content "우유, 계란"
node scripts/ai-cli.js weight add --weight 72.5 --memo "아침 공복"
```
