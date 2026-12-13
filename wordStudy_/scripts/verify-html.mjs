import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../../htmlVersion/conversation.html',import.meta.url),'utf8');
const assets = [...source.matchAll(/<script src="\.\/([^"/]+)"><\/script>/g)];
assert.equal(assets.length,4);
for (const [,file] of assets) new vm.Script(readFileSync(new URL(`../../htmlVersion/${file}`,import.meta.url),'utf8'), {filename:file});
assert.match(source, /<link rel="stylesheet" href="\.\/conversation\.css">/);
assert.ok(readFileSync(new URL('../../htmlVersion/conversation.css',import.meta.url),'utf8').length);
console.log('PASS: HTML 일반 스크립트 4개 구문·스타일 참조');
if (process.argv.includes('--assets-only')) process.exit(0);
const manifest=JSON.parse(readFileSync(new URL('../../htmlVersion/lessons.json',import.meta.url),'utf8'));
assert.ok(manifest.length);for(const name of manifest){assert.ok(!name.includes('/'));assert.ok(readFileSync(new URL(`../../htmlVersion/json/${name}`,import.meta.url)).length);}
console.log('PASS: 정적 자료 manifest');
