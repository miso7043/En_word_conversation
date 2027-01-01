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


ENVIRONMENT_FILES = ('Containerfile.environment', 'dependency-package.json', 'package-lock.json')
RUNTIME_FILES = ('.next', 'package.json', 'next.config.mjs', 'server', 'shared', 'drizzle',
                 'data', 'default-lessons', 'app', 'src', 'public')
ADMIN_SCRIPTS = ('migrate-personal-lessons.mjs', 'import-news.mjs', 'replace-lessons.mjs')


def environment_key(source):
    digest = hashlib.sha256(os.uname().machine.encode())
    for name in ENVIRONMENT_FILES:
        digest.update(name.encode() + b'\0' + (source / name).read_bytes())
    return digest.hexdigest()[:24]


def image_exists(image):
    return subprocess.run(['podman', 'image', 'exists', image], check=False).returncode == 0


def ensure_environments(source):
    key = environment_key(source)
    images, created = {}, []
    # 소스가 없는 작은 컨텍스트만 사용한다. 일반 코드 배포에서는 build 호출이 없다.
    with tempfile.TemporaryDirectory(prefix='wordstudy-environment-') as temporary:
        context = Path(temporary)
        for name in ENVIRONMENT_FILES:
            shutil.copy2(source / name, context / name)
        for target, kind in [('build-environment', 'builder'), ('runtime-environment', 'runtime')]:
            tag = f'localhost/wordstudy-{kind}:{key}'
            if not image_exists(tag):
                run('podman', 'build', '--layers', '-f', str(context / 'Containerfile.environment'),
                    '--target', target, '--label', 'io.wordstudy.environment=' + key,
                    '-t', tag, str(context))
                created.append(kind)
            metadata = json.loads(run('podman', 'image', 'inspect', tag, capture=True))[0]
            if metadata.get('Config', {}).get('Labels', {}).get('io.wordstudy.environment') != key:
                raise RuntimeError('고정 실행 환경 이미지의 식별자가 다릅니다.')
            images[kind] = metadata['Id']
    return key, images, created


def build_command(full_verify):
    checks = 'npm run verify && npm run verify:highlight && npm run verify:dashboard && ' if full_verify else ''
    return 'node scripts/dependency-manifest.mjs --check && ' + checks + 'npm run build'


def next_deployment_number(app):
    # 새 정책 도입 이후 성공한 배포만 센다. 실패·재시도는 주기를 소비하지 않는다.
    numbers = [0]
    for path in (app / 'deploy-records').glob('*/result.json'):
        number = json.loads(path.read_text())['deployment_number']
        if type(number) is not int or number < 1:
            raise RuntimeError('배포 순번 기록이 올바르지 않습니다.')
        numbers.append(number)
    return max(numbers) + 1


def preservation_snapshot(app):
    files = {}
    for name in ('.env', 'compose.yaml', 'config', 'seed'):
        path = app / name
        for entry in ([path] if path.is_file() else sorted(path.rglob('*'))):
            if entry.is_file():
                files[str(entry.relative_to(app))] = hashlib.sha256(entry.read_bytes()).hexdigest()
    database = inspect('wordstudy-db')
    command = ['podman', 'exec', 'wordstudy-db', 'psql', '-U', 'wordstudy', '-d', 'wordstudy', '-At', '-c']
    queries = run(*command, "SELECT format('SELECT %L, count(*) FROM %I.%I;', "
                  "schemaname||'.'||tablename, schemaname, tablename) FROM pg_tables "
                  "WHERE schemaname='public' AND tablename NOT IN ('words','collocation','idiom','proverb','lesson_ids','materials','lessons') ORDER BY tablename;", capture=True)
    # 분류 저장소의 물리 통합 전후 모두 같은 논리 자료/ID 수를 대조한다.
    queries += "\nSELECT 'public.lessons',count(*) FROM public.lessons;\nSELECT 'public.lesson_ids',count(*) FROM public.lesson_ids;"
    counts = run(*command, queries, capture=True)
    return {'files': files, 'database_id': database['Id'],
            'database_mounts': database.get('Mounts', []), 'table_counts': counts}



