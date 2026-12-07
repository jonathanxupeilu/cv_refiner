/* ============================================================
   scripts/check-market.js · 市场分析 Skill 契约回归（npm run test:market）
   ------------------------------------------------------------
   不联网、不调模型，只验「结构、诚实性、渲染」三件事：
     1. prompt / schema / render 三处字段是否对得上
     2. 契约校验能不能挡住缺字段与伪造引用
     3. 渲染器是否转义、是否在空数据下也不崩
   真模型输出质量不在这里判（那要看 logs/market-last.json 与人工阅读）。
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const S = require(path.join(ROOT, 'server.js'));
const renderer = S.MARKET.renderer;
const schema = S.MARKET.schema;
const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'skills/market-research/fixture.json'), 'utf8'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); console.log('  ✓ ' + name); pass++; }
  catch (e) { console.log('  ✗ ' + name + ' → ' + e.message); fail++; }
}
function clone(x) { return JSON.parse(JSON.stringify(x)); }

/* 异步断言先排队，跑完再出总结（进程退出码不能提前定） */
const asyncTests = [];
function ta(name, fn) { asyncTests.push([name, fn]); }

console.log('市场分析 Skill 契约');

t('schema 顶层字段 10 个且与 fixture 对齐', () => {
  assert.deepStrictEqual(schema.topLevel, ['meta', 'snapshot', 'summary', 'market', 'competitors', 'customers', 'moves', 'role', 'talkingPoints', 'gaps']);
  schema.topLevel.forEach(k => assert.ok(k in fixture, 'fixture 缺 ' + k));
});

t('fixture 通过契约校验（0 错误）', () => {
  assert.deepStrictEqual(S.validateMarket(fixture), []);
});

t('fixture 数量落在 schema counts 区间内', () => {
  Object.entries(schema.counts).forEach(([p, range]) => {
    const arr = p.split('.').reduce((o, k) => (o == null ? o : o[k]), fixture);
    assert.ok(Array.isArray(arr), p + ' 不是数组');
    assert.ok(arr.length >= range.min && arr.length <= range.max, p + ' 数量 ' + arr.length + ' 越界');
  });
});

t('缺顶层字段会被挡住', () => {
  const bad = clone(fixture); delete bad.competitors;
  const errs = S.validateMarket(bad);
  assert.ok(errs.some(e => e.includes('competitors')), '应报缺 competitors，实际：' + errs.join('；'));
});

t('子字段缺失会被挡住（role.kpi）', () => {
  const bad = clone(fixture); delete bad.role.kpi;
  assert.ok(S.validateMarket(bad).some(e => e.includes('role') && e.includes('kpi')));
});

t('出现 http(s) 链接直接判失败（模型无检索能力，等于编引用）', () => {
  const bad = clone(fixture);
  bad.competitors[0].edge = '详见 https://example.com/report';
  const errs = S.validateMarket(bad);
  assert.ok(errs.some(e => e.includes('http')), '应报伪造引用，实际：' + errs.join('；'));
});

t('normalizeMarket 能把空对象补成可渲染结构', () => {
  const n = S.normalizeMarket({}, { company: '测试公司', position: '产品经理' });
  schema.topLevel.forEach(k => assert.ok(k in n, '归一后缺 ' + k));
  assert.strictEqual(n.meta.company, '测试公司');
  assert.strictEqual(n.meta.confidence, '中');
  ['summary', 'competitors', 'moves', 'talkingPoints', 'gaps'].forEach(k => assert.ok(Array.isArray(n[k]), k + ' 不是数组'));
  assert.strictEqual(S.validateMarket(n).filter(e => e.includes('不是数组')).length, 0);
});

console.log('渲染器');

t('正常数据渲染出全部板块', () => {
  const html = renderer.render(fixture, { generatedAt: '2026-12-07 14:30', model: 'deepseek-flash' });
  ['三句话判断', '公司快照', '市场与规模', '竞争格局', '客户与付费', '近期动态',
    '这个岗位为什么存在', '面试可以抛的观点', '核实清单'].forEach(sec => {
    assert.ok(html.includes(sec), '缺板块：' + sec);
  });
  assert.ok(html.indexOf('有赞') > -1);
  assert.ok(/AI 生成/.test(html), '缺免责声明');
  assert.ok(/<html/.test(html) && /<\/html>/.test(html), '不是完整 HTML 文档');
});

