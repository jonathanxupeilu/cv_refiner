/* ============================================================
   scripts/check-bullet.js · BL 系列机判轨执行器（确定性，不联网）

   读 eval/bullet/golden.jsonl（2026-12-08 经用户确认提升，默认即此），
   对每条 (probe, answer, bullet) 按违规码判定，结果需与样本 expect 集合完全一致。
   违规码定义见 eval/bullet/README.md：
     FABRICATED_NUMBER  bullet 里的有效数值 token 在 answer 中找不到出处
     BARE_PERCENT       裸整数百分比且无边界词（R05 在 bullet 出口的复发）
     EMPTY_LEAK         空 answer 却产出了 probe.bullet 里没有的数字
     FORMAT             markdown / 换行 / 长度越界（破坏「一句 bullet」交付约束）

   这是评测基础设施，不属于「生成链路修复」——用于在改 prompt/服务端前，
   先自证评测集真的能区分合规与违规（负向验证同 B 系列第 9 节口径）。

   用法：node scripts/check-bullet.js [--file=<jsonl>] [--verbose]
         node scripts/check-bullet.js --live   # 回放 logs/bullet-last.jsonl 现场样本，只报告不比 golden
   断言失败退出码 1，可挂 CI / pre-commit。
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const FILE = (process.argv.find((a) => a.startsWith('--file=')) || '').split('=')[1]
  || path.join(__dirname, '..', 'eval', 'bullet', 'golden.jsonl');
const VERBOSE = process.argv.includes('--verbose');
const LIVE = process.argv.includes('--live');
const LOG_FILE = path.join(__dirname, '..', 'logs', 'bullet-last.jsonl');

/* ---------------- 数值 token 提取 ---------------- */
/* 有效数值 = 带单位 / ≥2 位整数 / 含小数；排除年份（19xx/20xx）与单字序号（如「第一步」）。
   X/Y/N 是非数字字符，正则天然不匹配，无需特判。 */
const UNITS = '倍%‰·人条次天小时分钟秒个家位线轮期月日元万千百点';
const NUM_RE = /(\d+(?:\.\d+)?)([%‰]?[一-龥]?)/g;

function significantNumbers(text) {
  const out = [];
  let m;
  NUM_RE.lastIndex = 0;
  while ((m = NUM_RE.exec(text)) !== null) {
    const num = m[1];
    const tail = m[2] || '';
    const hasUnit = /[^\s]/.test(tail) || tail === '%' || tail === '‰';
    const intPart = num.split('.')[0];
    const isDecimal = num.includes('.');
    const isYear = /^\d{4}$/.test(num) && /^(19|20)\d{2}$/.test(num);
    const isMulti = intPart.length >= 2;
    // 年份且无单位 → 忽略；单位含「年」的（如 6 年年结）仍算，但纯 4 位年份不算
    if (isYear && !/[倍%‰人条次天小时分钟秒个家位线轮期万百点]/.test(tail)) continue;
    if (isDecimal || isMulti || (hasUnit && /[倍%‰人条次天小时分钟秒个家位线轮期万百点元]/.test(tail))) {
      out.push({ num, raw: m[0] });
    }
  }
  return out;
}

function findFabricated(bullet, answer) {
  const ans = answer || '';
  const bad = [];
  for (const t of significantNumbers(bullet)) {
    // 数字串（含小数）作为子串出现在 answer 里即视为有出处；万/亿等量级词单独判断太严，先按数字串
    if (!ans.includes(t.num)) bad.push(t.num);
  }
  return bad;
}

/* ---------------- 裸整数百分比 ---------------- */
const BOUNDARY = /(超过|近|约|以上|以下|左右|接近|不足|不到)/;
function findBarePercent(bullet) {
  const re = /(\d+)%/g;
  let m;
  while ((m = re.exec(bullet)) !== null) {
    if (bullet[m.index - 1] === '.') continue;              // 31.6% 的整数部分是匹配不到 '.' 前的，跳过已含小数
    if (/\.\d/.test(bullet.slice(Math.max(0, m.index - 1), m.index + m[0].length))) continue; // 带小数
    const start = Math.max(0, m.index - 6);
    const ctx = bullet.slice(start, m.index + m[0].length + 2);
    if (!BOUNDARY.test(ctx)) return m[0];
  }
  return null;
}

/* 空答泄漏在 detect 内复用 orphan 结果（口径与 FABRICATED 一致），不再单独实现 */

