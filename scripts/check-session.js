/* ============================================================
   scripts/check-session.js · 会话持久化回归（localStorage 快照 / 恢复）
   覆盖 store.js 新增的「填完 → 刷新 → 恢复」链路，不依赖浏览器、不联网：
   1. 正常往返：材料 + 有效分析落盘，新会话 restore() 后状态一致
   2. JD 截图 dataURL 不落盘（省配额）
   3. 契约版本不符：只保资料层，旧分析显式丢弃（degraded）
   4. 空白快照：restore() 返回 null，不打扰用户
   5. 配额超限：写全量失败后降级为「材料 + 手填」，分析结果被丢但内容保住

   用法：node scripts/check-session.js
   断言失败即退出码 1，可挂到 CI / pre-commit。
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'store.js'), 'utf8');
const KEY = 're.session.v1';
const DEBOUNCE = 360;   // > store.js 的 SAVE_DEBOUNCE_MS(300)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* store 在 vm 沙箱 realm 里运行，其 JSON.parse 产物与测试 realm 的原型不同，
   deepStrictEqual 会误报；先序列化回测试 realm 再比 */
const eq = (actual, expected, msg) => assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, msg);

/* 一份通过 isValidAnalysis 顶层结构检查的假分析（字段合法性由服务端另测，这里只测持久化） */
function fakeAnalysis(position) {
  return {
    meta: { position: position || '后端工程师', score: 82 },
    jdParse: { must: [] }, diagnosis: { items: [] }, matching: {},
    probes: [{ id: 'p1', q: 'Q' }], rewrite: [{ id: 'r0', after: { balanced: 'X' } }],
    resumeBase: { personal: { name: '张三' }, skills: [], education: [] },
    interview: { statusChallenges: [] }, positioning: {}
  };
}

/* 在 vm 沙箱里加载 store.js，返回 RE.store（window/document/localStorage 均为桩） */
function makeStore(storage) {
  const sandbox = {
    window: { addEventListener() {}, RE: undefined, console },
    document: { addEventListener() {}, visibilityState: 'visible' },
    localStorage: storage,
    console, setTimeout, clearTimeout
  };
  sandbox.window.RE = sandbox.window.RE || {};
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox);
  return sandbox.window.RE.store;
}

/* 共享同一个 Map 的两段式 storage：模拟「刷新前后同一浏览器」——持久的是 Map，store 每次重建 */
function sharedStorage() {
  const map = new Map();
  let writeHook = null;   // (str)=>throw 用于模拟配额
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { if (writeHook) writeHook(String(v)); map.set(k, String(v)); },
    removeItem: (k) => map.delete(k),
    raw: () => (map.has(KEY) ? JSON.parse(map.get(KEY)) : undefined),
    _setWriteHook: (fn) => { writeHook = fn; }
  };
}

let failed = 0, passed = 0;
async function run(name, fn) {
  try { await fn(); passed++; console.log('PASS  ' + name); }
  catch (e) { failed++; console.error('FAIL  ' + name + ' → ' + (e && e.message || e)); }
}

