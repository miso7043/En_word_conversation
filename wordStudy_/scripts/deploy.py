#!/usr/bin/env python3
"""기존 Compose 설치의 앱만 갱신한다. 커밋에서 추출한 소스에서 실행한다."""
import argparse
import hashlib
import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import time
import tempfile
import urllib.request
from datetime import datetime, timezone


def run(*args, cwd=None, capture=False):
    return subprocess.run(args, cwd=cwd, check=True, text=True,
                          stdout=subprocess.PIPE if capture else None).stdout


def inspect(name):
    return json.loads(run('podman', 'inspect', name, capture=True))[0]


def healthy(url):
    try:
        with urllib.request.urlopen(url, timeout=5) as response:
            return response.status == 200 and json.load(response).get('ok') is True
    except Exception:
        return False


def wait_health(urls, attempts=30):
    for _ in range(attempts):
        if all(healthy(url) for url in urls):
            return
        time.sleep(2)
    raise RuntimeError('상태 API 확인 실패')


def atomic_json(path, value):
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    temporary.chmod(0o600)
    temporary.replace(path)


def validate_dependencies(source):
    package = json.loads((source / 'package.json').read_text())
    scripts = package.pop('scripts', {})
    lifecycle = ('preinstall', 'install', 'postinstall', 'prepublish', 'preprepare', 'prepare', 'postprepare')
    if any(scripts.get(name) for name in lifecycle) or package.get('workspaces'):
        raise RuntimeError('루트 설치 lifecycle/workspaces의 캐시 범위를 먼저 검토하세요.')
    if any((source / name).exists() for name in ('.npmrc', 'npm-shrinkwrap.json')):
        raise RuntimeError('추가 npm 설치 설정의 캐시 범위를 먼저 검토하세요.')
    if json.loads((source / 'dependency-package.json').read_text()) != package:
        raise RuntimeError('dependency-package.json 불일치: 의존성 매니페스트를 갱신하세요.')


def prepare_context(source, app, context):
    shutil.copytree(source, context, ignore=shutil.ignore_patterns(
        '.git', '.env', '.env.*', 'node_modules', '.next', '__pycache__',
        'deploy-backups', 'compose.deploy.json', '.deploy.lock'))
    shutil.rmtree(context / 'seed', ignore_errors=True)
    shutil.copytree(app / 'seed', context / 'seed')
    return context


def build_command(source, context, image, revision, base):
    cache_key = hashlib.sha256((source / 'dependency-package.json').read_bytes() + (source / 'package-lock.json').read_bytes() + base.encode()).hexdigest()[:20]
    return ['podman', 'build', '--layers', '--build-arg', 'BUILD_CACHE_KEY=' + cache_key,
            '--build-arg', 'APP_BASE_PATH=' + base,
            '--label', 'org.opencontainers.image.revision=' + revision, '-t', image, str(context)]