t('空对象也能渲染（不抛异常、保留骨架）', () => {
  const html = renderer.render({});
  assert.ok(html.includes('核实清单'));
  assert.ok(html.includes('未核实') || html.includes('未提供'));
});

t('所有用户/模型字段都转义（无裸 <script>）', () => {
  const evil = S.normalizeMarket({
    meta: { company: '<script>alert(1)</script>', position: 'x', knowledgeCutoff: 'y', confidence: '低', confidenceNote: 'z' },
    snapshot: { oneLine: '<img src=x onerror=alert(2)>', business: ['<b>粗体</b>'], stage: '', scale: '', monetization: '' },
    summary: [{ point: '<svg onload=alert(3)>', why: 'w' }],
    market: { definition: '', size: [], growth: '', drivers: [], barriers: [] },
    competitors: [], customers: { segments: [], buyer: '', decision: '', payWillingness: '' },
    moves: [], role: { why: '', team: '', kpi: [], interviewAngles: [] },
    talkingPoints: [], gaps: []
  });
  const html = renderer.render(evil);
  assert.ok(html.indexOf('<script>alert(1)</script>') === -1, 'company 未转义');
  assert.ok(html.indexOf('<img src=x') === -1, 'oneLine 未转义');
  assert.ok(html.indexOf('<svg onload') === -1, 'summary 未转义');
  assert.ok(html.indexOf('&lt;script&gt;') > -1, '转义后应出现实体');
});

t('confidence 非法值被归一为「中」', () => {
  const n = S.normalizeMarket({ meta: { confidence: '极高' } });
  assert.strictEqual(n.meta.confidence, '中');
});

/* ------------------------------------------------------------
   简历链接三出口：页面头部 / 复制文本 / 打印左栏
   这条最容易被改坏——市场报告链接从「手填 URL」改成「自动生成」后，
   取数入口是 RE.reportLink.getUrl()，任何出口绕过它就会出现「页面有、复制没有」。
   用 vm 跑真实前端脚本，不用手写假数据。
   ------------------------------------------------------------ */
console.log('简历链接三出口（vm 跑真实前端脚本）');

const vm = require('vm');
const ORIGIN = 'http://localhost:5173';
const REPORT_URL = '/report/abc123def4';
const ABS_URL = ORIGIN + REPORT_URL;

function bootFrontend() {
  const sandbox = { console, location: { protocol: 'http:', origin: ORIGIN }, window: { RE: {} } };
  vm.createContext(sandbox);
  ['js/data.js', 'js/ai.js', 'js/store.js', 'js/market.js', 'js/ui.js', 'js/steps.js'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  });
  return sandbox.window.RE;
}

function scenario(RE, patch) {
  const a = RE.ai.buildMockAnalysis({ position: 'AI 产品经理', company: '有赞' });
  RE.store.update(function (s) {
    s.analyzed = true;
    s.analysis = a;
    s.materials.company = '有赞';
    s.materials.reportUrl = patch.reportUrl || '';
    s.market = Object.assign(
      { status: 'idle', company: '', id: '', url: '', report: null, code: '', message: '', hint: '' },
      patch.market || {}
    );
  }, false);
  return {
    page: RE.steps.renderResume(a, s0(RE), {}),
    print: RE.steps.renderResumePrintable(a, s0(RE), {}),
    text: RE.ai.buildResumeText(a, s0(RE), {})
  };
}
function s0(RE) { return RE.store.state.style || 'balanced'; }
function count(hay, needle) { return hay.split(needle).length - 1; }

t('自动生成的报告地址进入三个出口（各出现 1 次）', () => {
  const RE = bootFrontend();
  const out = scenario(RE, { market: { status: 'done', url: REPORT_URL } });
  assert.strictEqual(RE.reportLink.getUrl(), ABS_URL, 'getUrl 未绝对化');
  assert.strictEqual(count(out.page, 'href="' + ABS_URL + '"'), 1, '页面头部链接数量不对');
  assert.strictEqual(count(out.print, 'href="' + ABS_URL + '"'), 1, '打印左栏链接数量不对');
  assert.strictEqual(count(out.text, '市场分析报告：' + ABS_URL), 1, '复制文本缺链接');
});

