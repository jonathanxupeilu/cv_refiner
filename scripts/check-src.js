/* ============================================================
   scripts/check-src.js · bullet 来源链路回归（generateBullet {text,src} 契约 + 徽标）

   盯 badcase #16/#17：兜底产物（示范骨架 / 本地拼接）曾与模型产出无法区分，
   用户把骨架的泛泛句当成「模型生成质量差」。修复后的契约：
     src = model    真实 DeepSeek 生成
         = skeleton 空回答，本地直接返回示范骨架（不发请求）
         = local    调用失败 / mock 模式的本地兜底
     state.bulletSrc 随会话持久化；手改文本 → edited；界面按来源打徽标。

   apiFetch / RE.runtime 全部打桩，不联网。断言失败退出码 1。
   用法：node scripts/check-src.js
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const sandbox = {
  window: { RE: {}, location: { origin: 'http://localhost:5173', protocol: 'http:' }, addEventListener() {} },
  document: { getElementById: () => null, addEventListener() {}, createElement: () => ({ setAttribute() {}, getAttribute: () => null, querySelector: () => null }) },
  console, setTimeout, clearTimeout
};
vm.createContext(sandbox);
['data.js', 'ai.js', 'store.js', 'ui.js', 'steps.js'].forEach(f =>
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), sandbox, { filename: f }));
const RE = sandbox.window.RE;

RE.runtime = { mode: 'deepseek' };
const probe = { id: 'pX', category: '量化补证', question: '效果数据？', why: 'w', hint: 'h', bullet: '骨架句，准确率 X%。' };

/* 可控 fetch：calls 计数 + 三种结局 */
let fetchCalls = 0, fetchMode = 'ok';
RE.ai.apiFetch = function () {
  fetchCalls++;
  if (fetchMode === 'throw') return Promise.reject(new Error('network down'));
  return Promise.resolve({
    ok: fetchMode === 'ok',
    json: () => Promise.resolve(fetchMode === 'ok' ? { ok: true, bullet: '模型生成句' } : { ok: false, code: 'UPSTREAM' })
  });
};

let failed = 0, passed = 0;
async function run(name, fn) {
  try { await fn(); passed++; console.log('PASS  ' + name); }
  catch (e) { failed++; console.error('FAIL  ' + name + ' → ' + (e && e.message || e)); }
}

(async () => {

  await run('S1 空回答 → skeleton，且绝不发请求', async () => {
    fetchCalls = 0;
    const r = await RE.ai.generateBullet(probe, '   ', { position: '', jd: '' });
    assert.strictEqual(r.src, 'skeleton');
    assert.strictEqual(r.text, probe.bullet);
    assert.strictEqual(fetchCalls, 0, '空回答竟然发了请求');
  });

  await run('S2 有回答+调用成功 → model', async () => {
    fetchMode = 'ok';
    const r = await RE.ai.generateBullet(probe, '抽样 200 条，准确率 91.4%', {});
    assert.strictEqual(r.src, 'model');
    assert.strictEqual(r.text, '模型生成句');
  });

  await run('S3 调用返回非 ok → local（不得冒充模型）', async () => {
    fetchMode = 'fail';
    const r = await RE.ai.generateBullet(probe, '抽样 200 条', {});
    assert.strictEqual(r.src, 'local');
  });

  await run('S4 网络异常 → local', async () => {
    fetchMode = 'throw';
    const r = await RE.ai.generateBullet(probe, '抽样 200 条', {});
    assert.strictEqual(r.src, 'local');
    fetchMode = 'ok';
  });

  await run('S5 mock 模式 → local，不发请求', async () => {
    RE.runtime.mode = 'local-mock'; fetchCalls = 0;
    const r = await RE.ai.generateBullet(probe, '抽样 200 条', {});
    assert.strictEqual(r.src, 'local');
    assert.strictEqual(fetchCalls, 0);
    RE.runtime.mode = 'deepseek';
  });

  await run('S6 一键生成：计数构成正确（3 model + 5 skeleton）', async () => {
    const a = RE.ai.buildMockAnalysis(RE.sample);
    RE.store.update(st => { st.analyzed = true; st.analysis = a; st.bullets = {}; st.bulletSrc = {};
      st.answers = { p1: '答一', p2: '答二', p3: '答三' }; });
    fetchMode = 'ok';
    const count = await RE.store.generateAllBullets();
    /* vm 沙箱对象的 prototype 属于沙箱 realm，deepStrictEqual 会误报；序列化归一后再比 */
    assert.deepStrictEqual(JSON.parse(JSON.stringify(count)), { model: 3, skeleton: 5, local: 0 });
    assert.strictEqual(RE.store.state.bulletSrc.p1, 'model');
    assert.strictEqual(RE.store.state.bulletSrc.p4, 'skeleton');
  });

  await run('S7 全部失败时兜底可见（3 local + 5 skeleton）', async () => {
    fetchMode = 'throw';
    const count = await RE.store.generateAllBullets();
    assert.deepStrictEqual(JSON.parse(JSON.stringify(count)), { model: 0, skeleton: 5, local: 3 });
    fetchMode = 'ok';
  });

  await run('S8 用户手改文本 → edited', () => {
    RE.store.setBulletText('p1', '我自己改的句子');
    assert.strictEqual(RE.store.state.bulletSrc.p1, 'edited');
  });

  await run('S9 徽标渲染：四种来源各就各位，缺来源不报错', () => {
    RE.store.update(st => {
      st.bullets = { p1: '模型句', p2: '骨架句', p3: '兜底句', p4: '编辑句', p5: '无来源句' };
      st.bulletSrc = { p1: 'model', p2: 'skeleton', p3: 'local', p4: 'edited' };
    });
    const html = RE.steps.render[5](RE.store.state);
    assert(html.includes('模型生成'), '缺 model 徽标');
    assert(html.includes('示范骨架 · 未填回答'), '缺 skeleton 徽标');
    assert(html.includes('本地兜底 · 未走模型'), '缺 local 徽标');
    assert(html.includes('已手动编辑'), '缺 edited 徽标');
    assert(!html.includes('undefined'), '渲染漏出 undefined');
  });

  console.log('\n' + (failed ? failed + ' / ' + (passed + failed) + ' 项失败' : '全部通过（' + passed + ' 项）'));
  process.exit(failed ? 1 : 0);
})();
