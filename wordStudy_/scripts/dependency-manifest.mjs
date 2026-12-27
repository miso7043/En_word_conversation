// npm 설치 의미를 유지하고 검사/실행 명령만 캐시 입력에서 제외한다.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
export function dependencyManifest(value) {
  const { scripts = {}, ...manifest } = value;
  const lifecycle = ['preinstall', 'install', 'postinstall', 'prepublish', 'preprepare', 'prepare', 'postprepare'];
  if (lifecycle.some(key => scripts[key]) || value.workspaces) {
    throw new Error('루트 설치 lifecycle/workspaces 변경은 설치 파일·캐시 범위를 먼저 검토해야 합니다.');
  }
  return canonical(manifest);
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (existsSync(resolve(root, '.npmrc')) || existsSync(resolve(root, 'npm-shrinkwrap.json'))) throw new Error('추가 npm 설치 설정은 빌드 캐시 범위 검토가 필요합니다.');
  const expected = dependencyManifest(JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')));
  const target = resolve(root, 'dependency-package.json');
  if (process.argv.includes('--write')) writeFileSync(target, JSON.stringify(expected, null, 2) + '\n');
  else {
    const actual = JSON.parse(readFileSync(target, 'utf8'));
    if (JSON.stringify(canonical(actual)) !== JSON.stringify(expected)) throw new Error('dependency-package.json을 갱신하세요: node scripts/dependency-manifest.mjs --write');
    console.log('의존성 매니페스트 일치 확인');
  }
}