t('手填永久地址优先于自动地址（三个出口一起切换）', () => {
  const RE = bootFrontend();
  const manual = 'https://my.host/resume/report.html';
  const out = scenario(RE, { reportUrl: manual, market: { status: 'done', url: REPORT_URL } });
  assert.strictEqual(RE.reportLink.getUrl(), manual);
  assert.strictEqual(count(out.page, 'href="' + manual + '"'), 1);
  assert.strictEqual(count(out.print, 'href="' + manual + '"'), 1);
  assert.strictEqual(count(out.text, '市场分析报告：' + manual), 1);
  assert.ok(out.text.indexOf(ABS_URL) === -1, '覆盖后不应再出现自动地址');
});

t('两种来源都没有时整行不渲染（不留空标签）', () => {
  const RE = bootFrontend();
  const out = scenario(RE, { market: { status: 'skipped' } });
  assert.strictEqual(RE.reportLink.getUrl(), '');
  assert.ok(out.page.indexOf(RE.reportLink.label) === -1, '页面不应出现空行');
  assert.ok(out.print.indexOf(RE.reportLink.label) === -1, '打印版不应出现空行');
  assert.ok(out.text.indexOf(RE.reportLink.label) === -1, '复制文本不应出现空行');
});

t('非法手填值（非 http/https）被忽略，回落到自动地址', () => {
  const RE = bootFrontend();
  const out = scenario(RE, { reportUrl: 'javascript:alert(1)', market: { status: 'done', url: REPORT_URL } });
  assert.strictEqual(RE.reportLink.getUrl(), ABS_URL);
  assert.ok(out.print.indexOf('javascript:') === -1, '打印版混入了非法协议');
});

t('file:// 直开时不生成绝对地址（链接整行不渲染，而不是渲染成死链）', () => {
  const sandbox = { console, location: { protocol: 'file:', origin: 'null' }, window: { RE: {} } };
  vm.createContext(sandbox);
  ['js/data.js', 'js/ai.js', 'js/store.js', 'js/market.js'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  });
  const RE = sandbox.window.RE;
  RE.store.state.market = { status: 'done', url: REPORT_URL };
  assert.strictEqual(RE.reportLink.getUrl(), '');
});

t('没填公司名称：直接跳过、不发请求、状态可解释', () => {
  const RE = bootFrontend();
  RE.market.run({ company: '   ' });
  const mk = RE.store.state.market;
  assert.strictEqual(mk.status, 'skipped');
  assert.strictEqual(mk.code, 'NO_COMPANY');
  assert.ok(mk.message.indexOf('公司名称') > -1, '应说明原因');
});

t('本地 mock 模式：跳过并在页面说明，不发请求（不编造公司数据）', () => {
  const RE = bootFrontend();          // RE.runtime 默认 local-mock
  RE.market.run({ company: '有赞', position: 'AI 产品经理' });
  const mk = RE.store.state.market;
  assert.strictEqual(mk.status, 'skipped');
  assert.strictEqual(mk.code, 'MOCK_MODE');
  assert.ok(mk.hint.indexOf('DEEPSEEK_API_KEY') > -1, '应告诉用户怎么开启');
});

console.log('Python 引擎（转调 market_research 的 CLI）');

t('detect 只认「.venv + scripts/report.py」同时存在的目录', () => {
  const os = require('os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-detect-'));
  assert.strictEqual(S.MARKET.python.detect(tmp), null, '空目录不该被认作可用');
  assert.strictEqual(S.MARKET.python.detect(''), null, '空路径不该被认作可用');

  fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'scripts', 'report.py'), '');
  assert.strictEqual(S.MARKET.python.detect(tmp), null, '只有 report.py、没有虚拟环境不算可用');

  const bin = process.platform === 'win32'
    ? path.join(tmp, '.venv', 'Scripts', 'python.exe')
    : path.join(tmp, '.venv', 'bin', 'python');
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  fs.writeFileSync(bin, '');
  const env = S.MARKET.python.detect(tmp);
  assert.ok(env && env.script && env.home === tmp, '齐全时应返回可用环境');
  fs.rmSync(tmp, { recursive: true, force: true });
});