def deploy(args):
    os.umask(0o077)
    app = Path(args.app_dir).resolve()
    source = Path(__file__).resolve().parents[1]
    if app == source or app in source.parents:
        raise RuntimeError('배포 소스는 기존 앱 디렉터리 밖의 별도 릴리스에 두세요.')
    for name in ('.env', 'compose.yaml', 'config', 'seed'):
        if not (app / name).exists():
            raise RuntimeError(f'기존 운영 파일/디렉터리 누락: {name}')
    if not args.db_compatible:
        raise RuntimeError('--db-compatible: 이전 앱과 새 DB 초기화/마이그레이션의 호환성 확인이 필요합니다.')
    with (app / '.deploy.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        deploy_locked(args, app, source)


def deploy_locked(args, app, source):
    validate_dependencies(source)
    previous = inspect('wordStudy_')
    db_before = inspect('wordstudy-db')['Id']
    if not previous['State']['Running']:
        raise RuntimeError('기존 앱이 실행 중이어야 합니다.')
    environment = dict(item.split('=', 1) for item in previous['Config']['Env'] if '=' in item)
    origin = environment.get('PUBLIC_ORIGIN', '').rstrip('/')
    base = environment.get('APP_BASE_PATH', '').rstrip('/')
    urls = [args.internal_health, args.public_health or origin + base + '/api/health']
    if not urls[1].startswith('https://'):
        raise RuntimeError('공개 HTTPS 상태 API를 --public-health로 지정하세요.')
    wait_health(urls, 1)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    image = f'localhost/wordstudy-release:{args.revision}-{stamp}'
    backup = app / 'deploy-backups' / f'{args.revision}-{stamp}'
    backup.mkdir(parents=True)
    active = app / 'compose.deploy.json'
    old_override = active.read_bytes() if active.exists() else None
    if old_override is not None:
        (backup / active.name).write_bytes(old_override)
    (backup / 'previous-image.txt').write_text(previous['Image'] + '\n')
    run('podman', 'tag', previous['Image'], f'localhost/wordstudy-rollback:{stamp}')
    backup_start = time.monotonic()
    with (backup / 'database.dump').open('wb') as output:
        subprocess.run(['podman', 'exec', 'wordstudy-db', 'pg_dump', '-U', 'wordstudy', '-d', 'wordstudy', '-Fc'], stdout=output, check=True)
    with (backup / 'database.dump').open('rb') as data:
        subprocess.run(['podman', 'exec', '-i', 'wordstudy-db', 'pg_restore', '--list'], stdin=data, stdout=subprocess.DEVNULL, check=True)
    with tarfile.open(backup / 'settings.tar.gz', 'w:gz') as archive:
        for name in ('.env', 'compose.yaml', 'config', 'seed'):
            archive.add(app / name, arcname=name)
    # 시작 시 마이그레이션을 누락시키지 않도록 기존 SQL의 보존을 검사한다.
    for old in (app / 'drizzle').rglob('*.sql'):
        candidate = source / 'drizzle' / old.relative_to(app / 'drizzle')
        if not candidate.is_file() or old.read_bytes() != candidate.read_bytes():
            raise RuntimeError('기존 마이그레이션 파일 변경/누락: 배포 중단')
    backup_seconds = round(time.monotonic() - backup_start, 2)
    build_start = time.monotonic()
    # 입력 소스를 수정하지 않고 운영 seed를 임시 빌드 컨텍스트에 복사한다.
    with tempfile.TemporaryDirectory(prefix='wordstudy-build-') as temporary:
        context = prepare_context(source, app, Path(temporary) / 'source')
        run(*build_command(source, context, image, args.revision, base))
    build_seconds = round(time.monotonic() - build_start, 2)
    print(f'백업 {backup_seconds}초 · 이미지 빌드 {build_seconds}초', flush=True)
    compose = ['podman', 'compose', '-p', 'wordstudy', '-f', str(app / 'compose.yaml'), '-f', str(active)]
    def replace_app(override):
        atomic_json(active, override)
        run(*compose, 'up', '-d', '--no-deps', '--no-build', '--force-recreate', 'app', cwd=app)
    override = {'services': {'app': {'image': image, 'environment': environment}}}
    switch_start = time.monotonic()
    try:
        replace_app(override)
        wait_health(urls)
        if inspect('wordstudy-db')['Id'] != db_before:
            raise RuntimeError('DB 컨테이너 식별자가 변경되었습니다.')
        if inspect('wordStudy_')['Image'] != inspect_image(image):
            raise RuntimeError('실행 이미지가 배포 이미지와 다릅니다.')
    except BaseException:
        # DB는 복구하지 않는다. 새 스키마와 이전 앱의 호환성이 전제다.
        try:
            rollback = {'services': {'app': {'image': previous['Image'], 'environment': environment}}}
            replace_app(rollback)
            wait_health(urls)
            if old_override is not None:
                active.write_bytes(old_override)
            else:
                # 최초 도입 실패 시에도 다음 부팅이 이전 이미지를 사용하도록 유지한다.
                atomic_json(active, rollback)
            print('배포 실패: 이전 이미지 복구와 상태 확인 완료', file=sys.stderr)
        except BaseException:
            print('이전 앱 복구 실패: 백업과 컨테이너 로그를 확인하세요. DB 자동 복원은 하지 않았습니다.', file=sys.stderr)
            raise
        raise
    atomic_json(backup / 'result.json', {'revision': args.revision, 'image': image, 'previous_image': previous['Image'], 'status': 'healthy', 'backup_seconds': backup_seconds, 'build_seconds': build_seconds, 'switch_seconds': round(time.monotonic() - switch_start, 2)})
    print(f'배포 완료: {image}\n백업: {backup}')


def inspect_image(image):
    return json.loads(run('podman', 'image', 'inspect', image, capture=True))[0]['Id']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app-dir', required=True, help='기존 운영 compose.yaml 디렉터리')
    parser.add_argument('--revision', required=True, help='배포 소스를 추출한 Git 커밋 SHA')
    parser.add_argument('--internal-health', required=True, help='예: http://127.0.0.1:43871/api/health')
    parser.add_argument('--public-health', help='생략하면 실행 중인 앱의 PUBLIC_ORIGIN/APP_BASE_PATH 사용')
    parser.add_argument('--db-compatible', action='store_true', help='새 DB 초기화와 이전 앱의 호환성을 검토했음을 확인')
    args = parser.parse_args()
    if not args.revision.isalnum():
        parser.error('revision은 영문/숫자만 사용할 수 있습니다.')
    deploy(args)


if __name__ == '__main__':
    main()
