"""기존 학습 경로만 410으로 변경. 기본은 미리 보기, --apply는 root 실행."""
import argparse
import datetime
import difflib
import os
from pathlib import Path
import re
import shutil
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument('--apply', action='store_true')
args = parser.parse_args()
paths = [Path('/etc/nginx/sites-available') / name for name in ('rp-yoon-duckdns.conf', 'thyoon7043.conf')]
pattern = re.compile(r'^    location (?:= |\^~ )?/(?:enWordStudy|study_enNews|study_wallstreet)(?:/[^\s{]*)?\s*\{', re.M)
blocks = '\n'.join(f'    location = /{name} {{ return 410; }}\n    location ^~ /{name}/ {{ return 410; }}' for name in ('enWordStudy', 'study_enNews', 'study_wallstreet')) + '\n'
changes = []
for path in paths:
    before = path.read_text()
    after = before
    matches = list(pattern.finditer(after))
    for match in reversed(matches):
        depth, end = 1, match.end()
        while depth and end < len(after):
            depth += (after[end] == '{') - (after[end] == '}')
            end += 1
        if depth:
            raise RuntimeError('닫히지 않은 Nginx 블록')
        if after[end:end+1] == '\n':
            end += 1
        after = after[:match.start()] + after[end:]
    # HTTPS server마다 삽입. 다른 도메인과 기존 location은 그대로 보존한다.
    marker = '    listen 443 ssl;'
    if marker not in after:
        raise RuntimeError(f'HTTPS 블록 없음: {path}')
    after = after.replace(marker, marker + '\n' + blocks)
    if before != after:
        changes.append((path, before, after))
        print(''.join(difflib.unified_diff(before.splitlines(True), after.splitlines(True), str(path), str(path))))
if args.apply:
    if os.geteuid() != 0:
        parser.error('--apply는 sudo로 실행하세요.')
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    backups = []
    try:
        for path, before, after in changes:
            backup = path.with_name(path.name + '.before-english-study-' + stamp)
            shutil.copy2(path, backup)
            backups.append((path, backup))
            path.write_text(after)
        subprocess.run(['nginx', '-t'], check=True)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
    except BaseException:
        for path, backup in backups:
            shutil.copy2(backup, path)
        subprocess.run(['nginx', '-t'], check=True)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
        raise
