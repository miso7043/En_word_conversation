// 외부 서버·DB 없이 실제 React 화면과 훅을 일회용 Chrome에서 검증한다.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const project = path.resolve(__dirname, '..');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'wordstudy-navigation-'));
const { webpack } = require(path.join(project, 'node_modules/next/dist/compiled/webpack/webpack.js'));
const loader = path.join(output, 'typescript-loader.cjs');
fs.writeFileSync(loader, `const ts=require(${JSON.stringify(path.join(project, 'node_modules/typescript'))});module.exports=source=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;`);
async function verifyDrawerKeyboard() {
  const { spawn } = require('node:child_process');
  const child = spawn(process.env.CHROME_PATH || '/opt/google/chrome/chrome', ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-pipe', `--user-data-dir=${path.join(output,'keyboard')}`], {stdio:['ignore','ignore','ignore','pipe','pipe']});
  let sequence=0, buffer=''; const waiting=new Map();
  child.stdio[4].on('data', bytes => { buffer+=bytes.toString(); let end; while((end=buffer.indexOf('\0'))>=0){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const response=JSON.parse(raw);if(response.id&&waiting.has(response.id)){const {resolve,reject,timer}=waiting.get(response.id);clearTimeout(timer);waiting.delete(response.id);response.error?reject(Error(response.error.message)):resolve(response.result);}} });
  function send(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{waiting.delete(id);reject(Error(`CDP timeout: ${method}`));},10000);waiting.set(id,{resolve,reject,timer});child.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});}
  try {
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const command=(method,params)=>send(method,params,sessionId);
    const value=async expression=>(await command('Runtime.evaluate',{expression,returnByValue:true})).result.value;
    await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await command('Page.navigate',{url:'file://'+path.join(output,'index.html')});
    for(let attempt=0;attempt<200;attempt++){if((await value('document.getElementById("result")?.textContent'))?.startsWith('PASS:'))break;await new Promise(resolve=>setTimeout(resolve,50));}
    if(!(await value('document.querySelector("dialog")?.open')))throw Error('키보드 검사 전 모바일 서랍 열림 실패');
    async function key(key,code,virtual,modifiers=0){await command('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:virtual,modifiers});await command('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:virtual,modifiers});}
    for(let i=0;i<16;i++) {await key('Tab','Tab',9);if(!(await value('document.activeElement===document.body || document.querySelector("dialog").contains(document.activeElement)')))throw Error('모달 밖으로 Tab 포커스 이동');}
    await key('Tab','Tab',9,8);
    if(!(await value('document.activeElement===document.body || document.querySelector("dialog").contains(document.activeElement)')))throw Error('모달 밖으로 Shift+Tab 포커스 이동');
    await key('Escape','Escape',27);
    if(await value('document.querySelector("dialog").open'))throw Error('Escape 후 서랍 열림');
    if(!(await value('document.activeElement===document.querySelector("[aria-label=\\"메뉴 열기\\"]")')))throw Error('Escape 후 메뉴 버튼 포커스 복귀 실패');
    console.log('keyboard: PASS: 실제 Tab/Shift+Tab 모달 포커스 유지·Escape 닫기·메뉴 버튼 포커스 복귀');
  } finally {for(const {timer} of waiting.values())clearTimeout(timer);child.kill();}
}

async function main() {
  await new Promise((resolve, reject) => webpack({
    mode: 'development', devtool: false, context: project,
    entry: path.join(project, 'tests/navigation-browser.tsx'),
    output: { path: output, filename: 'bundle.js' },
    resolve: { extensions: ['.tsx', '.ts', '.mjs', '.js', '.json'], modules: [path.join(project, 'node_modules'), 'node_modules'] },
    module: { rules: [{ test: /\.tsx?$/, use: loader }] },
    plugins: [new webpack.DefinePlugin({ 'process.env.NEXT_PUBLIC_APP_BASE_PATH': JSON.stringify('') })],
  }, (error, stats) => error || stats.hasErrors() ? reject(error || Error(stats.toString({ all: false, errors: true }))) : resolve()));
  const postcss = require(path.join(project, 'node_modules/postcss'));
  const tailwind = require('@tailwindcss/postcss');
  const css = await postcss([tailwind({ base: project })]).process(fs.readFileSync(path.join(project, 'src/style.css'), 'utf8'), { from: path.join(project, 'src/style.css') });
  fs.writeFileSync(path.join(output, 'style.css'), css.css);
  fs.writeFileSync(path.join(output, 'index.html'), '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="style.css"><div id="root"></div><pre id="result" style="white-space:pre-wrap;overflow-wrap:anywhere">RUNNING</pre><script src="bundle.js"></script>');
  for (const [name, size] of [['desktop', '1280,900'], ['mobile', '390,844']]) {
    const result = spawnSync(process.env.CHROME_PATH || '/opt/google/chrome/chrome', [
      '--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      `--user-data-dir=${path.join(output, name)}`, `--window-size=${size}`,
      '--virtual-time-budget=20000', '--dump-dom', `--screenshot=${path.join(output, name + '.png')}`,
      'file://' + path.join(output, 'index.html'),
    ], { encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    const message = result.stdout?.match(/<pre id="result" style="white-space:pre-wrap;overflow-wrap:anywhere">([\s\S]*?)<\/pre>/)?.[1];
    if (result.status !== 0 || !message?.startsWith('PASS:')) throw Error(`${name}: ${message || result.error || result.stderr}`);
    console.log(`${name}: ${message}`);
  }
  await verifyDrawerKeyboard();
  console.log('검증 스크린샷:', output);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
