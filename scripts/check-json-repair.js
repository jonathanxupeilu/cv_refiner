/* ============================================================
   scripts/check-json-repair.js · JSON 结构修复回归（脱敏合成样本）
   覆盖两类真实事故形态：
   1. 模型提前闭合根对象，后续字段落到根外
   2. 元素对象少写一个 }，后续字段被吞进 after 子对象
   3. 两者同时出现（2026-12-05 真实失败样本的最小复刻）

   用法：node scripts/check-json-repair.js
   断言失败即退出码 1，可挂到 CI / pre-commit。
   ============================================================ */
'use strict';

const assert = require('assert');
const srv = require('../server.js');

const cases = [
  {
    name: '提前闭合根对象',
    raw: '{"a":1,"b":[1,2]},"c":3,"d":{"e":4}}',
    check: (o) => { assert.strictEqual(o.a, 1); assert.deepStrictEqual(o.b, [1, 2]); assert.strictEqual(o.c, 3); assert.strictEqual(o.d.e, 4); }
  },
  {
    name: '元素少写 }（reason/risk 被吞进 after）',
    raw: '{"rewrite":[{"id":"r0","after":{"balanced":"X"},"reason":"R","risk":"K"},{"id":"r4","after":{"balanced":"Y","reason":"R4","risk":"K4"}]}',
    check: (o) => {
      assert.strictEqual(o.rewrite.length, 2);
      srv.liftStrayRewriteMeta(o);
      assert.strictEqual(o.rewrite[1].reason, 'R4');
      assert.strictEqual(o.rewrite[1].risk, 'K4');
    }
  },
  {
    name: '组合：提前闭合 + 元素少写 }',
    raw: '{"jdParse":{"p":"A"},"probes":[{"id":"p1"}]},"rewrite":[{"id":"r0","after":{"balanced":"X"},"reason":"R","risk":"K"},{"id":"r4","after":{"balanced":"Y","reason":"R4","risk":"K4"}]}',
    check: (o) => {
      assert.strictEqual(o.jdParse.p, 'A');
      assert.strictEqual(o.probes[0].id, 'p1');
      assert.strictEqual(o.rewrite.length, 2);
      srv.liftStrayRewriteMeta(o);
      assert.strictEqual(o.rewrite[1].reason, 'R4');
    }
  }
];

let failed = 0;
for (const c of cases) {
  try {
    const o = srv.parseJsonLoose(c.raw);
    c.check(o);
    console.log('PASS  ' + c.name);
  } catch (e) {
    failed++;
    console.error('FAIL  ' + c.name + ' → ' + (e.message || e));
  }
}
if (failed) { console.error('\n' + failed + ' 个用例失败'); process.exit(1); }
console.log('\n全部通过（' + cases.length + ' 个用例）');