(async () => {

  await run('往返：材料 + 有效分析落盘并完整恢复', async () => {
    const store = sharedStorage();
    const s1 = makeStore(store);
    s1.update(() => {});                                   // 建立引用
    s1.update((st) => {
      st.materials.jd = '负责高并发订单服务';
      st.materials.resume = '五年 Java 经验';
      st.materials.company = '字节';
      st.materials.jdImages = ['data:image/jpeg;base64,' + 'A'.repeat(5000)];
      st.analyzed = true; st.analysis = fakeAnalysis(); st.currentStep = 6;
      st.answers = { p1: '用了 Sentinel 限流' };
      st.bullets = { p1: '- 用 Sentinel 把订单峰值 QPS 提升 3 倍' };
      st.resumeOverrides = { balanced: { html: '<div class="rr-page">手改版正文</div>', text: '手改版正文' } };
      st.style = 'concise'; st.sampleLoaded = true;
    });
    await sleep(DEBOUNCE);                                   // 等防抖落盘
    const saved = store.raw();
    assert(saved, '快照未写入');
    assert.strictEqual(saved.schema, 'resume-expert/v2');
    assert.strictEqual(saved.materials.jd, '负责高并发订单服务');
    assert(!('jdImages' in saved.materials), 'JD 截图不应落盘');

    // 新会话（模拟刷新）共享同一持久 Map
    const s2 = makeStore(store);
    assert.strictEqual(s2.state.analyzed, false, '新 store 初始应为空');
    const r = s2.restore();
    assert(r && r.hadResults === true, '应识别为可完整恢复');
    assert.strictEqual(r.step, 6);
    assert.strictEqual(s2.state.materials.company, '字节');
    eq(s2.state.bullets, { p1: '- 用 Sentinel 把订单峰值 QPS 提升 3 倍' });
    eq(s2.state.resumeOverrides.balanced, { html: '<div class="rr-page">手改版正文</div>', text: '手改版正文' });
    assert.strictEqual(s2.state.style, 'concise');
    eq(s2.state.materials.jdImages, [], 'jdImages 恢复为空数组');
    assert(Array.isArray(s2.state.analysis.probes));
  });

  await run('契约版本不符：保资料层，旧分析显式丢弃', async () => {
    const store = sharedStorage();
    const s1 = makeStore(store);
    s1.update((st) => {
      st.materials.jd = 'JD'; st.materials.resume = 'R';
      st.analyzed = true; st.analysis = fakeAnalysis();
    });
    await sleep(DEBOUNCE);
    // 篡改快照版本，模拟「分析是在旧契约 v1 下产出的」
    const patched = store.raw(); patched.schema = 'resume-expert/v1';
    store.setItem(KEY, JSON.stringify(patched));

    const s2 = makeStore(store);
    const r = s2.restore();
    assert(r && r.degraded === true, '应标记 degraded');
    assert.strictEqual(r.hadResults, false);
    assert.strictEqual(s2.state.analyzed, false, '旧版结果不得当新结果用');
    assert.strictEqual(s2.state.analysis, null);
    assert.strictEqual(s2.state.materials.jd, 'JD', '手填材料必须保住');
    assert.strictEqual(s2.state.currentStep, 1, '降级后回到第 1 步');
    // restore 后 saveNow 应把规范化快照写回（版本已纠正、analysis 已清空）
    const rewritten = store.raw();
    assert.strictEqual(rewritten.schema, 'resume-expert/v2');
    assert(rewritten.analysis === null || rewritten.analysis === undefined, '旧 analysis 应被清出磁盘');
  });

  await run('空白快照：restore() 返回 null 不打扰', async () => {
    const store = sharedStorage();
    const s1 = makeStore(store);
    s1.update(() => {});          // 触发一次落盘（默认空材料）
    await sleep(DEBOUNCE);
    const s2 = makeStore(store);
    assert.strictEqual(s2.restore(), null);
  });

  await run('配额超限：全量失败后降级只存材料+手填', async () => {
    const store = sharedStorage();
    // 第一次 setItem 抛（模拟 QuotaExceededError），之后放行 → 命中 write() 的降级分支
    let n = 0;
    store._setWriteHook(() => {
      n++;
      if (n === 1) { const e = new Error('QuotaExceeded'); e.name = 'QuotaExceededError'; throw e; }
    });
    const s1 = makeStore(store);
    s1.update((st) => {
      st.materials.jd = '必须保住的材料';
      st.analyzed = true; st.analysis = fakeAnalysis();
      st.bullets = { p1: '手填 bullet' };
    });
    await sleep(DEBOUNCE);
    const saved = store.raw();
    assert(saved, '降级快照应写入成功');
    assert.strictEqual(saved.materials.jd, '必须保住的材料');
    assert(saved.analysis === undefined, '降级时分析结果被舍弃');
    assert.deepStrictEqual(saved.bullets, { p1: '手填 bullet' }, '手填 bullet 保留');
  });

  if (failed) { console.error('\n' + failed + ' 个用例失败'); process.exit(1); }
  console.log('\n全部通过（' + passed + ' 个用例）');
})();