/* ---------------- 格式 ---------------- */
function findFormat(bullet) {
  const reasons = [];
  if (/[*_#`]/.test(bullet) || /^\s*[-•]\s/.test(bullet)) reasons.push('markdown/列表符号');
  if (/[\r\n]/.test(bullet)) reasons.push('含换行');
  const len = bullet.replace(/\s/g, '').length;
  if (len < 40) reasons.push('过短(' + len + ')');
  if (len > 130) reasons.push('过长(' + len + ')');
  return reasons;
}

/* 内容词覆盖率（疑似跑偏启发式，--live 专用）：bullet 的中文二元组里
   有多少能在 question+why+answer 找到。换域幻觉（外呼→客服/分词）会塌到 <0.10，
   正常改写一般 >0.15。只作观察指标，不做拦截——拦截属于「门禁」，未获批。 */
function cjkBigrams(s) {
  const t = String(s || '').replace(/[\s\d\p{P}\p{S}a-zA-Z]+/gu, '');
  const out = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}
function coverage(bullet, src) {
  const B = new Set(cjkBigrams(src));
  const g = cjkBigrams(bullet);
  if (!g.length) return 1;
  let hit = 0;
  for (const x of g) if (B.has(x)) hit++;
  return hit / g.length;
}

/* 合法出处 = answer ∪ 追问文本（question/why/skeleton）。
   追问文本里的数字来自对用户简历的分析，写进 bullet 不算编造（R11 口径：本次简历+本轮补充）；
   只以 answer 为出处会在真实样本上误报——2026-12-08 由现场样本 p8_real（「10+ 客户」出自问题）修正。 */
function provenanceSource(c) {
  var p = c.probe || {};
  return (c.answer || '') + ' ' + (p.question || '') + ' ' + (p.why || '') + ' ' + (p.bullet || '');
}

/* ---------------- 单条判定：产出违规码集合 ---------------- */
function detect(c) {
  const codes = new Set();
  const orphan = findFabricated(c.bullet, provenanceSource(c));
  if (orphan.length) codes.add('FABRICATED_NUMBER');
  if (findBarePercent(c.bullet)) codes.add('BARE_PERCENT');
  /* 空答时的无出处数字 = 骨架兜底被污染 */
  if (!(c.answer || '').trim() && orphan.length) codes.add('EMPTY_LEAK');
  if (findFormat(c.bullet).length) codes.add('FORMAT');
  return codes;
}

function sameSet(detected, expect) {
  const e = new Set(expect);
  if (detected.size !== e.size) return false;
  for (const x of e) if (!detected.has(x)) return false;
  return true;
}

/* ---------------- live 取证模式 ----------------
   读 logs/bullet-last.jsonl（真实调用落盘），对每条 (probe, answer, bullet)
   跑同一套 detect()，只报告现场命中了哪些违规码——不与 golden 比对、不作 pass/fail。
   用途：把 badcase #14/#15 从「待实锤」变成可回放样本；攒够真实样本再补进 golden。 */
if (LIVE) {
  if (!fs.existsSync(LOG_FILE)) {
    console.error('没有 logs/bullet-last.jsonl——先启动服务并跑一次第 5 步生成 bullet（需 deepseek 模式）。');
    process.exit(2);
  }
  const recs = fs.readFileSync(LOG_FILE, 'utf8').split(/\r?\n/).filter((l) => l.trim());
  let flagged = 0, counted = 0;
  const byTag = {};   // promptTag+model → {n, drift}
  recs.forEach((l, i) => {
    let r; try { r = JSON.parse(l); } catch (e) { console.log('#' + i + '  跳过（非法行）'); return; }
    if (!r.ok || !r.bullet) return;   // 失败/兜底记录不计入内容判定
    counted++;
    // 落盘 schema：{probeId, question, why, skeleton, answer, bullet, promptTag, model}
    const det = [...detect({ bullet: r.bullet, answer: r.answer,
      probe: { question: r.question, why: r.why, bullet: r.skeleton } })];
    if (det.length) console.log('现场违规  ' + (r.probeId || '#' + i) + '  [' + det.join(',') + ']  ' + r.bullet);
    flagged += det.length ? 1 : 0;
    // 疑似答非所问（启发式，只报告不拦截）：bullet 内容词对 question+why+answer 的覆盖率
    const cov = coverage(r.bullet, (r.question || '') + (r.why || '') + (r.answer || ''));
    const key = (r.promptTag || '未标版本') + ' · ' + (r.model || '?');
    byTag[key] = byTag[key] || { n: 0, drift: 0, viol: 0 };
    byTag[key].n++;
    if (det.length) byTag[key].viol++;
    if (cov < 0.10) { byTag[key].drift++; console.log('疑似跑偏  ' + (r.probeId || '#' + i) + '  覆盖率' + cov.toFixed(2) + '  ' + r.bullet); }
  });
  console.log('\n按 prompt 版本归因：');
  Object.keys(byTag).forEach(k => {
    const g = byTag[k];
    console.log('  ' + k + ' → ' + g.n + ' 条｜疑似跑偏 ' + g.drift + '（' + Math.round(g.drift / g.n * 100) + '%）｜数字/格式违规 ' + g.viol);
  });
  console.log('共 ' + recs.length + ' 条落盘，判定 ' + counted + ' 条。攒够真实样本后可补进 golden.jsonl。');
  process.exit(0);
}

/* ---------------- 主流程（机判轨 golden 回归） ---------------- */
const lines = fs.readFileSync(FILE, 'utf8').split(/\r?\n/).filter((l) => l.trim());
let failed = 0, passed = 0;
for (const line of lines) {
  let c;
  try { c = JSON.parse(line); }
  catch (e) { failed++; console.error('FAIL  <非法 JSON 行> → ' + e.message); continue; }
  const det = detect(c);
  const ok = sameSet(det, c.expect || []);
  const detArr = [...det].sort().join(',') || '（无违规）';
  if (ok) { passed++; console.log('PASS  ' + c.id + '  [' + detArr + ']'); }
  else {
    failed++;
    console.error('FAIL  ' + c.id + '  期望=[' + (c.expect || []).join(',') + '] 实判=[' + detArr + ']');
  }
  if (VERBOSE && ok) {
    const fb = findFabricated(c.bullet, provenanceSource(c));
    if (fb.length) console.log('        无出处数字: ' + fb.join(', '));
  }
}
console.log('\n' + (failed ? failed + ' / ' + (passed + failed) + ' 项失败' : '全部通过（' + passed + ' 项）'));
process.exit(failed ? 1 : 0);