def preservation_matches(before, after):
    if before == after:
        return True
    if set(before) != set(after) or 'table_counts' not in before:
        return False
    if any(before[key] != after[key] for key in before if key != 'table_counts'):
        return False
    def parse_counts(value):
        result = {}
        for line in value.splitlines():
            if not line.strip():
                continue
            name, separator, count = line.partition('|')
            if not separator or not count.isdecimal() or name in result:
                raise ValueError('잘못된 테이블 행 수 기록')
            result[name] = int(count)
        return result
    try:
        old, new = parse_counts(before['table_counts']), parse_counts(after['table_counts'])
    except (ValueError, TypeError, AttributeError):
        return False
    # 자료 저장소는 snapshot에서 논리 이름으로 정규화한다. 그 외 추가/삭제/행 수 변경은 허용하지 않는다.
    return old == new


def copy_entry(source, destination):
    if source.is_dir():
        shutil.copytree(source, destination)
    else:
        shutil.copy2(source, destination)


def build_release(source, app, revision, stamp, base, key, builder, full_verify=True):
    releases = app / 'file-releases'
    releases.mkdir(exist_ok=True)
    release = releases / f'{revision}-{stamp}'
    if release.exists():
        raise RuntimeError('릴리스 경로가 이미 존재합니다.')
    cache = app / 'build-cache' / (key + '-' + hashlib.sha256(base.encode()).hexdigest()[:12])
    cache.mkdir(parents=True, exist_ok=True)
    # 운영 앱에는 영향을 주지 않는 독립된 작업 디렉터리에서 컴파일한다.
    with tempfile.TemporaryDirectory(prefix='wordstudy-files-') as temporary:
        workspace = Path(temporary)
        for name in ('app', 'src', 'server', 'shared', 'drizzle', 'data', 'default-lessons',
                     'scripts', 'tests', 'public', 'package.json', 'package-lock.json',
                     'dependency-package.json', 'next.config.mjs', 'postcss.config.mjs', 'tsconfig.json'):
            if (source / name).exists():
                copy_entry(source / name, workspace / name)
        (workspace / 'node_modules').symlink_to('/opt/wordstudy/node_modules')
        (workspace / '.next').mkdir()
        (workspace / '.next/cache').mkdir()
        run('podman', 'run', '--rm', '--user', '0', '--security-opt', 'label=disable',
            '--network', 'none', '-e', 'APP_BASE_PATH=' + base,
            '-v', f'{workspace}:/app:rw', '-v', f'{cache}:/app/.next/cache:rw',
            builder, 'sh', '-ec',
            build_command(full_verify))
        if not (workspace / '.next/BUILD_ID').is_file():
            raise RuntimeError('Next.js 빌드 산출물이 없습니다.')
        release.mkdir(mode=0o755)
        try:
            for name in RUNTIME_FILES:
                if (workspace / name).exists():
                    if name == '.next':
                        shutil.copytree(workspace / name, release / name,
                                        ignore=lambda directory, names: ['cache']
                                        if Path(directory) == workspace / '.next' else [])
                    else:
                        copy_entry(workspace / name, release / name)
            (release / 'scripts').mkdir()
            for name in ADMIN_SCRIPTS:
                shutil.copy2(source / 'scripts' / name, release / 'scripts' / name)
            for name in ('config', 'seed'):
                (release / name).mkdir()
            (release / '.next/cache').mkdir()
            (release / 'node_modules').symlink_to('/opt/wordstudy/node_modules')
            (release / 'release.json').write_text(json.dumps({'revision': revision, 'environment': key}) + '\n')
            # 컨테이너의 비특권 node 사용자가 읽을 수 있게 하고 호스트만 수정한다.
            for entry in [release, *release.rglob('*')]:
                if not entry.is_symlink():
                    entry.chmod(0o755 if entry.is_dir() else 0o644)
        except BaseException:
            shutil.rmtree(release)
            raise
    return release


