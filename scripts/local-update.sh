#!/bin/bash
# 국내 컴퓨터에서 하루 한 번 일정을 수집해 올린다. 전용 복사본에서만 실행한다(작업 폴더에서 돌리면 변경이 지워진다).
# 바꾸는 파일은 data/collected.json 하나이고, 테스트를 통과해야 올린다.
set -euo pipefail
main() {
  export PATH=/opt/homebrew/bin:/usr/bin:/bin GIT_TERMINAL_PROMPT=0
  cd "$(dirname "$0")/.."
  [ -f .git/chaek-film-auto ] || { echo '전용 복사본이 아니라 멈춰요.'; exit 1; }
  echo "== $(date '+%F %T') 시작"
  git fetch -q origin main && git reset -q --hard origin/main
  node scripts/collect.mjs || echo '일부 출처 실패. 지난 결과를 유지하고 계속해요.'
  node --test >/dev/null || { echo '테스트 실패. 올리지 않아요.'; exit 1; }
  if git diff --quiet -- data/collected.json; then echo '바뀐 일정 없음'; return; fi
  local new; new=$(mktemp); cp data/collected.json "$new"
  for _ in 1 2 3; do
    git commit -qm '일정 자동 갱신 (국내 수집)' -- data/collected.json
    if git push -q origin HEAD:main; then echo '올렸어요.'; rm -f "$new"; return; fi
    # 그사이 GitHub 쪽 갱신이 먼저 올라갔으면 그 위에 이번 결과를 다시 얹는다.
    sleep 5; git fetch -q origin main; git reset -q --hard origin/main; cp "$new" data/collected.json
    git diff --quiet -- data/collected.json && { rm -f "$new"; return; }
  done
  rm -f "$new"; echo '올리지 못했어요.'; exit 1
}
main; exit
