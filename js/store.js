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

  RE.store = {
    state: state,

    subscribe: function (fn) { listeners.push(fn); },

    notify: function () { listeners.forEach(function (fn) { fn(state); }); },

    /* mutator 直接修改 state；默认触发渲染 */
    update: function (mutator, shouldRender) {
      mutator(state);
      if (shouldRender !== false) RE.store.notify();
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
        s.market = Object.assign({
          status: 'idle', company: '', id: '', url: '', report: null, code: '', message: '', hint: ''
        }, patch || {});
      }, shouldRender);
    },

    setAnswer: function (id, value) {
      RE.store.update(function (s) {
        s.answers[id] = value;
        if (s.bullets[id] != null) delete s.bullets[id]; // 回答变更后旧 bullet 失效
      }, false);
    },

    setBulletText: function (id, value) {
      RE.store.update(function (s) { s.bullets[id] = value; }, false);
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
      }).then(function (bullet) {
        RE.store.update(function (st) { st.bullets[id] = bullet; });
      });
    },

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
          probes.forEach(function (p, i) { st.bullets[p.id] = list[i]; });
          st.bulletBusy = false;
        });
      }).catch(function () {
        RE.store.update(function (st) { st.bulletBusy = false; });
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
    /* 保存编辑版简历：按风格隔离，后续复制 / PDF 导出优先使用；可清除回到结构化版本 */
    saveResumeOverride: function (text) {
      RE.store.update(function (s) {
        s.resumeOverrides = Object.assign({}, s.resumeOverrides);
        s.resumeOverrides[s.style] = text;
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
        s.market = { status: 'idle', company: '', id: '', url: '', report: null, code: '', message: '', hint: '' };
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
        s.market = { status: 'idle', company: '', id: '', url: '', report: null, code: '', message: '', hint: '' };
        s.answers = {}; s.bullets = {}; s.resumeOverrides = {};
        s.visited = { 1: true };
        s.currentStep = 1;
      });
    },

    reset: function () {
      RE.store.update(function (s) {
        s.currentStep = 1; s.analyzed = false; s.analysis = null;
        s.analyzing = false; s.analyzePhase = 0;
        s.answers = {}; s.bullets = {}; s.resumeOverrides = {}; s.style = 'balanced';
        s.visited = { 1: true }; s.dialog = null;
        s.lastFallback = null; s.bulletBusy = false;
        s.analyzeError = null; s.demoMode = false;
        s.market = { status: 'idle', company: '', id: '', url: '', report: null, code: '', message: '', hint: '' };
      });
    }
  };

})(window.RE = window.RE || {});
