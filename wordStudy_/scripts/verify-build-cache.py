#!/usr/bin/env python3
"""운영 앱을 교체하지 않고 동일 ARM 빌더에서 최초/반복 빌드와 실행 파일을 검사한다."""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import tempfile
import time

source = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('release_deploy', source / 'scripts/deploy.py')
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app-dir', required=True)
    parser.add_argument('--revision', required=True)
    args = parser.parse_args()
    assert re.fullmatch(r'[a-f0-9]{40}', args.revision)
    app = Path(args.app_dir).resolve()
    deploy.validate_dependencies(source)
    running = deploy.inspect('wordStudy_')
    env = dict(item.split('=', 1) for item in running['Config']['Env'] if '=' in item)
    base = env.get('APP_BASE_PATH', '').rstrip('/')
    results = []
    with tempfile.TemporaryDirectory(prefix='wordstudy-cache-test-') as temp:
        context = deploy.prepare_context(source, app, Path(temp) / 'source')
        for mode in ('cold', 'warm'):
            if mode == 'warm':
                package = json.loads((context / 'package.json').read_text())
                package['scripts']['verify:cache-probe'] = 'true'
                (context / 'package.json').write_text(json.dumps(package))
                with (context / 'src/components/StudyDashboard.tsx').open('a') as output:
                    output.write('\n// cache verification only\n')
            image = f'localhost/wordstudy-cache-test:{args.revision}-{mode}'
            start = time.monotonic()
            process = subprocess.Popen(deploy.build_command(source, context, image, args.revision, base), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            lines = []
            for line in process.stdout:
                print(line, end='', flush=True)
                lines.append(line)
            if process.wait():
                raise RuntimeError(f'{mode} build failed')
            info = json.loads(subprocess.check_output(['podman', 'image', 'inspect', image]))[0]
            results.append({'mode': mode, 'seconds': round(time.monotonic() - start, 2), 'image': image, 'layers': info['RootFS']['Layers'], 'size': info['Size']})
            if mode == 'warm':
                log = ''.join(lines)
                if not re.search(r'RUN [^\n]*npm ci[^\n]*\n--> Using cache', log):
                    raise RuntimeError('반복 빌드에서 npm ci 캐시가 재사용되지 않았습니다.')
        if results[0]['layers'][:-2] != results[1]['layers'][:-2]:
            raise RuntimeError('소스 변경으로 공통 운영 의존성 레이어가 바뀌었습니다.')
        # DB 초기화 없이 실제 Next production 준비와 필수 파일/권한을 확인한다.
        script = """import fs from 'node:fs'; import next from 'next';
for (const p of ['server/index.ts','shared/lesson.ts','data/expressions.json','default-lessons','drizzle','seed','scripts/migrate-personal-lessons.mjs','scripts/import-news.mjs','scripts/replace-lessons.mjs']) if (!fs.existsSync(p)) throw Error('missing '+p);
for (const p of ['tests','docs','node_modules/typescript','node_modules/@tailwindcss/postcss']) if (fs.existsSync(p)) throw Error('unexpected '+p);
if (fs.existsSync('.next/cache') && fs.readdirSync('.next/cache').length) throw Error('build cache leaked');
fs.mkdirSync('.next/cache',{recursive:true});fs.writeFileSync('.next/cache/write-check','ok');
const app=next({dev:false,hostname:'127.0.0.1',port:43999});await app.prepare();await app.close();console.log('production prepare OK');"""
        subprocess.run(['podman','run','--rm','--network=none','--env','APP_BASE_PATH='+base,results[0]['image'],'node','--input-type=module','-e',script],check=True)
    for result in results:
        result.pop('layers')
    print('CACHE_VERIFY_RESULT=' + json.dumps(results), flush=True)
    print('운영 서비스는 교체하지 않았습니다. 실제 배포는 같은 릴리스의 deploy.py를 사용하세요.')

if __name__ == '__main__':
    main()
