/* ============================================================
   scripts/check-market-live.js · 真跑一次 Python 引擎（npm run test:market:live）
   ------------------------------------------------------------
   契约测试（check-market.js）不联网、不碰 Python；这条是它的补充：
   真的 spawn 一次 market_research 的 CLI，确认「能调通、出得来、模板对」。

   为了不每次都花钱，默认用已经缓存过的公司（.cache/company 里有谁就跑谁）；
   没有缓存就跳过，退出码 0 —— 缺缓存不算失败，只是没验到。
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const S = require(path.join(ROOT, 'server.js'));
const engine = S.MARKET.python;

function main() {
  const home = S.CFG.marketPyHome;
  const env = engine.detect(home);
  if (!env) {
    console.log('· 跳过：没找到 market_research 项目（' + home + '）');
    console.log('  需要 <项目>/.venv 与 scripts/report.py；或用 MARKET_PY_HOME 指定目录。');
    return 0;
  }

  /* 优先挑已经缓存过的公司：命中缓存约 3 秒，不产生检索与模型费用 */
  let company = '';
  const cacheDir = path.join(home, '.cache', 'company');
  try {
    const files = fs.readdirSync(cacheDir).filter(f => f.endsWith('.json'));
    if (files.length) company = files[0].replace(/\.json$/, '');
  } catch (e) { /* 没有缓存目录 */ }
  if (!company) {
    console.log('· 跳过：market_research 还没有任何公司缓存，真跑要花检索与模型的钱，不在测试里做。');
    console.log('  想验真跑：先在那边跑一次 scripts/report.py --company "某某公司"。');
    return 0;
  }

  const out = path.join(ROOT, 'reports', '.live-check.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  console.log('· 调用 ' + env.python);
  /* 检索层与公司层走缓存不花钱；判断层是按「公司 + 岗位」算的，岗位换了会重跑一次模型调用 */
  console.log('· 公司：' + company + '（行业 / 公司层走缓存；判断层随岗位重算，约一次模型调用）');

  return engine.run(env, { company: company, position: 'AI 产品经理', focus: '端到端冒烟', out: out })
    .then(res => {
      assert.strictEqual(res.ok, true, '调用失败：' + res.code + ' ' + (res.message || ''));
      const sections = ['行业趋势与生命周期', '产业链上下游', '竞争格局', '商业模式画布', '公司位置', '优化建议'];
      const missing = sections.filter(s => res.html.indexOf(s) === -1);
      assert.deepStrictEqual(missing, [], '报告缺板块：' + missing.join('、'));
      assert.ok(res.html.length > 40000, '报告体量异常：' + res.html.length + ' 字节');
      assert.ok(!/<script>alert/.test(res.html), '出现了未转义脚本');
      console.log('✓ 七维度模板齐全 · ' + Math.round(res.html.length / 1024) + ' KB · ' +
        (res.sources || 0) + ' 条来源 · ' + (res.elapsedMs / 1000).toFixed(1) + ' 秒');
      try { fs.unlinkSync(out); } catch (e) {}
      return 0;
    })
    .catch(err => {
      console.log('✗ ' + err.message);
      console.log('  完整输出见 logs/market-python.log');
      return 1;
    });
}

Promise.resolve(main()).then(code => { process.exitCode = code; });
