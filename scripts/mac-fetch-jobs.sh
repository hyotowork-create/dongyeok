#!/bin/zsh
# 맥에서 청빙 공고를 수집해 GitHub에 올리는 예비 수단
# (GitHub Actions가 해외 접속 차단으로 실패할 때. 한국 인터넷에서 돌므로 차단 위험이 가장 낮음)
# 2026-10-12부터 대신대·기독정보넷·총신대·목원대는 GitHub가 서울 중계 함수로 직접 모은다.
# 그래서 평소에는 광신대만 맥이 맡고, 중계가 실패한 출처가 생기면 auto가 자동으로 다시 맡는다.
#
#   수동 실행:  zsh scripts/mac-fetch-jobs.sh
#   자동 실행:  docs/운영가이드.md 6-3의 launchd 설정 참고(하루 3번 kr.dongyeok.fetch + 맥이 켜질 때 kr.dongyeok.fetch-boot가 --if-stale로)
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
LOG="scripts/mac-fetch-jobs.log"
# 깨어난 직후 다른 프로그램의 git fetch와 겹치면 "cannot lock ref"로 실패함(10/18 17:56, 10/19 05:52) → 3번까지 다시 시도
pull() { for n in 1 2 3; do git pull --rebase --autostash --quiet origin main && return 0; echo "pull 실패($n) — 20초 뒤 다시"; sleep 20; done; return 1; }
{
  echo "── $(date '+%Y-%m-%d %H:%M:%S') 시작"
  # 잠자기에서 깨어나자마자 launchd가 부르면 네트워크가 아직 없음(10/14 두 번 github.com 주소 못 찾음) → 최대 3분 기다림
  for i in {1..18}; do /usr/bin/nc -z -G 3 github.com 443 >/dev/null 2>&1 && break; [ "$i" = 18 ] && { echo "네트워크 없음 — 이번 회차 건너뜀"; exit 0; }; sleep 10; done   # 10/23: 건너뜀만 적고 계속 진행하던 것 수정
  # 지난 회차가 커밋만 하고 올리지 못했을 수 있음(10/15 올리는 중 잠들어 끊김 → 그 뒤 --ff-only가 계속 멈춤) → 최신 위에 다시 얹고 남은 것 올림
  pull
  [ "$(git rev-list --count origin/main..HEAD)" = 0 ] || { git push -q origin main && echo "지난 회차 커밋 올림"; }
  # 맥이 켜질 때(launchd kr.dongyeok.fetch-boot) 부르면 직전 보충이 6시간 안이면 건너뜀 — 꺼져 있던 동안 빠진 회차만 메움(12/1)
  if [ "${1:-}" = "--if-stale" ]; then
    age=$(node -e 'try{console.log(Math.floor((Date.now()-new Date(require("./data/jobs-local.json").updatedAt))/3600e3))}catch{console.log(999)}')
    if [ "$age" -lt 6 ]; then echo "켜질 때 확인: 직전 보충이 ${age}시간 전 — 건너뜀"; exit 0; fi
    echo "켜질 때 확인: 직전 보충이 ${age}시간 전 — 보충함"
  fi
  [ -d scraper/node_modules ] || (cd scraper && npm ci --no-audit --no-fund)
  node scraper/test-parsers.mjs > /dev/null
  # GitHub(해외)에서 막히는 출처만 맥(한국 회선)에서 보충 수집 → data/jobs-local.json
  # GitHub 수집이 이 파일을 합쳐 사이트에 반영함(최대 6시간 뒤).
  # auto = 직전 GitHub 수집에서 실패했거나 맥으로 채운 출처 + 서울 중계로도 안 되는 광신대
  node scraper/fetch-jobs.mjs --only=auto --out=local
  git add data/jobs-local.json
  if git diff --cached --quiet; then echo "변경 없음"; else
    git commit -q -m "청빙 공고 보충 수집(맥) $(date '+%Y-%m-%d %H:%M')"
    pull   # 그사이 GitHub이 공고를 커밋했을 수 있음(파일이 달라 충돌 없음)
    git push -q
    echo "올림 완료"
  fi
} >> "$LOG" 2>&1
