// 외부 서버·DB 없이 실제 React 화면과 훅을 일회용 Chrome에서 검증한다.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const project = path.resolve(__dirname, '..');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'wordstudy-words-'));
const { webpack } = require(path.join(project, 'node_modules/next/dist/compiled/webpack/webpack.js'));
const loader = path.join(output, 'typescript-loader.cjs');
fs.writeFileSync(loader, `const ts=require(${JSON.stringify(path.join(project, 'node_modules/typescript'))});module.exports=source=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;`);
async function main() {
  await new Promise((resolve, reject) => webpack({
    mode: 'development', devtool: false, context: project,
    entry: path.join(project, 'tests/words-browser.tsx'),
    output: { path: output, filename: 'bundle.js' },
    resolve: { extensions: ['.tsx', '.ts', '.mjs', '.js', '.json'], modules: [path.join(project, 'node_modules'), 'node_modules'] },
    module: { rules: [{ test: /\.tsx?$/, use: loader }] },
    plugins: [new webpack.DefinePlugin({ 'process.env.NEXT_PUBLIC_APP_BASE_PATH': JSON.stringify('') })],
  }, (error, stats) => error || stats.hasErrors() ? reject(error || Error(stats.toString({ all: false, errors: true }))) : resolve()));
  const postcss = require(path.join(project, 'node_modules/postcss'));
  const tailwind = require('@tailwindcss/postcss');
  const css = await postcss([tailwind({ base: project })]).process(fs.readFileSync(path.join(project, 'src/style.css'), 'utf8'), { from: path.join(project, 'src/style.css') });
  fs.writeFileSync(path.join(output, 'style.css'), css.css);
  fs.writeFileSync(path.join(output, 'index.html'), '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="style.css"><div id="root"></div><pre id="result">RUNNING</pre><script src="bundle.js"></script>');
  for (const [name, size] of [['wide', '1920,1080'], ['desktop', '1280,900'], ['tablet', '820,1180'], ['mobile', '390,844']]) {
    const result = spawnSync(process.env.CHROME_PATH || '/opt/google/chrome/chrome', [
      '--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      `--user-data-dir=${path.join(output, name)}`, `--window-size=${size}`,
      '--virtual-time-budget=20000', '--dump-dom', `--screenshot=${path.join(output, name + '.png')}`,
      'file://' + path.join(output, 'index.html'),
    ], { encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    const message = result.stdout?.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
    if (result.status !== 0 || !message?.startsWith('PASS:')) throw Error(`${name}: ${message || result.error || result.stderr}`);
    console.log(`${name}: ${message}`);
  }
  console.log('검증 스크린샷:', output);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
