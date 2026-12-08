/* ============================================================
   scripts/check-export.js · 交付链路回归（B 系列 badcase）

   覆盖 2026-12-07 真实踩到的 4 个问题，每个都对应 eval/export-badcases.json 一条：
     B01 打印容器没内容  →  Ctrl+P / 菜单打印预览一片白
     B02 编辑态的链接是死文本  →  PDF 里三个链接点不动
     B03 打印机选错（Microsoft Print to PDF）→ 图片型 PDF，无文字层、无链接、多一页
     B04 内容溢出  →  第 2 页只有一行字，看着像被截断

   为什么不能用纯 Node 断言：这三类问题都发生在浏览器排版阶段，
   只有真的渲染一遍、真的打一份 PDF 才测得出来。

   用法：
     node scripts/check-export.js                # 默认自动找 Edge / Chrome
     node scripts/check-export.js --browser=<exe>  # 指定浏览器
     node scripts/check-export.js --keep          # 保留临时 PDF 便于人工核对

   断言失败退出码 1，可挂 CI / pre-commit。需要 Node 18+。
   ============================================================ */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const HARNESS = path.join(__dirname, '..', 'eval', 'print-harness.html');
const TMP = path.join(os.tmpdir(), 'cv-refiner-export-' + process.pid);
const KEEP = process.argv.includes('--keep');
const ARG_BROWSER = (process.argv.find((a) => a.startsWith('--browser=')) || '').split('=')[1];

/* Windows 下 Edge 几乎必装；也认环境变量与 PATH，方便换机器 */
function findBrowser() {
  if (ARG_BROWSER) return ARG_BROWSER;
  if (process.env.BROWSER_BIN) return process.env.BROWSER_BIN;
  const cands = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
  ];
  for (const p of cands) if (fs.existsSync(p)) return p;
  for (const bin of ['msedge', 'chrome', 'google-chrome', 'chromium']) {
    try {
      execFileSync(process.platform === 'win32' ? 'where' : 'which', [bin], { stdio: 'ignore' });
      return bin;
    } catch (e) { /* 继续找下一个 */ }
  }
  throw new Error('找不到 Edge / Chrome，用 --browser=<exe> 指定');
}

const BROWSER = findBrowser();

function url(mode, n) {
  return pathToFileURL(HARNESS).href + '?mode=' + mode + (n ? '&n=' + n : '');
}

/* 跑一次浏览器，拿测试页写在 data-* 上的指标 */
function metrics(mode, n) {
  const dom = execFileSync(BROWSER, [
    '--headless=new', '--disable-gpu', '--virtual-time-budget=5000', '--dump-dom', url(mode, n)
  ], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });

  const body = (dom.match(/<body[^>]*>/) || [''])[0];
  const out = {};
  for (const m of body.matchAll(/data-([a-z]+)="([^"]*)"/g)) out[m[1]] = m[2];
  const num = (k, d) => (out[k] === undefined ? d : Number(out[k]));
  return {
    mode: out.mode,
    len: num('len', 0),
    pages: num('pages', 0),
    links: num('links', 0),
    unique: num('uniquelinks', 0),
    zoom: out.zoom === '' || out.zoom === undefined ? null : Number(out.zoom),
    hasWork: num('haswork', 0),
    hasTip: num('hastip', 0),
    edited: num('edited', 0),
    bareUrl: num('bareurl', 0),
    items: num('items', 0),
    error: out.error || ''
  };
}

/* 真的打一份 PDF：headless 打印会触发 beforeprint，等价于用户按 Ctrl+P */
function printPdf(mode, n, name) {
  fs.mkdirSync(TMP, { recursive: true });
  const file = path.join(TMP, name + '.pdf');
  execFileSync(BROWSER, [
    '--headless=new', '--disable-gpu', '--virtual-time-budget=6000', '--no-pdf-header-footer',
    '--print-to-pdf=' + file, url(mode, n)
  ], { stdio: 'ignore' });
  if (!fs.existsSync(file)) throw new Error('浏览器没生成 PDF：' + file);
  return pdfStats(file);
}

/* PDF 原始字节统计。不解压内容流，只看字典层：
   /Type /Page  页数（与交付门禁 2 同口径，不信提取工具的页标记）
   /Font        有字体 = 有真实文字层；为 0 基本就是图片型 PDF（打印机选错）
   /Subtype /Link + /URI   超链接注释，为 0 就是点不动 */
function pdfStats(file) {
  const buf = fs.readFileSync(file).toString('latin1');
  return {
    file,
    size: buf.length,
    pages: (buf.match(/\/Type\s*\/Page[^s]/g) || []).length,
    fonts: (buf.match(/\/Font/g) || []).length,
    links: (buf.match(/\/Subtype\s*\/Link/g) || []).length,
    uris: (buf.match(/\/URI/g) || []).length
  };
}

/* ---------------- 断言 ---------------- */
const cases = [];
function test(id, name, fn) { cases.push({ id, name, fn }); }
function expect(ok, msg) { if (!ok) throw new Error(msg); }

