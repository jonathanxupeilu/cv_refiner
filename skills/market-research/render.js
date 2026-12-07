/* ============================================================
   skills/market-research/render.js
   市场分析报告 JSON → 独立单文件 HTML（无外部依赖，可离线打开 / 直接打印）
   服务端在 GET /report/:id 时调用；也可 node 直接跑出静态文件。
   ============================================================ */
'use strict';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function arr(x) { return Array.isArray(x) ? x : []; }
function txt(x) { return String(x == null ? '' : x).trim(); }

function confTone(c) { return c === '高' ? 'ok' : (c === '低' ? 'warn' : 'mid'); }

function render(report, opts) {
  opts = opts || {};
  var r = report || {};
  var meta = r.meta || {};
  var snap = r.snapshot || {};
  var market = r.market || {};
  var customers = r.customers || {};
  var role = r.role || {};
  var company = txt(meta.company) || txt(opts.company) || '目标公司';
  var position = txt(meta.position) || txt(opts.position) || '';
  var generatedAt = txt(opts.generatedAt);

  var summaryHtml = arr(r.summary).map(function (x, i) {
    return '<li class="sum-item"><span class="sum-n">' + String(i + 1).padStart(2, '0') + '</span>' +
      '<div><div class="sum-p">' + esc(x.point) + '</div><div class="sum-w">' + esc(x.why) + '</div></div></li>';
  }).join('');

  var bizHtml = arr(snap.business).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');

  var sizeHtml = arr(market.size).map(function (s) {
    return '<div class="size-card"><div class="size-tier">' + esc(s.tier) + '</div>' +
      '<div class="size-val">' + esc(s.value || '未核实') + '</div>' +
      '<div class="size-basis">' + esc(s.basis) + '</div></div>';
  }).join('');

  function list(items, cls) {
    var l = arr(items).filter(function (x) { return txt(x); });
    if (!l.length) return '<p class="muted">未提供</p>';
    return '<ul class="' + (cls || 'plain') + '">' + l.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
  }

  var compHtml = arr(r.competitors).length
    ? '<div class="tbl-wrap"><table><thead><tr><th>对手</th><th>定位与客群</th><th>强在哪</th><th>留下的空档</th></tr></thead><tbody>' +
      arr(r.competitors).map(function (c) {
        return '<tr><td class="c-name">' + esc(c.name) + '</td><td>' + esc(c.position) + '</td>' +
          '<td>' + esc(c.edge) + '</td><td class="c-gap">' + esc(c.gap) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
    : '<p class="muted">未提供</p>';

  var movesHtml = arr(r.moves).length
    ? '<div class="moves">' + arr(r.moves).map(function (m) {
        return '<div class="move"><div class="move-hd"><span class="move-when">' + esc(m.when || '—') + '</span>' +
          '<span class="pill ' + confTone(m.confidence) + '">置信度 ' + esc(m.confidence || '未标') + '</span></div>' +
          '<div class="move-what">' + esc(m.what) + '</div>' +
          '<div class="move-sig">' + esc(m.signal) + '</div></div>';
      }).join('') + '</div>'
    : '<p class="muted">没有足够可靠的近期动态。投递前到官网 / 发布会 / 财报电话会自行核对。</p>';

  var talkHtml = arr(r.talkingPoints).map(function (t, i) {
    return '<div class="talk"><div class="talk-n">' + String(i + 1).padStart(2, '0') + '</div>' +
      '<div class="talk-p">' + esc(t.point) + '</div>' +
      '<div class="talk-h">怎么接：' + esc(t.hook) + '</div></div>';
  }).join('');

  var gapsHtml = arr(r.gaps).length
    ? '<div class="tbl-wrap"><table><thead><tr><th>必须核实</th><th>去哪核实</th></tr></thead><tbody>' +
      arr(r.gaps).map(function (g) {
        return '<tr><td>' + esc(g.item) + '</td><td class="c-how">' + esc(g.how) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
    : '<p class="muted">未提供</p>';

  var kpiHtml = arr(role.kpi).map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('');
  var angleHtml = arr(role.interviewAngles).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');

  return '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(company) + ' · 公司与市场理解</title>' +
    '<meta name="generator" content="resume-expert / market-research skill">' +
    '<style>' + CSS + '</style></head><body>' +
    '<div class="bg"></div>' +
    '<header class="top"><div class="wrap top-in">' +
      '<div class="brand"><i></i><b>' + esc(company) + '</b><span>公司与市场理解</span></div>' +
      '<div class="top-r"><span class="pill ' + confTone(meta.confidence) + '">置信度 ' + esc(meta.confidence || '未标') + '</span>' +
      '<span class="pill">非实时 · 需核实</span></div>' +
    '</div></header>' +

    '<main class="wrap">' +
      '<section class="hero">' +
        '<div class="eyebrow"><span class="led"></span>MARKET BRIEF' + (position ? ' · ' + esc(position) : '') + '</div>' +
        '<h1>' + esc(company) + '</h1>' +
        '<p class="hero-sub">' + esc(snap.oneLine || '暂无一句话概览') + '</p>' +
        '<dl class="specs">' +
          '<div><dt>目标岗位</dt><dd>' + esc(position || '—') + '</dd></div>' +
          '<div><dt>发展阶段</dt><dd>' + esc(snap.stage || '未核实') + '</dd></div>' +
          '<div><dt>规模量级</dt><dd>' + esc(snap.scale || '未核实') + '</dd></div>' +
          '<div><dt>生成时间</dt><dd>' + esc(generatedAt || '—') + '</dd></div>' +
        '</dl>' +
        (meta.confidenceNote ? '<p class="conf-note">' + esc(meta.confidenceNote) + '</p>' : '') +
      '</section>' +

      (summaryHtml ? '<section class="sec"><div class="sec-hd"><h2>三句话判断</h2><span class="sec-note">先看这里，够用就往下读</span></div>' +
        '<ol class="sums">' + summaryHtml + '</ol></section>' : '') +

      '<section class="sec"><div class="sec-hd"><h2>公司快照</h2><span class="sec-note">01</span></div>' +
        '<div class="snap-grid">' +
          '<div class="snap-main">' + (bizHtml ? '<ul class="biz">' + bizHtml + '</ul>' : '<p class="muted">未提供</p>') + '</div>' +
          '<div class="snap-side"><div class="kv"><span>收入来源</span><p>' + esc(snap.monetization || '未核实') + '</p></div></div>' +
        '</div></section>' +

      '<section class="sec"><div class="sec-hd"><h2>市场与规模</h2><span class="sec-note">02</span></div>' +
        '<p class="lead">' + esc(market.definition || '未提供市场定义') + '</p>' +
        '<div class="sizes">' + sizeHtml + '</div>' +
        '<p class="growth"><span>增速判断</span>' + esc(market.growth || '未核实') + '</p>' +
        '<div class="grid2">' +
          '<div class="box"><h3>增长驱动</h3>' + list(market.drivers) + '</div>' +
          '<div class="box"><h3>行业阻力</h3>' + list(market.barriers) + '</div>' +
        '</div></section>' +

      '<section class="sec"><div class="sec-hd"><h2>竞争格局</h2><span class="sec-note">03</span></div>' + compHtml + '</section>' +

      '<section class="sec"><div class="sec-hd"><h2>客户与付费</h2><span class="sec-note">04</span></div>' +
        '<div class="grid2">' +
          '<div class="box"><h3>客户分层</h3>' + list(customers.segments) + '</div>' +
          '<div class="box"><h3>谁拍板</h3><p>' + esc(customers.buyer || '未核实') + '</p>' +
            '<h3 class="mt">决策链</h3><p>' + esc(customers.decision || '未核实') + '</p>' +
            '<h3 class="mt">付费意愿</h3><p>' + esc(customers.payWillingness || '未核实') + '</p></div>' +
        '</div></section>' +

      '<section class="sec"><div class="sec-hd"><h2>近期动态</h2><span class="sec-note">05 · 逐条标注置信度</span></div>' + movesHtml + '</section>' +

      '<section class="sec"><div class="sec-hd"><h2>这个岗位为什么存在</h2><span class="sec-note">06</span></div>' +
        '<div class="box"><p>' + esc(role.why || '未提供') + '</p>' +
        (role.team ? '<p class="muted mt">团队形态（推测）：' + esc(role.team) + '</p>' : '') +
        (kpiHtml ? '<div class="chips">' + kpiHtml + '</div>' : '') + '</div>' +
        (angleHtml ? '<div class="box mt"><h3>面试官最可能追问</h3><ol class="angles">' + angleHtml + '</ol></div>' : '') +
      '</section>' +

      (talkHtml ? '<section class="sec"><div class="sec-hd"><h2>面试可以抛的观点</h2><span class="sec-note">07</span></div>' +
        '<div class="talks">' + talkHtml + '</div></section>' : '') +

      '<section class="sec"><div class="sec-hd"><h2>核实清单</h2><span class="sec-note">08 · 投递前必做</span></div>' + gapsHtml + '</section>' +

      '<footer class="foot">' +
        '<p><strong>本报告由 AI 生成</strong>，基于模型已有知识 + 目标 JD 推演，<b>不是实时数据</b>，也不构成投资建议。</p>' +
        '<p>' + esc(meta.knowledgeCutoff || '模型训练数据，非实时，投递前需自行核对') + '。' +
        '所有数字类判断在对外使用前，请按「核实清单」逐项确认。</p>' +
        (generatedAt ? '<p class="muted">生成于 ' + esc(generatedAt) + (opts.model ? ' · ' + esc(opts.model) : '') + '</p>' : '') +
      '</footer>' +
    '</main></body></html>';
}

var CSS = [
  ':root{--bg:#07080b;--ink:#e9eef7;--body:#c8d2e0;--dim:#94a0b3;--mute:#5f6b7d;',
  '--line:rgba(255,255,255,.08);--line2:rgba(255,255,255,.16);--acc:#3ee0b8;--acc2:#6b9bff;--warm:#f2c46b;',
  '--red:#ff7a7a;--panel:linear-gradient(180deg,rgba(255,255,255,.035),rgba(255,255,255,.006))}',
  '*{box-sizing:border-box}',
  'body{margin:0;background:var(--bg);color:var(--body);font:400 15px/1.85 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;-webkit-font-smoothing:antialiased}',
  '.bg{position:fixed;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(900px 520px at 18% -12%,rgba(62,224,184,.13),transparent 62%),radial-gradient(760px 480px at 88% 4%,rgba(107,155,255,.10),transparent 64%)}',
  '.wrap{max-width:1040px;margin:0 auto;padding:0 28px}',
  '.top{position:sticky;top:0;z-index:30;border-bottom:1px solid var(--line);background:rgba(7,8,11,.78);backdrop-filter:blur(14px)}',
  '.top-in{display:flex;align-items:center;justify-content:space-between;gap:20px;height:52px}',
  '.brand{display:flex;align-items:center;gap:9px;font-size:12.5px;color:var(--mute);letter-spacing:.06em;white-space:nowrap;overflow:hidden}',
  '.brand b{color:var(--ink);font-weight:600;letter-spacing:0}',
  '.brand i{width:5px;height:5px;border-radius:50%;background:var(--acc);box-shadow:0 0 10px var(--acc);flex:none}',
  '.top-r{display:flex;gap:6px;flex:none}',
  '.pill{font-size:11px;padding:3px 9px;border-radius:999px;border:1px solid var(--line2);color:var(--dim);white-space:nowrap}',
  '.pill.ok{color:var(--acc);border-color:rgba(62,224,184,.35)}',
  '.pill.mid{color:var(--warm);border-color:rgba(242,196,107,.35)}',
  '.pill.warn{color:var(--red);border-color:rgba(255,122,122,.35)}',
  '.hero{padding:64px 0 6px}',
  '.eyebrow{display:flex;align-items:center;gap:9px;margin-bottom:20px;font:400 11px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.2em;color:var(--acc);text-transform:uppercase}',
  '.led{width:6px;height:6px;border-radius:50%;background:var(--acc);box-shadow:0 0 12px var(--acc)}',
  'h1{margin:0;color:var(--ink);font:600 clamp(34px,5.4vw,60px)/1.06 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;letter-spacing:-.03em}',
  '.hero-sub{margin:16px 0 0;font-size:16px;color:var(--dim);max-width:760px}',
  '.specs{display:grid;grid-template-columns:repeat(4,1fr);gap:0;margin:34px 0 0}',
  '.specs div{padding:9px 14px 9px 0;border-top:1px solid var(--line)}',
  '.specs dt{font:400 10.5px/1.6 ui-monospace,Menlo,monospace;letter-spacing:.12em;color:var(--mute);margin:0}',
  '.specs dd{margin:2px 0 0;font-size:13px;color:var(--ink)}',
  '.conf-note{margin:14px 0 0;font-size:12.5px;color:var(--mute)}',
  '.sec{margin:72px 0 0}',
  '.sec-hd{display:flex;align-items:baseline;gap:14px;margin-bottom:20px}',
  '.sec-hd h2{margin:0;color:var(--ink);font-size:19px;font-weight:650;letter-spacing:-.01em}',
  '.sec-note{margin-left:auto;font:400 11px/1 ui-monospace,Menlo,monospace;color:var(--mute);letter-spacing:.1em}',
  '.sums{list-style:none;margin:0;padding:0;display:grid;gap:10px}',
  '.sum-item{display:flex;gap:16px;padding:18px 20px;border:1px solid var(--line);border-radius:14px;background:var(--panel)}',
  '.sum-n{font:600 11px/1 ui-monospace,Menlo,monospace;color:var(--acc);padding-top:4px}',
  '.sum-p{color:var(--ink);font-weight:600;font-size:15px}',
  '.sum-w{margin-top:5px;font-size:13.5px;color:var(--dim)}',
  '.snap-grid{display:grid;grid-template-columns:1.5fr 1fr;gap:14px}',
  '.snap-main,.snap-side,.box{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:20px 22px}',
  '.biz{margin:0;padding-left:18px}.biz li{margin:7px 0}',
  '.kv span{display:block;font:400 10.5px/1.6 ui-monospace,Menlo,monospace;letter-spacing:.12em;color:var(--mute)}',
  '.kv p{margin:4px 0 0;color:var(--ink)}',
  '.lead{margin:0 0 16px;color:var(--body)}',
  '.sizes{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}',
  '.size-card{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:18px}',
  '.size-tier{font:600 10.5px/1 ui-monospace,Menlo,monospace;letter-spacing:.16em;color:var(--acc2)}',
  '.size-val{margin:8px 0 6px;color:var(--ink);font-size:17px;font-weight:650}',
  '.size-basis{font-size:12.5px;color:var(--mute)}',
  '.growth{margin:14px 0 18px;font-size:13.5px;color:var(--dim)}',
  '.growth span{color:var(--warm);margin-right:10px;font-size:12px}',
  '.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}',
  '.box h3{margin:0 0 8px;color:var(--ink);font-size:13px;font-weight:650}',
  '.box h3.mt{margin-top:16px}',
  '.plain{margin:0;padding-left:18px}.plain li{margin:5px 0;font-size:13.5px}',
  '.box p{margin:0;font-size:13.5px}',
  '.mt{margin-top:12px}',
  '.tbl-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:14px}',
  'table{width:100%;border-collapse:collapse;font-size:13.5px;min-width:640px}',
  'th{text-align:left;padding:11px 14px;color:var(--mute);font-weight:500;font-size:11.5px;letter-spacing:.06em;border-bottom:1px solid var(--line2);white-space:nowrap}',
  'td{padding:12px 14px;border-bottom:1px solid var(--line);vertical-align:top;color:var(--body)}',
  'tbody tr:last-child td{border-bottom:none}',
  '.c-name{color:var(--ink);font-weight:600;white-space:nowrap}',
  '.c-gap{color:var(--acc)}',
  '.c-how{color:var(--dim);font-size:12.5px}',
  '.moves{display:grid;gap:10px}',
  '.move{border-left:2px solid var(--line2);padding:2px 0 2px 18px}',
  '.move-hd{display:flex;align-items:center;gap:10px;margin-bottom:4px}',
  '.move-when{font:500 11.5px/1 ui-monospace,Menlo,monospace;color:var(--acc)}',
  '.move-what{color:var(--ink);font-size:14px}',
  '.move-sig{margin-top:3px;font-size:12.5px;color:var(--dim)}',
  '.chips{display:flex;flex-wrap:wrap;gap:7px;margin-top:14px}',
  '.chip{font-size:12px;padding:4px 10px;border-radius:999px;border:1px solid var(--line2);color:var(--body)}',
  '.angles{margin:0;padding-left:18px}.angles li{margin:6px 0;font-size:13.5px}',
  '.talks{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
  '.talk{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:18px 20px}',
  '.talk-n{font:600 10.5px/1 ui-monospace,Menlo,monospace;color:var(--acc);letter-spacing:.14em}',
  '.talk-p{margin:9px 0 6px;color:var(--ink);font-size:14px;font-weight:600}',
  '.talk-h{font-size:12.5px;color:var(--dim)}',
  '.muted{color:var(--mute);font-size:13px}',
  '.foot{margin:80px 0 0;padding:22px 0 60px;border-top:1px solid var(--line);font-size:12.5px;color:var(--mute)}',
  '.foot p{margin:5px 0}.foot strong{color:var(--dim)}',
  '@media(max-width:820px){.specs{grid-template-columns:1fr 1fr}.snap-grid,.grid2,.talks,.sizes{grid-template-columns:1fr}}',
  '@media print{:root{--bg:#fff;--ink:#111;--body:#222;--dim:#444;--mute:#666;--line:#ddd;--line2:#ccc;--acc:#0a7;--acc2:#15a;--warm:#a60;--panel:none}',
  '.bg,.top{display:none}body{background:#fff;font-size:11pt}.hero{padding-top:0}.sec{margin-top:26px;break-inside:avoid}',
  '.sum-item,.box,.size-card,.talk{border-color:#ddd}table{min-width:0}}'
].join('\n');

module.exports = { render: render, escape: esc };
