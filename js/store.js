/* ============================================================
   store.js · 极简状态容器
   - 全局单一 state；update(mutator, shouldRender)
   - shouldRender=false 用于输入场景：只写 state 不重渲染，避免输入框失焦
   ============================================================ */
(function (RE) {
  'use strict';

  var listeners = [];

  var state = {
    currentStep: 1,
    analyzing: false,
    analyzePhase: 0,
    analyzed: false,
    analysis: null,
    /* 市场分析 Skill 的运行态：随每次分析自动跑一次，结果是简历第 3 个固定链接的来源 */
    market: { status: 'idle', company: '', id: '', url: '', report: null, code: '', message: '', hint: '' },
    materials: blankMaterials(),
    sampleLoaded: false,
    answers: {},     // probeId -> 用户回答
    bullets: {},     // probeId -> 生成的 bullet（可编辑）
    bulletSrc: {},   // probeId -> 来源：model / skeleton / local / edited（badcase #16/#17：兜底不得冒充模型产出）
    resumeOverrides: {}, // style -> 用户在导出预览中保存的编辑版简历文本
    style: 'balanced',
    exportKind: 'resume',
    dialog: null,
    visited: { 1: true },
    /* 由 /api/health 回读，UI 明示当前 provider；降级原因可归因 */
    runtime: null,
    lastFallback: null,
    bulletBusy: false,
    /* 模型失败时不再静默用示例数据冒充用户结果；demoMode 只在用户主动选择时开启 */
    analyzeError: null,
    demoMode: false
  };

  function blankMaterials() {
    return {
      city: '上海',   // 期望工作城市：唯一真源，默认上海；模型不得从 JD/公司总部推断
      position: '', company: '', companyType: '', stage: '',
      highlight: '', jd: '', resume: '', extra: '',
      reportUrl: '', // 报告永久托管地址（可选覆盖；留空则用自动生成的市场分析报告链接）
      jdImages: []    // JD 截图预览数组（dataURL，最多 3 张，仅展示用，不参与分析）
    };
  }

  function defaultMarket() {
    return { status: 'idle', company: '', id: '', url: '', report: null, code: '', message: '', hint: '' };
  }

  /* ---------------- 会话持久化（localStorage 快照） ----------------
     动机：全部状态原本只活在内存里，前端渲染/导出修个 bug 一刷新，
     JD、追问回答、bullet、保存的编辑版全丢，整轮重填。现在每次
     state 变更防抖落盘，启动首渲染前由 RE.store.restore() 恢复。

     纪律（对着项目既有踩坑来的）：
     - 白名单持久化：弹窗、分析中/生成中忙标记等易失态不落盘；
     - JD 截图 dataURL（最多 3 张、MB 级）不落盘，刷新后需重传；
     - 契约版本对不上时只保留资料层，旧分析结果显式丢弃——
       绝不让旧契约结果冒充新输出（对应「不得用 mock 冒充」教训）；
     - startAnalyze / setAnalyzeError 清 overrides 与 market 的现有逻辑
       不动：落盘只是 state 的镜像，纪律自然保持同步；
     - 存储配额超限时降级为只存资料层，宁可丢分析结果也保住手填内容。 */
  var SAVE_KEY = 're.session.v1';
  var SESSION_SCHEMA = 'resume-expert/v2';   // 与 ai.js analyze 请求的 schema 字段同值；契约升级时两处一起改
  var SAVE_DEBOUNCE_MS = 300;
  var saveTimer = null;

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  /* 顶层 8 字段结构齐全才算一份可用分析（对照 analyze.schema.json；
     只挡「旧结构/半截快照」，字段合法性仍由服务端 validateAnalysis 负责） */
  function isValidAnalysis(a) {
    return isObj(a) && isObj(a.meta) && isObj(a.resumeBase) && isObj(a.jdParse) &&
      isObj(a.diagnosis) && isObj(a.matching) && Array.isArray(a.probes) && Array.isArray(a.rewrite);
  }

  /* 有真实用户内容才算值得恢复的会话，避免空白快照弹提示 */
  function hasContent(o) {
    if (o.analyzed && isValidAnalysis(o.analysis)) return true;
    if (Object.keys(o.answers || {}).length || Object.keys(o.bullets || {}).length) return true;
    var m = o.materials || {};
    return ['jd', 'resume', 'company', 'position', 'extra', 'highlight', 'reportUrl'].some(function (k) {
      return String(m[k] == null ? '' : m[k]).trim();
    });
  }

  function snapshot() {
    var m = Object.assign({}, state.materials);
    delete m.jdImages;   // 截图过大，不占存储配额
    return {
      schema: SESSION_SCHEMA,
      savedAt: Date.now(),
      currentStep: state.currentStep,
      analyzed: state.analyzed,
      analysis: state.analysis,
      market: state.market,
      materials: m,
      sampleLoaded: state.sampleLoaded,
      answers: state.answers,
      bullets: state.bullets,
      bulletSrc: state.bulletSrc,
      resumeOverrides: state.resumeOverrides,
      style: state.style,
      exportKind: state.exportKind,
      visited: state.visited,
      demoMode: state.demoMode
    };
  }

  function write(snap) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(snap)); return; } catch (e) { /* 配额超限：走降级 */ }
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        schema: snap.schema, savedAt: snap.savedAt, materials: snap.materials,
        answers: snap.answers, bullets: snap.bullets, style: snap.style
      }));
    } catch (e2) {
      if (window.console && console.warn) console.warn('[session] 会话落盘失败，本次刷新后将无法恢复：', e2);
    }
  }

  /* 特性探测：只有浏览器 localStorage 真能写才启用持久化。
     Node 侧测试沙箱（check-market.js 只给 window.RE）里 localStorage/setTimeout 缺席，
     若不在这里短路，update() 会抛错、整个 RE.store 挂不起来（2026-12-08 曾因此崩掉 test:market）。 */
  var PERSIST_OK = false;
  try {
    PERSIST_OK = (typeof localStorage !== 'undefined' && !!localStorage &&
                  typeof localStorage.setItem === 'function' &&
                  typeof localStorage.getItem === 'function' &&
                  typeof setTimeout === 'function');
  } catch (e) { PERSIST_OK = false; }

  function saveNow() {
    if (!PERSIST_OK) return;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    try { write(snapshot()); } catch (e) { /* 序列化异常不阻断当前会话 */ }
  }

  function scheduleSave() {
    if (!PERSIST_OK) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, SAVE_DEBOUNCE_MS);
  }

  /* 防抖窗口内页面被关掉也要落盘，否则丢最后 300ms 的输入 */
  if (PERSIST_OK) {
    if (window && typeof window.addEventListener === 'function') {
      window.addEventListener('beforeunload', saveNow);
    }
    if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') saveNow();
      });
    }
  }

  RE.store = {
    state: state,

    subscribe: function (fn) { listeners.push(fn); },

    notify: function () { listeners.forEach(function (fn) { fn(state); }); },

    /* mutator 直接修改 state；默认触发渲染；任何变更都防抖落盘（含 shouldRender=false 的输入场景） */
    update: function (mutator, shouldRender) {
      mutator(state);
      scheduleSave();
      if (shouldRender !== false) RE.store.notify();
    },

    /* 启动首渲染前调用。返回 null = 没有值得恢复的会话；
       否则 { step, hadResults, degraded, savedAt }，供上层提示用户恢复了什么。 */
    restore: function () {
      var raw = null;
      try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { return null; }
      if (!raw) return null;

      var snap;
      try { snap = JSON.parse(raw); } catch (e) {
        try { localStorage.removeItem(SAVE_KEY); } catch (e2) {}   // 半截/损坏快照：清掉重录
        return null;
      }
      if (!isObj(snap) || !hasContent(snap)) return null;

      /* 版本与结构都对，分析结果才可用；否则只保资料层 */
      var hadResults = !!snap.analyzed && snap.schema === SESSION_SCHEMA && isValidAnalysis(snap.analysis);
      var degraded = !!snap.analyzed && !hadResults;

      state.materials = Object.assign(blankMaterials(), isObj(snap.materials) ? snap.materials : {}, { jdImages: [] });
      state.style = snap.style || state.style;
      state.exportKind = snap.exportKind || state.exportKind;
      state.sampleLoaded = !!snap.sampleLoaded;
      /* 手填内容跨版本也保：重新分析后 probe id 若对上，旧回答直接可用；对不上也不显示 */
      state.answers = isObj(snap.answers) ? snap.answers : {};
      state.bullets = isObj(snap.bullets) ? snap.bullets : {};
      state.bulletSrc = isObj(snap.bulletSrc) ? snap.bulletSrc : {};
      state.resumeOverrides = isObj(snap.resumeOverrides) ? snap.resumeOverrides : {};

      if (hadResults) {
        state.analyzed = true;
        state.analysis = snap.analysis;
        state.market = isObj(snap.market) ? snap.market : defaultMarket();
        state.visited = Object.assign({ 1: true }, isObj(snap.visited) ? snap.visited : {});
        state.demoMode = !!snap.demoMode;
        var step = Math.round(Number(snap.currentStep));
        state.currentStep = (step >= 1 && step <= 8) ? step : 1;
      } else {
        state.currentStep = 1;
        state.visited = { 1: true };
        state.analyzed = false;
        state.analysis = null;
        state.demoMode = false;
        state.market = defaultMarket();
      }
      state.analyzeError = null;
      saveNow();   // 立刻写回规范化后的快照（旧版本结果就此从盘上清掉）
      return { step: state.currentStep, hadResults: hadResults, degraded: degraded, savedAt: snap.savedAt || 0 };
    },

    /* 显式清掉盘上会话（验收/排错出口）；内存态不动，下一次变更会重新落盘 */
    clearSaved: function () {
      try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    },

    go: function (step) {
      RE.store.update(function (s) {
        s.currentStep = step;
        s.visited[step] = true;
        s.dialog = null;
      });
    },

    loadSample: function () {
      RE.store.update(function (s) {
        s.materials = Object.assign({}, RE.sample);
        s.sampleLoaded = true;
        s.answers = {};
        s.bullets = {};
        s.bulletSrc = {};
        s.resumeOverrides = {};
      });
    },

    clearMaterials: function () {
      RE.store.update(function (s) {
        s.materials = blankMaterials();
        s.sampleLoaded = false;
      });
    },

    /* 输入专用：不渲染 */
    setMaterial: function (key, value) {
      RE.store.update(function (s) { s.materials[key] = value; }, false);
    },

    /* 市场分析状态：running / done / skipped / error；默认重渲染（面板要跟着变）。
       整体替换而非合并：半截 patch 不会把上一家的 url / report 留下来。 */
    setMarket: function (patch, shouldRender) {
      RE.store.update(function (s) {
        s.market = Object.assign(defaultMarket(), patch || {});
      }, shouldRender);
    },

    setAnswer: function (id, value) {
      RE.store.update(function (s) {
        s.answers[id] = value;
        if (s.bullets[id] != null) delete s.bullets[id]; // 回答变更后旧 bullet 失效
        if (s.bulletSrc[id] != null) delete s.bulletSrc[id];
      }, false);
    },

    /* 用户手改 bullet 文本：来源即变为「手动编辑」，不再声称是模型/骨架原样 */
    setBulletText: function (id, value) {
      RE.store.update(function (s) { s.bullets[id] = value; s.bulletSrc[id] = 'edited'; }, false);
    },

    setRuntime: function (rt) {
      RE.store.update(function (s) { s.runtime = rt; });
    },

    setFallback: function (info) {
      RE.store.update(function (s) { s.lastFallback = info; });
    },

    /* 异步：真实模型生成 bullet，失败由 ai.js 内部回退本地拼接 */
    generateBullet: function (id) {
      var s = RE.store.state;
      var probes = (s.analysis && s.analysis.probes) || RE.mock.probes;
      var probe = probes.filter(function (p) { return p.id === id; })[0];
      if (!probe) return Promise.resolve();
      return RE.ai.generateBullet(probe, s.answers[id], {
        position: s.analysis ? s.analysis.meta.position : s.materials.position,
        jd: s.materials.jd
      }).then(function (res) {
        RE.store.update(function (st) { st.bullets[id] = res.text; st.bulletSrc[id] = res.src; });
      });
    },

    /* 返回各来源计数，供上层汇总提示（模型/骨架/本地兜底各几条），兜底情况必须让用户看见 */
    generateAllBullets: function () {
      var s = RE.store.state;
      var probes = (s.analysis && s.analysis.probes) || [];
      RE.store.update(function (st) { st.bulletBusy = true; });
      return Promise.all(probes.map(function (p) {
        return RE.ai.generateBullet(p, s.answers[p.id], {
          position: s.analysis ? s.analysis.meta.position : s.materials.position,
          jd: s.materials.jd
        });
      })).then(function (list) {
        RE.store.update(function (st) {
          probes.forEach(function (p, i) { st.bullets[p.id] = list[i].text; st.bulletSrc[p.id] = list[i].src; });
          st.bulletBusy = false;
        });
        var count = { model: 0, skeleton: 0, local: 0 };
        list.forEach(function (r) { if (count[r.src] != null) count[r.src]++; });
        return count;
      }).catch(function () {
        RE.store.update(function (st) { st.bulletBusy = false; });
        return null;
      });
    },

    setStyle: function (key) { RE.store.update(function (s) { s.style = key; }); },

    setExportKind: function (kind) {
      RE.store.update(function (s) { s.exportKind = kind; }, false);
    },

    openDialog: function (cfg) { RE.store.update(function (s) { s.dialog = cfg; }); },
    /* 编辑导出预览：只写 state 不重渲染，避免 textarea 失焦；复制时取最新文本 */
    setDialogText: function (value) {
      RE.store.update(function (s) { if (s.dialog) s.dialog.text = value; }, false);
    },
    /* 保存编辑版简历：按风格隔离，后续复制 / PDF 导出优先使用；可清除回到结构化版本。
       val 为 {html, text}（所见即所得编辑快照）；传纯字符串按旧口径存成 {text, html:''}。 */
    saveResumeOverride: function (val) {
      var v = (typeof val === 'string') ? { text: val, html: '' }
        : { text: String((val && val.text) || ''), html: String((val && val.html) || '') };
      RE.store.update(function (s) {
        s.resumeOverrides = Object.assign({}, s.resumeOverrides);
        s.resumeOverrides[s.style] = v;
      });
    },
    clearResumeOverride: function () {
      RE.store.update(function (s) {
        s.resumeOverrides = Object.assign({}, s.resumeOverrides);
        delete s.resumeOverrides[s.style];
      });
    },
    closeDialog: function () { RE.store.update(function (s) { s.dialog = null; }); },

    /* 真实模型失败：保留错误，不生成 analysis，绝不塞示例数据冒充结果 */
    setAnalyzeError: function (err) {
      RE.store.update(function (s) {
        s.analyzing = false;
        s.analyzed = false;
        s.analysis = null;
        s.demoMode = false;
        s.resumeOverrides = {};
        s.analyzeError = err;
        s.market = defaultMarket();
        s.currentStep = 1;
        s.visited = { 1: true };
      });
    },

    /* 用户主动选择才载入离线示例，且全步骤打来源横幅 */
    loadDemo: function () {
      RE.store.update(function (s) {
        s.analysis = RE.ai.buildMockAnalysis(s.materials);
        s.analysis.meta.provider = 'local-mock-demo';
        s.analyzed = true;
        s.analyzing = false;
        s.analyzeError = null;
        s.demoMode = true;
        s.market = defaultMarket();
        s.answers = {}; s.bullets = {}; s.bulletSrc = {}; s.resumeOverrides = {};
        s.visited = { 1: true };
        s.currentStep = 1;
      });
    },

    reset: function () {
      RE.store.update(function (s) {
        s.currentStep = 1; s.analyzed = false; s.analysis = null;
        s.analyzing = false; s.analyzePhase = 0;
        s.answers = {}; s.bullets = {}; s.bulletSrc = {}; s.resumeOverrides = {}; s.style = 'balanced';
        s.visited = { 1: true }; s.dialog = null;
        s.lastFallback = null; s.bulletBusy = false;
        s.analyzeError = null; s.demoMode = false;
        s.market = defaultMarket();
      });
    }
  };

})(window.RE = window.RE || {});