def release_override(app, release, image, environment, revision):
    return {'services': {'app': {
        'image': image, 'environment': environment,
        'labels': {'org.opencontainers.image.revision': revision,
                   'io.wordstudy.deployment': 'files'},
        'volumes': [
            {'type': 'bind', 'source': str(release), 'target': '/app', 'read_only': True},
            {'type': 'bind', 'source': str(app / 'config'), 'target': '/app/config', 'read_only': True},
            {'type': 'bind', 'source': str(app / 'seed'), 'target': '/app/seed', 'read_only': True},
        ],
        'tmpfs': ['/app/.next/cache:rw,mode=1777'],
    }}}


def verify_release(app, release, image, base):
    # DB에 연결하거나 초기화하지 않고 비특권/읽기 전용 환경의 준비 상태를 검사한다.
    run('podman', 'run', '--rm', '--network', 'none', '--security-opt', 'label=disable',
        '-e', 'APP_BASE_PATH=' + base, '-v', f'{release}:/app:ro',
        '-v', f'{app / "config"}:/app/config:ro', '-v', f'{app / "seed"}:/app/seed:ro',
        '--tmpfs', '/app/.next/cache:rw,mode=1777',
        image, 'node', '--experimental-transform-types', '--input-type=module', '-e',
        "import next from 'next'; import fs from 'node:fs'; "
        "await import('./server/initialize.ts'); "
        "fs.writeFileSync('.next/cache/readiness', 'ok'); "
        "let readonly=false; try { fs.writeFileSync('.write-probe','test'); } "
        "catch(e) { readonly=e.code==='EROFS'||e.code==='EACCES'; } "
        "if(!readonly) throw new Error('release must be read-only'); "
        "const app=next({dev:false}); await app.prepare(); await app.close(); "
        "console.log('PASS: fixed runtime + read-only release + writable cache');")


def previous_override(previous, old_override):
    if old_override is not None:
        override = json.loads(old_override)
        # 이전 파일 릴리스의 마운트/라벨/캐시 설정까지 그대로 복구한다.
        override['services']['app']['image'] = previous['Image']
        return override
    return {'services': {'app': {'image': previous['Image'], 'environment':
            dict(item.split('=', 1) for item in previous['Config']['Env'] if '=' in item)}}}


