#!/usr/bin/env sh
# 최초 설치와 배포 이후 모두 같은 Compose 파일 집합을 사용한다.
set -eu
cd "$(dirname "$0")"
if [ -f compose.deploy.json ]; then
  exec podman compose -p wordstudy -f compose.yaml -f compose.deploy.json "$@"
fi
exec podman compose -p wordstudy -f compose.yaml "$@"