t('能从句尾那行抠出「N 条来源」与行业名', () => {
  const s = S.MARKET.python.parseSummary([
    '行业名自动判断：「二手3C回收」—— 以回收加转售为主',
    '已写入 output/x.html（121 KB，七个维度，81 条来源，总耗时 2 秒）'
  ]);
  assert.strictEqual(s.sources, 81);
  assert.strictEqual(s.industry, '二手3C回收');
  assert.strictEqual(s.engineSeconds, 2);
});

ta('Python 不存在时报 PY_SPAWN_FAILED，不挂起、不静默', async () => {
  const out = await S.MARKET.python.run(
    { python: path.join(__dirname, '__no_such_python__'), script: 'x', home: ROOT },
    { company: '测试', position: 'PM', out: path.join(ROOT, 'reports', '.never.html'), timeout: 3000 }
  );
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.code, 'PY_SPAWN_FAILED');
});

t('python 引擎下 mock 模式照常发请求（它自带一套密钥）', () => {
  let calls = 0;
  const sandbox = {
    console, location: { protocol: 'http:', origin: ORIGIN }, window: { RE: {} },
    fetch: function () {
      calls++;
      return Promise.resolve({
        ok: true, status: 200,
        json: () => Promise.resolve({ ok: true, id: 'abc123def4', url: REPORT_URL, engine: 'python', sources: 42, industry: '二手3C回收' })
      });
    }
  };
  vm.createContext(sandbox);
  ['js/data.js', 'js/ai.js', 'js/store.js', 'js/market.js'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  });
  const RE = sandbox.window.RE;
  RE.runtime.mode = 'local-mock';
  RE.runtime.marketEngine = 'python';
  RE.market.run({ company: '爱回收', position: 'AI 产品经理' });
  assert.strictEqual(calls, 1, 'python 引擎不该被本服务的 mock 模式拦住');
});

t('python 引擎：report 为 null 时面板照常渲染（不套内置模板）', () => {
  const RE = bootFrontend();
  RE.store.update(function (s) {
    s.analyzed = true;
    s.analysis = RE.ai.buildMockAnalysis({ position: 'AI 产品经理', company: '爱回收' });
    s.materials.company = '爱回收';
    s.market = { status: 'done', engine: 'python', company: '爱回收', id: 'abc123def4',
      url: REPORT_URL, report: null, sources: 42, industry: '二手3C回收' };
  }, false);
  const html = RE.steps.marketPanel(RE.store.state);
  assert.ok(html.indexOf('研究版') > -1, '应标明是研究版');
  assert.ok(html.indexOf('42 条来源') > -1, '应写出证据条数');
  assert.ok(html.indexOf(ABS_URL) > -1, '应给出可点地址');
});

t('永久链接入口在「未生成」状态也可见（用户找不到入口的回归）', () => {
  const RE = bootFrontend();
  RE.store.update(function (s) {
    s.analyzed = true;
    s.analysis = RE.ai.buildMockAnalysis({ position: 'AI 产品经理', company: '爱回收' });
    s.materials.company = '爱回收';
    s.materials.reportUrl = '';
    s.market = { status: 'error', code: 'PY_FAILED', message: 'x', hint: '' };
  }, false);
  const html = RE.steps.marketPanel(RE.store.state);
  assert.ok(html.indexOf('永久报告链接') > -1, '失败态也要能看到去填写的入口');
  assert.ok(html.indexOf('去第 1 步填写') > -1, '应给一个跳转按钮');
});

t('第 1 步提供永久报告链接输入框（唯一的填写位置）', () => {
  const RE = bootFrontend();
  RE.store.update(function (s) {
    s.analyzed = true;
    s.analysis = RE.ai.buildMockAnalysis({ position: 'AI 产品经理', company: '爱回收' });
    s.materials.company = '爱回收';
  }, false);
  const html = RE.steps.render[1](RE.store.state);
  assert.ok(html.indexOf('永久报告链接') > -1, '第 1 步应有该字段');
  assert.ok(html.indexOf('data-model="reportUrl"') > -1, '字段要绑定 materials.reportUrl');
});

(async function () {
  for (const [name, fn] of asyncTests) {
    try { await fn(); console.log('  ✓ ' + name); pass++; }
    catch (e) { console.log('  ✗ ' + name + ' → ' + e.message); fail++; }
  }
  console.log('\n' + (fail ? '✗ ' : '✓ ') + pass + ' 通过 / ' + fail + ' 失败');
  process.exitCode = fail ? 1 : 0;
})();
