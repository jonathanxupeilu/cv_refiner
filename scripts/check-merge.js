/* ============================================================
   scripts/check-merge.js · bullet 合并层（buildEffectiveResume）回归（纯确定性，不联网）

   盯的是 badcase #1（补充不生效）/#7（未命中塞成独立段落）/#8（相邻复述）三连坑的交汇点，
   此前该链路零断言——三处真实事故全靠人肉验收。契约（js/ai.js）：
     trace.mode: replace（相似度≥0.14 就地替换）/ append（未命中，仅入 extras 不进简历）
                 / skip（面试用途，NOT_FOR_RESUME 三处措辞全查）
     每个 item.bullets 过 dedupeByRepeat（相邻 ≥20 字连续重合丢后者）
     只读合成：绝不修改传入的 analysis 本身

   用法：node scripts/check-merge.js
   断言失败即退出码 1。
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const sandbox = {
  window: { RE: {}, location: { origin: 'http://localhost:5173' }, addEventListener() {} },
  document: { getElementById: () => null, addEventListener() {}, createElement: () => ({ setAttribute() {}, getAttribute: () => null, querySelector: () => null }) },
  console, setTimeout, clearTimeout
};
vm.createContext(sandbox);
['data.js', 'ai.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), sandbox, { filename: f }));
const RE = sandbox.window.RE;

const assert = require('assert');
function baseAnalysis() { return RE.ai.buildMockAnalysis(RE.sample); }

let failed = 0;
function run(name, fn) {
  try { fn(); console.log('PASS  ' + name); }
  catch (e) { failed++; console.error('FAIL  ' + name + ' → ' + (e && e.message || e)); }
}

/* C1 replace：量化追问填真实数字 → 就地替换命中目标，交付文本里占位骨架被换下 */
run('C1 replace：p5 填真实数字后，trace=replace 且交付文本生效（badcase #1）', () => {
  const a = baseAnalysis();
  const p5 = a.probes.find(p => p.id === 'p5');
  assert(p5.bullet, 'fixture 变了：p5 骨架缺失');
  const real = p5.bullet.replace(/X/g, '42.7').replace(/Y/g, '78.5').replace(/N/g, '1200');
  const { trace, resumeBase } = RE.ai.buildEffectiveResume(a, { p5: real });
  assert.strictEqual(trace.p5.mode, 'replace', 'trace.p5=' + JSON.stringify(trace.p5));
  const flat = [];
  ['experience', 'projects'].forEach(sec => (resumeBase[sec] || []).forEach(it => (it.bullets || []).forEach(b => flat.push(b))));
  assert(flat.includes(real), '替换结果没进 eff');
  const text = RE.ai.buildResumeText(a, 'balanced', { bullets: { p5: real } });
  assert(text.includes('42.7') && text.includes('1200'), '交付文本未体现真实数字');
});

/* C2 skip：面试用途追问（why 含面试词）→ 永不写入 */
run('C2 skip：p4 面试类追问不写简历（badcase #6 链路）', () => {
  const a = baseAnalysis();
  const { trace, resumeBase } = RE.ai.buildEffectiveResume(a, { p4: '我在面试里会这样讲转型动机' });
  assert.strictEqual(trace.p4.mode, 'skip', 'trace.p4=' + JSON.stringify(trace.p4));
  const text = RE.ai.buildResumeText(a, 'balanced', { bullets: { p4: '我在面试里会这样讲转型动机' } });
  assert(!text.includes('转型动机'), '面试内容漏进交付文本');
});

/* C3 append：与任何原 bullet 都不像的补充 → 只进 extras，绝不追加成段落（badcase #7） */
run('C3 append：未命中补充不进交付简历、无【经历追问补充】段', () => {
  const a = baseAnalysis();
  a.probes.push({ id: 'p99', category: '补充', question: 'q', why: 'w', bullet: '完全无关骨架：联邦学习 PSI 样本对齐率 31.7%' });
  const { extras, trace } = RE.ai.buildEffectiveResume(a, { p99: '一段与简历任何条目都无关的补充文本' });
  assert.strictEqual(trace.p99.mode, 'append', 'trace.p99=' + JSON.stringify(trace.p99));
  assert.strictEqual(extras.length, 1, 'extras 应恰为 1');
  const text = RE.ai.buildResumeText(a, 'balanced', { bullets: { p99: '一段与简历任何条目都无关的补充文本' } });
  assert(!text.includes('一段与简历任何条目都无关'), '未命中补充漏进交付');
  assert(!text.includes('【经历追问补充】'), '泄漏了内部概念段落标题');
});

/* C4 dedupe：相邻两条 ≥20 字连续重合 → 丢后者（badcase #8） */
run('C4 dedupe：相邻复述被合一层丢掉', () => {
  const a = baseAnalysis();
  const exp = a.resumeBase.experience[0].bullets;
  const dupAt = exp.length;
  exp.push('推动A/B实验平台落地，覆盖排班与投放两类场景，实验结论每周同步业务方');
  exp.push('同期推动A/B实验平台落地，覆盖排班与投放两类场景，实验结论每周同步业务方决策');
  const { resumeBase } = RE.ai.buildEffectiveResume(a, {});
  const kept = resumeBase.experience[0].bullets;
  /* 两条都保留=复述没被丢；只剩 dupAt 条=把首条也误删了。正确=dupAt+1（留先出现者） */
  assert.strictEqual(kept.length, dupAt + 1, '复述未被丢弃或误删首条（应 ' + (dupAt + 1) + ' 条，实 ' + kept.length + '）');
  assert(!kept.some(b => b.startsWith('同期')), '留下的应是先出现者');
});

/* C5 只读：合成绝不改动传入 analysis */
run('C5 purity：buildEffectiveResume 不修改入参 analysis', () => {
  const a = baseAnalysis();
  const before = JSON.stringify(a);
  RE.ai.buildEffectiveResume(a, { p5: '随便改', p4: '随便改', p1: '随便改' });
  assert.strictEqual(JSON.stringify(a), before, '入参被改了——违反「全程只读函数式合成」');
});

/* C6 孤儿键：上一轮 analysis 遗留的 probe id → 忽略、不炸、不进简历 */
run('C6 orphan：bullets 里的陌生 id 被安全忽略', () => {
  const a = baseAnalysis();
  const before = JSON.stringify(a.resumeBase);
  const { trace } = RE.ai.buildEffectiveResume(a, { zz_old: '陈旧补充文本' });
  assert(!('zz_old' in trace), '孤儿键不应产生 trace');
  assert.strictEqual(JSON.stringify(a.resumeBase), before);
});

if (failed) { console.error('\n' + failed + ' 个用例失败'); process.exit(1); }
console.log('\n全部通过（6 个用例）');
