/* ============================================================
   market.js · 市场分析 Skill 的前端调用层
   ------------------------------------------------------------
   服务端 skills/market-research/ 负责提示词、契约与 HTML 渲染；
   这里只做三件事：
     1. 把「公司名 + 岗位 + JD」发给 /api/market（经 RE.ai.apiFetch 带访问口令）
     2. 把结果写进 state.market，供第 2 步面板与简历链接读取
     3. 提供绝对化地址（简历 / PDF 里必须是完整 URL）与 HTML 下载

   失败不静默：mock 模式、模型报错、结构校验失败都保留 code/message，
   由面板原样展示。绝不在这里补一份假报告。
   ============================================================ */
(function (RE) {
  'use strict';

  var S = RE.store;

  /* 简历与 PDF 里必须是完整 URL；file:// 直开没有 origin，返回空 → 链接整行不渲染 */
  function abs(u) {
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    try {
      if (location.protocol === 'file:') return '';
      return String(location.origin || '') + u;
    } catch (e) { return ''; }
  }

  function blank(patch) {
    return Object.assign({
      status: 'idle', company: '', id: '', url: '', report: null,
      engine: '', sources: 0, industry: '', code: '', message: '', hint: ''
    }, patch || {});
  }

  function run(materials) {
    var m = materials || S.state.materials || {};
    var company = String(m.company || '').trim();
    if (!company) {
      S.setMarket(blank({
        status: 'skipped', code: 'NO_COMPANY',
        message: '未填写公司名称，未生成市场分析报告',
        hint: '回到第 1 步填写公司名称即可自动生成；也可手动填入已有报告链接。'
      }));
      return Promise.resolve(S.state.market);
    }

    /* 内置引擎要靠本服务自己的模型，mock 下不该发请求；Python 引擎自带一套密钥与检索能力，
       不受本服务 mock 影响，照常调用。 */
    if ((RE.runtime || {}).mode !== 'deepseek' && (RE.runtime || {}).marketEngine !== 'python') {
      S.setMarket(blank({
        status: 'skipped', company: company, code: 'MOCK_MODE',
        message: '当前是本地 mock 模式，市场分析报告需要真实模型',
        hint: '在 .env 配置 DEEPSEEK_API_KEY 后重启服务即可自动生成；mock 模式不会编造公司数据。'
      }));
      return Promise.resolve(S.state.market);
    }

    S.setMarket(blank({ status: 'running', company: company }));

    return RE.ai.apiFetch('/api/market', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company: company,
        position: String(m.position || ''),
        city: String(m.city || ''),
        jd: String(m.jd || '')
      })
    }).then(function (r) {
      return r.json().then(function (p) { return { ok: r.ok, status: r.status, p: p || {} }; })
        .catch(function () { return { ok: false, status: r.status, p: {} }; });
    }).then(function (res) {
      var p = res.p || {};
      if (!res.ok || !p.ok) {
        var code = p.code || ('HTTP_' + res.status);
        S.setMarket(blank({
          status: code === 'MOCK_MODE' ? 'skipped' : 'error',
          company: company, code: code,
          message: p.message || '市场分析报告生成失败',
          hint: p.hint || ''
        }));
        return S.state.market;
      }
      S.setMarket(blank({
        status: 'done', company: company, id: p.id || '', url: p.url || '',
        report: p.report || null,
        engine: p.engine || 'builtin',
        sources: p.sources || 0,
        industry: p.industry || ''
      }));
      return S.state.market;
    }).catch(function (err) {
      S.setMarket(blank({
        status: 'error', company: company, code: 'NETWORK',
        message: String((err && err.message) || err || '网络错误'),
        hint: '确认本地服务在运行（npm start），或稍后点「重新生成」。'
      }));
      return S.state.market;
    });
  }

  /* 下载单文件 HTML：报告链接指向本服务，容器重建会丢；存一份本地副本才能长期投递 */
  function download() {
    var st = S.state.market || {};
    var url = abs(st.url);
    if (!url) { RE.ui.toast('暂无可下载的报告', false); return; }
    var safe = String(st.company || '公司').replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 24) || '公司';
    RE.ui.toast('正在准备下载…');
    fetch(url)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (html) {
        var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = safe + '_市场分析报告.html';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          URL.revokeObjectURL(a.href);
          document.body.removeChild(a);
        }, 1200);
        RE.ui.toast('已下载，可作为永久附件投递');
      })
      .catch(function (err) { RE.ui.toast('下载失败：' + ((err && err.message) || err), false); });
  }

  RE.market = { abs: abs, run: run, download: download };
})(window.RE = window.RE || {});
