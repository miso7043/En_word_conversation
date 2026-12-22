#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"

if [ -f compose.deploy.json ]; then
  echo '운영 배포가 관리하는 설치입니다. 새 배포는 scripts/deploy.py를 사용하세요.' >&2
  exit 1
fi

if [ ! -e .env ]; then
  password=$(openssl rand -hex 24)
  (umask 077; set -C; printf 'WORDSTUDY_DB_PASSWORD=%s\nWORDSTUDY_PORT=43871\n' "$password" > .env)
fi

# 세션 비밀값을 출력하지 않는다.
if ! grep -q '^SESSION_SECRET=' .env; then
  (umask 077; printf '\nSESSION_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env)
fi
# .env를 셸 코드로 실행하지 않고 설정 유무만 확인한다.
ENABLE_IMPORT=0
if grep -Eq '^GOOGLE_CLIENT_ID=.+$' .env && grep -Eq '^GOOGLE_CLIENT_SECRET=.+$' .env && [ -f config/access.json ]; then
  ENABLE_IMPORT=1
fi
export ENABLE_IMPORT
sh ./compose.sh up -d --build --force-recreate
podman port wordStudy_ 43871/tcp