test('B01-a', '未分析就打印：输出说明文案，不是白纸', () => {
  const m = metrics('idle');
  expect(!m.error, '测试页报错：' + m.error);
  expect(m.hasTip === 1, '没有「尚未生成简历」提示，预览会是白纸');
  expect(m.len > 20, 'print-root 内容长度 ' + m.len + '，疑似没填充');
});

test('B01-b', 'Ctrl+P 直接打印：容器被自动填充', () => {
  const m = metrics('printable');
  expect(!m.error, '测试页报错：' + m.error);
  expect(m.pages === 1, '.rr-page 数量 = ' + m.pages + '（应为 1）');
  expect(m.hasWork === 1, '内容里没有「工作经历」板块');
});

test('B01-c', '编辑过的简历：仍能正常填充', () => {
  const m = metrics('edited');
  expect(!m.error, '测试页报错：' + m.error);
  expect(m.hasWork === 1 && m.len > 800, '编辑态内容不完整（len=' + m.len + '）');
});

test('B02-a', '双栏版三个链接都是 <a>，无裸 URL', () => {
  const m = metrics('printable');
  expect(m.links === 3, '链接数 = ' + m.links + '（应为 3）');
  expect(m.unique === 3, '去重后链接数 = ' + m.unique + '（应为 3，说明有链接丢失或重复）');
  expect(m.bareUrl === 0, '存在不在 <a> 里的裸 URL，PDF 里会点不动');
});

test('B02-b', '编辑态（单栏文本版）链接同样是 <a>', () => {
  const m = metrics('edited');
  expect(m.links === 3, '链接数 = ' + m.links + '（应为 3）');
  expect(m.unique === 3, '去重后链接数 = ' + m.unique);
  expect(m.bareUrl === 0, '存在裸 URL —— 这正是 2026-12-07 那次「点不动」的复现形态');
});

test('B05-a', '所见即所得快照：双栏样式与用户编辑同时保留', () => {
  const m = metrics('wysiwyg');
  expect(!m.error, '测试页报错：' + m.error);
  expect(m.pages === 1, '.rr-page 数量 = ' + m.pages + '（应为 1，说明编辑快照走了双栏版式而非纯文本）');
  expect(m.edited === 1, '编辑标记【手改】丢失——保存的 html 没被原样注入');
  expect(m.hasWork === 1, '双栏结构丢失，没有「工作经历」板块');
  expect(m.links === 3 && m.unique === 3, '编辑快照链接数 = ' + m.links + '/' + m.unique + '（应为 3/3）');
});

test('B05-b', '所见即所得快照真打 PDF：1 页、有文字层、有链接注释', () => {
  const p = printPdf('wysiwyg', 0, 'wysiwyg');
  expect(p.pages === 1, '页数 = ' + p.pages + '（应为 1）');
  expect(p.fonts > 0, 'PDF 没有 /Font（文字被转成图形）');
  expect(p.links >= 3, '链接注释 = ' + p.links + '（应 ≥ 3）');
  expect(p.uris >= 3, '/URI 数量 = ' + p.uris + '（链接目标缺失）');
});

test('B03', '导出的 PDF 有文字层与链接注释', () => {
  const p = printPdf('printable', 0, 'printable');
  expect(p.pages === 1, '页数 = ' + p.pages + '（应为 1）');
  expect(p.fonts > 0, 'PDF 里没有 /Font，说明文字被转成了图形（打印机选错）');
  expect(p.links >= 3, '链接注释 = ' + p.links + '（应为 3 个 URL，折行会更多）');
  expect(p.uris >= 3, '/URI 数量 = ' + p.uris + '（链接目标缺失）');
});

test('B04-a', '内容溢出时触发整页缩放', () => {
  const m = metrics('long', 20);
  expect(m.zoom !== null, '没有 .rr-page，双栏版未渲染');
  expect(m.zoom < 1, 'zoom = ' + m.zoom + '，溢出未触发缩放（内容可能被顶到第 2 页）');
});

test('B04-b', '溢出后仍然只出 1 页', () => {
  const p = printPdf('long', 20, 'long20');
  expect(p.pages === 1, '页数 = ' + p.pages + '（应为 1，说明 fitToOnePage 没兜住）');
});

test('B04-c', '严重溢出：缩放停在下限 0.85，不无限缩小', () => {
  const m = metrics('long', 40);
  expect(m.zoom !== null && Math.abs(m.zoom - 0.85) < 0.005,
    'zoom = ' + m.zoom + '（严重溢出应压到下限 0.85，再小就伤可读性）');
});

/* ---------------- 执行 ---------------- */
console.log('浏览器：' + BROWSER);
console.log('测试页：' + HARNESS + '\n');

let failed = 0;
for (const c of cases) {
  try {
    c.fn();
    console.log('PASS  ' + c.id + '  ' + c.name);
  } catch (e) {
    failed++;
    console.error('FAIL  ' + c.id + '  ' + c.name + '\n      → ' + (e.message || e));
  }
}

if (!KEEP) {
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
} else {
  console.log('\n临时 PDF 保留在：' + TMP);
}

if (failed) {
  console.error('\n' + failed + ' / ' + cases.length + ' 项失败');
  console.error('逐条对照 eval/export-badcases.json 的 detect 字段排查');
  process.exit(1);
}
console.log('\n全部通过（' + cases.length + ' 项）');