def deploy(args):
    os.umask(0o077)
    app = Path(args.app_dir).resolve()
    source = Path(__file__).resolve().parents[1]
    if app == source or app in source.parents:
        raise RuntimeError('배포 소스는 기존 앱 디렉터리 밖의 별도 릴리스에 두세요.')
    for name in ('.env', 'compose.yaml', 'compose.sh', 'config', 'seed'):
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
    deployment_number = next_deployment_number(app)
    full_verify = deployment_number % 5 == 0
    print(f'배포 {deployment_number}회차 · 상세 검증: {full_verify} · 데이터 백업: 생략', flush=True)
    record = app / 'deploy-records' / f'{args.revision}-{stamp}'
    record.mkdir(parents=True)
    active = app / 'compose.deploy.json'
    old_override = active.read_bytes() if active.exists() else None
    if old_override is not None:
        (record / active.name).write_bytes(old_override)
    (record / 'previous-image.txt').write_text(previous['Image'] + '\n')
    run('podman', 'tag', previous['Image'], f'localhost/wordstudy-rollback:{stamp}')
    preservation_start = time.monotonic()
    before = preservation_snapshot(app) if full_verify else None
    # 시작 시 마이그레이션을 누락시키지 않도록 기존 SQL의 보존을 검사한다.
    running_root = next((Path(mount['Source']) for mount in previous.get('Mounts', [])
                         if mount.get('Destination') == '/app'), app)
    for old in (running_root / 'drizzle').rglob('*.sql'):
        candidate = source / 'drizzle' / old.relative_to(running_root / 'drizzle')
        if not candidate.is_file() or old.read_bytes() != candidate.read_bytes():
            raise RuntimeError('기존 마이그레이션 파일 변경/누락: 배포 중단')
    preservation_seconds = round(time.monotonic() - preservation_start, 2)
    build_start = time.monotonic()
    key, images, created = ensure_environments(source)
    environment_seconds = round(time.monotonic() - build_start, 2)
    build_start = time.monotonic()
    release = build_release(source, app, args.revision, stamp, base, key, images['builder'], full_verify=full_verify)
    build_seconds = round(time.monotonic() - build_start, 2)
    image = images['runtime']
    readiness_start = time.monotonic()
    if full_verify:
        verify_release(app, release, image, base)
    readiness_seconds = round(time.monotonic() - readiness_start, 2)
    print(f'고정 환경 {environment_seconds}초 · 파일 빌드 {build_seconds}초', flush=True)
    compose = ['sh', './compose.sh']
    def replace_app(override):
        atomic_json(active, override)
        run(*compose, 'up', '-d', '--no-deps', '--no-build', '--force-recreate', 'app', cwd=app)
    override = release_override(app, release, image, environment, args.revision)
    switch_start = time.monotonic()
    try:
        replace_app(override)
        wait_health(urls)
        if inspect('wordstudy-db')['Id'] != db_before:
            raise RuntimeError('DB 컨테이너 식별자가 변경되었습니다.')
        running = inspect('wordStudy_')
        if running['Image'] != inspect_image(image):
            raise RuntimeError('실행 이미지가 배포 이미지와 다릅니다.')
        if running['Config'].get('Labels', {}).get('org.opencontainers.image.revision') != args.revision:
            raise RuntimeError('실행 릴리스의 커밋이 다릅니다.')
        if not any(mount.get('Destination') == '/app' and mount.get('Source') == str(release)
                   and mount.get('RW') is False for mount in running.get('Mounts', [])):
            raise RuntimeError('실행 릴리스의 읽기 전용 마운트가 다릅니다.')
        if full_verify and not preservation_matches(before, preservation_snapshot(app)):
            raise RuntimeError('설정·학습 원본 또는 DB 보존 검사 불일치')
    except BaseException:
        # DB는 복구하지 않는다. 새 스키마와 이전 앱의 호환성이 전제다.
        try:
            rollback = previous_override(previous, old_override)
            replace_app(rollback)
            wait_health(urls)
            if old_override is not None:
                active.write_bytes(old_override)
            else:
                # 최초 도입 실패 시에도 다음 부팅이 이전 이미지를 사용하도록 유지한다.
                atomic_json(active, rollback)
            print('배포 실패: 이전 이미지 복구와 상태 확인 완료', file=sys.stderr)
        except BaseException:
            print('이전 앱 복구 실패: 배포 기록과 컨테이너 로그를 확인하세요. DB 자동 복원은 하지 않았습니다.', file=sys.stderr)
            raise
        raise
    atomic_json(record / 'result.json', {
        'deployment_number': deployment_number, 'full_verification': full_verify, 'data_backup': False,
        'revision': args.revision, 'image': image, 'previous_image': previous['Image'],
        'status': 'healthy', 'deployment': 'files', 'release': str(release),
        'environment_key': key, 'images_created': created,
        'environment_seconds': environment_seconds, 'readiness_seconds': readiness_seconds,
        'preservation_seconds': preservation_seconds, 'build_seconds': build_seconds,
        'switch_seconds': round(time.monotonic() - switch_start, 2),
    })
    created_display = created or '없음 (기존 이미지 재사용)'
    print(f'배포 완료: {image}\n파일 릴리스: {release}\n이미지 생성: {created_display}\n배포 기록: {record}')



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
