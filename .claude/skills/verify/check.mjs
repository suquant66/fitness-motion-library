// 健康圖庫自動檢查：node .claude/skills/verify/check.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const exists = f => fs.existsSync(path.join(root, f));
let fails = 0, warns = 0;
const check = (name, problems, level = 'FAIL') => {
  if (!problems.length) return console.log('PASS  ' + name);
  level === 'FAIL' ? fails++ : warns++;
  console.log(`${level}  ${name}`);
  problems.forEach(p => console.log('      - ' + p));
};
const git = (...a) => execFileSync('git', ['-c', 'core.quotepath=off', ...a], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

const app = read('app.js'), html = read('index.html'), sw = read('sw.js');
// 只執行 app.js 開頭的資料區，不執行畫面程式
const cut = app.search(/^const \$=/m);
if (cut < 0) throw new Error('app.js 的結構變了，請更新 check.mjs 讀取資料的方式');
const items = JSON.parse(vm.runInNewContext(app.slice(0, cut) + ';JSON.stringify(items)'));
const cats = Object.keys(JSON.parse(vm.runInNewContext('JSON.stringify(' + app.match(/const descriptions=(\{.*?\});/s)[1] + ')'))).filter(c => c !== '全部主題');
const json = JSON.parse(read('content.json'));

const a = new Map(items.map(i => [i.id, i])), b = new Map(json.map(i => [i.id, i]));
const norm = o => JSON.stringify(Object.entries(o ?? {}).sort(([x], [y]) => x < y ? -1 : 1));
check('app.js 和 content.json 的主題一致', [...new Set([...a.keys(), ...b.keys()])]
  .filter(id => norm(a.get(id)) !== norm(b.get(id)))
  .map(id => !a.has(id) ? `${id} 只在 content.json` : !b.has(id) ? `${id} 只在 app.js` : `${id} 內容不同`));

const dup = items.map(i => i.id).filter((id, i, l) => l.indexOf(id) !== i);
check('主題編號不重複、必要欄位都有填', [
  ...dup.map(id => `${id} 重複`),
  ...items.flatMap(i => ['title', 'summary', 'category', 'tag'].filter(k => !i[k]?.trim()).map(k => `${i.id} 缺 ${k}`)),
  ...items.filter(i => !cats.includes(i.category)).map(i => `${i.id} 的分類「${i.category}」不存在`)]);

const images = items.flatMap(i => i.images);
const stat = [...html.matchAll(/<b>(\d+)<\/b>\s*([^<]+)/g)].map(m => [m[2].trim(), +m[1]]);
const want = { '個主題': items.length, '張圖片': images.length, '大分類': cats.length };
check(`首頁數量正確（${items.length} 主題、${images.length} 圖片、${cats.length} 分類）`,
  Object.entries(want).flatMap(([k, n]) => { const s = stat.find(x => x[0] === k); return !s ? [`首頁找不到「${k}」`] : s[1] !== n ? [`首頁寫 ${s[1]} ${k}，實際是 ${n}`] : []; }));

const names = new Set();
const walk = d => fs.readdirSync(path.join(root, d), { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(d + '/' + e.name) : names.add(d + '/' + e.name));
walk('assets');
check('主題圖片都存在，大小寫相符，且沒有連到外站', images.filter(i => !names.has(i)));

const files = vm.runInNewContext(sw.match(/const FILES=(\[.*?\]);/s)[1]).map(f => f.replace(/^\.\//, ''));
check('離線清單裡的檔案都存在', files.filter(f => f && !exists(f)));
check('noindex 還在', /<meta name="robots" content="[^"]*noindex/.test(html) ? [] : ['index.html 少了 noindex']);

try {
  const site = f => /^(index\.html|app\.js|styles\.css|content\.json|manifest\.webmanifest|icon\.svg|sw\.js|assets\/)/.test(f);
  const changed = [...git('diff', '--name-only', 'origin/main').split('\n'), ...git('ls-files', '--others', '--exclude-standard').split('\n')].filter(site);
  const ver = s => +s.match(/health-gallery-v(\d+)/)?.[1];
  const old = ver(git('show', 'origin/main:sw.js')), now = ver(sw);
  check(`離線快取版本（線上 v${old}，目前 v${now}）`, changed.length && !(now > old) ? [`改了 ${changed.length} 個網站檔案，sw.js 的 CACHE 要加一`] : []);
} catch { check('離線快取版本', ['讀不到 origin/main，請人工確認 CACHE 有沒有加一'], 'WARN'); }

const text = ['index.html', 'app.js', 'content.json', 'sw.js', 'styles.css', 'AGENTS.md'].filter(exists);
check('沒有金鑰或信箱外洩', text.flatMap(f => {
  const t = read(f);
  return [[/AIza[\w-]{30,}|gh[pousr]_\w{30,}|github_pat_\w{20,}|sk-[\w-]{20,}/, '疑似金鑰'], [/[\w.+-]+@[\w-]+\.[a-z]{2,}/i, '信箱']].filter(([r]) => r.test(t)).map(([, n]) => `${f}：${n}`);
}));

check('沒有混到簡體字', ['index.html', 'app.js'].flatMap(f => [...read(f).matchAll(/.{0,6}[阅动图练体药张肤脸观页关闭压医][^\n]{0,6}/gu)]
  .map(m => `${f}：…${m[0]}…`)), 'WARN');

const used = new Set([...images, ...files]);
check('沒有未使用的圖片', [...names].filter(n => !used.has(n)), 'WARN');
const big = [...names].map(n => [n, fs.statSync(path.join(root, n)).size / 1048576]).filter(([, s]) => s > 2).sort((x, y) => y[1] - x[1]);
check('單張圖片不超過 2 MB', big.length ? [`共 ${big.length} 張超過，最大的是 ${big[0][0]}（${big[0][1].toFixed(1)} MB），手機開啟會比較慢`] : [], 'WARN');

console.log(`\n結果：${fails} 項沒過，${warns} 項提醒`);
process.exitCode = fails ? 1 : 0;
