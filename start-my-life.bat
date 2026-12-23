@echo off
chcp 65001 >nul
cd /d D:\AI_Antigravity\my_life

if not exist dist\index.html (
  echo [마이 라이프] PWA 빌드를 먼저 실행합니다...
  call npm run build
)

echo [마이 라이프] 로컬 동기화 서버 + PWA를 시작합니다...
start "" http://localhost:3001
node server/index.js
pause
