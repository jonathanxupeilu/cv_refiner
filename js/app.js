/* ============================================================
   app.js · 应用控制器
   布局渲染 / 流程导航 / 事件委托 / 分析编排 / 复制 Dialog
   ============================================================ */
(function (RE) {
  'use strict';

  var U = RE.ui, esc = U.esc, S = RE.store;

  RE.app = {};

  /* ---------------- 布局渲染 ---------------- */
  function renderApp(s) {
    var meta = RE.steps.meta[s.currentStep - 1];
    document.getElementById('app').innerHTML =
      '<div class="layout">' +
        topbar(s) +
        '<div class="body-row">' +
          sidebar(s) +
          '<main class="main"><div class="main-inner">' +
            stepHead(meta) +
            demoBanner(s) +
            RE.steps.renderBody(s.currentStep, s) +
            stepNav(s) +
          '</div></main>' +
        '</div>' +
      '</div>';
    U.renderDialog(s.dialog);
    /* 重渲染会重建编辑节点（如保存后刷新徽章），把缩放重新贴回去 */
    if (s.dialog && s.dialog.wysiwyg) applyWzoom();
  }

  /* 离线示例预览：所有分析步骤顶部统一打醒目来源横幅，避免被误当成用户自己的结果 */
  function demoBanner(s) {
    if (!s.demoMode || s.currentStep === 1) return '';
    return '<div class="callout warn" style="margin-bottom:20px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">' +
      '<div style="flex:1;min-width:260px"><strong>离线示例预览</strong>：当前展示的是示例用户「陈默」的 Demo 数据，' +
      '<b>不是你的简历分析结果</b>。请回到第 1 步重新点「开始分析」生成真实结果。</div>' +
      '<button class="btn xs" data-action="goto" data-step="1">返回输入材料</button>' +
    '</div>';
  }

  function topbar(s) {
    var dot = s.analyzed ? 'done' : 'idle';
    var text = s.analyzing ? 'Agent 分析中…' :
      (s.analyzed ? '分析完成 · 匹配度 ' + s.analysis.meta.score + ' / 100' :
        (s.sampleLoaded ? '示例数据已载入 · 等待分析' : '等待输入材料'));
    var rt = s.runtime || RE.runtime;
    var badge = s.demoMode
      ? '<span class="badge amber">离线示例 Demo</span>'
      : '<span class="badge ' + (rt.mode === 'deepseek' ? 'blue' : 'neutral') + '">' +
          esc(rt.providerLabel) + (rt.mode === 'deepseek' && rt.model ? ' · ' + esc(rt.model) : '') + '</span>';
    return '<header class="topbar">' +
      '<div class="topbar-left">' +
        '<div class="brand-mark">简</div>' +
        '<span class="brand-name">简历专家</span>' +
        '<span class="brand-tag">JD 定制简历优化 Agent</span>' +
      '</div>' +
      '<div class="topbar-right">' +
        badge +
        '<span class="status-dot ' + dot + '"></span><span class="status-text">' + esc(text) + '</span>' +
        (rt.healthOk ? '<button class="btn ghost xs" data-action="verify">验证连接</button>' : '') +
        (s.analyzed ? '<button class="btn ghost sm" data-action="reset">重新开始</button>' : '') +
      '</div>' +
    '</header>';
  }

  function sidebar(s) {
    var items = RE.steps.meta.map(function (m) {
      var active = s.currentStep === m.id;
      var done = s.analyzed && s.visited[m.id] && !active;
      var locked = !s.analyzed && m.id > 1;
      var cls = 'nav-item' + (active ? ' active' : '') + (done ? ' done' : '') + (locked ? ' locked' : '');
      return '<button class="' + cls + '" data-action="goto" data-step="' + m.id + '">' +
        '<span class="nav-num">' + (done ? '✓' : m.id) + '</span>' +
        '<span class="nav-text"><span class="nav-label">' + esc(m.title) + '</span>' +
        '<span class="nav-desc">' + esc(m.desc) + '</span></span>' +
      '</button>';
    }).join('');

    var card = s.analyzed ?
      '<div class="side-card">' +
        '<div class="sc-label">当前分析</div>' +
        '<div class="sc-value">' + esc(s.analysis.meta.position) + '</div>' +
        '<div class="sc-row"><span class="sc-label">匹配度评分</span>' +
          '<span class="sc-score">' + s.analysis.meta.score + '<small> / 100</small></span></div>' +
        '<div class="mt8">' + U.progress(s.analysis.meta.score) + '</div>' +
      '</div>' :
      '<div class="side-card">' +
        '<div class="sc-label">当前分析</div>' +
        '<div class="sc-value txt-3" style="font-weight:500">尚未开始</div>' +
        '<div class="card-hint mt8">载入示例数据并点击「开始分析」即可解锁全部流程。</div>' +
      '</div>';

    return '<aside class="sidebar">' +
      '<div class="side-head">' +
        '<div class="side-title">工作流程</div>' +
        '<div class="side-progress"><b>' + s.currentStep + '</b> / 8 · ' + esc(RE.steps.meta[s.currentStep - 1].title) + '</div>' +
      '</div>' +
      '<nav class="nav-list">' + items + '</nav>' +
      card +
    '</aside>';
  }

  function stepHead(m) {
    return '<div class="step-head">' +
      '<div class="step-kicker">' + esc(m.kicker) + '</div>' +
      '<h1 class="step-title">' + esc(m.head) + '</h1>' +
      '<p class="step-desc">' + esc(m.headDesc) + '</p>' +
    '</div>';
  }

  function stepNav(s) {
    var prev = s.currentStep > 1;
    var next = s.currentStep < 8;
    return '<div class="step-nav">' +
      '<div>' + (prev ? '<button class="btn" data-action="goto" data-step="' + (s.currentStep - 1) + '">← 上一步</button>' : '') + '</div>' +
      '<span class="sn-label">' + s.currentStep + ' / 8 · ' + esc(RE.steps.meta[s.currentStep - 1].title) + '</span>' +
      '<div>' + (next
        ? '<button class="btn primary" data-action="goto" data-step="' + (s.currentStep + 1) + '">下一步 →</button>'
        : '<button class="btn accent" data-action="copy" data-kind="resume">复制最终简历</button>') +
      '</div>' +
    '</div>';
  }

  /* ---------------- 分析编排 ---------------- */
  function startAnalyze() {
    var s = S.state;
    if (s.analyzing) return;
    if (!s.materials.jd.trim() || !s.materials.resume.trim()) {
      U.toast('请先填写目标 JD 与原始简历', false);
      return;
    }
    /* 公司名称是市场分析报告的输入：没它就不可能有「附在简历上的公司理解」 */
    if (!String(s.materials.company || '').trim()) {
      U.toast('请先填写公司名称（用于生成市场分析报告）', false);
      return;
    }
    var materials = Object.assign({}, s.materials);
    delete materials.jdImages;  // 截图预览只在前端展示，不参与分析
    /* 记录输入规模，失败时可证明「简历确实已提交」，不是输入丢失 */
    var inputEvidence = {
      jd: materials.jd.length, resume: materials.resume.length, extra: (materials.extra || '').length
    };
    S.update(function (st) {
      st.analyzing = true; st.analyzePhase = 0;
      /* 新分析即新交付：必须清掉上一轮保存的编辑版覆盖，否则会挡住新结果（回归根因） */
      st.lastFallback = null; st.analyzeError = null; st.demoMode = false;
      st.resumeOverrides = {};
      /* 上一轮的市场报告也必须清掉：否则新公司的简历会挂着旧公司的报告链接 */
      st.market = { status: 'idle', company: '', id: '', url: '', report: null, code: '', message: '', hint: '' };
    });

    var onProgress = function (i) { S.update(function (st) { st.analyzePhase = i; }); };

    /* 先回读服务端 provider，再决定走真实模型还是离线基线 */
    RE.ai.detect().then(function (rt) {
      S.setRuntime(rt);
      return RE.ai.createProvider().analyze(materials, onProgress);
    }).then(function (analysis) {
      S.update(function (st) {
        st.analysis = analysis;
        st.analyzed = true;
        st.analyzing = false;
        st.lastFallback = null;
        st.demoMode = false;
      });
      S.go(2);
      var label = (S.state.runtime && S.state.runtime.providerLabel) || '本地 mock';
      U.toast('分析完成 · ' + label + ' · 已解锁全部 8 个步骤');

      /* 顺带生成公司市场分析报告：与简历解耦，失败不拦流程（第 2 步面板会解释原因） */
      if (!RE.market || !RE.market.run) return null;
      try { return RE.market.run(materials); }
      catch (e) { return null; }
    }).then(function (mk) {
      if (!mk) return;
      if (mk.status === 'done') U.toast('公司市场分析报告已生成，并附到简历第 3 个链接');
      else if (mk.status === 'skipped') U.toast('市场分析未生成：' + (mk.message || '未填写公司名称'), false);
      else if (mk.status === 'error') U.toast('市场分析生成失败（' + (mk.code || 'ERROR') + '），简历正文不受影响', false);
    }).catch(function (err) {
      /* 关键：失败时绝不把示例数据冒充成用户简历的分析结果 */
      S.setAnalyzeError({
        code: err.code || 'UNKNOWN',
        message: err.message || '未知错误',
        hint: err.hint || '',
        input: inputEvidence
      });
      U.toast('模型调用失败（' + (err.code || 'UNKNOWN') + '），未生成分析结果', false);
    });
  }

  /* ---------------- PDF 导出 ---------------- */
  /* 零依赖方案：把当前风格的最终简历填入隐藏打印容器，window.print() 弹出打印对话框，
     用户选「另存为 PDF」即得交付文件。@media print 只显示 print-root（styles.css），
     且 @page margin:0 使浏览器页眉页脚（应用名 / URL）无渲染空间。 */

  /* 填充打印容器（按钮导出与浏览器菜单打印共用） */
  function fillPrintRoot() {
    var s = S.state;
    var el = document.getElementById('print-root');
    if (!el) return;
    if (!s.analyzed) {
      el.innerHTML = '<div class="print-tip">尚未生成简历。<br />请先在第 1–5 步完成 JD 录入与 AI 分析，再导出 PDF。</div>';
      return null;
    }
    var ov = RE.ai.normalizeResumeOverride((s.resumeOverrides || {})[s.style]);
    if (ov && ov.html) {
      /* 所见即所得编辑快照：本身就是 .rr-page 双栏版式，直接注入，样式与链接原样保留 */
      el.innerHTML = ov.html;
    } else if (ov && ov.text.trim()) {
      el.innerHTML = RE.steps.renderResumeTextToHtml(ov.text);   // 旧口径纯文本覆盖层，维持单栏纯文本打印
    } else {
      el.innerHTML = RE.steps.renderResumePrintable(s.analysis, s.style, s.bullets);
    }
    return fitToOnePage();
  }

  /* 单页兜底：内容多一两行时，整页按比例缩一点，避免「第二页只有一行」。
     .rr-page 用的是 min-height:297mm，内容一超就顶到第二页 —— 不裁字，只缩版。
     print-root 平时 display:none，量高度前要离屏展开。 */
  var A4_H_PX = 297 * 96 / 25.4;   /* 297mm 对应的 CSS 像素（96dpi） */
  var A4_W_PX = 210 * 96 / 25.4;   /* 210mm，编辑区「适应宽度」用 */
  var FIT_MIN = 0.85;              /* 缩放下限：8.35pt × 0.85 ≈ 7.1pt，再小就伤可读性 */

  /* ---------------- 所见即所得编辑区的缩放 ----------------
     默认按弹窗可用宽度贴合（宽屏即 100% 真实字号，可读优先；放不下才缩）。
     用户点 −/＋/100%/整页 后记住选择（localStorage），下次打开沿用。
     zoom 是内联样式，不进 .rr-page 的 innerHTML —— 保存的快照始终 1:1。 */
  var WZOOM_KEY = 're.wysiwyg.zoom';
  var wzoom = 0;

  function fitWidthZoom() {
    var wrap = document.querySelector('.dlg-wysiwyg-wrap');
    var avail = wrap ? wrap.clientWidth - 24 : 0;   /* 减掉 wrap 内边距 */
    return avail > 0 ? Math.min(1, avail / A4_W_PX) : 1;
  }

  function fitHeightZoom() {
    var wrap = document.querySelector('.dlg-wysiwyg-wrap');
    var avail = wrap ? wrap.clientHeight - 24 : 0;
    return avail > 0 ? Math.max(0.5, Math.min(1, avail / A4_H_PX)) : 0.62;
  }

  function applyWzoom(force) {
    var root = document.getElementById('export-edit-root');
    if (!root) return;
    var z = force, auto = !force;
    if (auto) {
      try { z = Number(localStorage.getItem(WZOOM_KEY)); } catch (e) { z = 0; }
      if (!(z >= 0.5 && z <= 2)) z = fitWidthZoom();
    }
    wzoom = Math.min(2, Math.max(0.5, Math.round(z * 100) / 100));
    root.style.zoom = wzoom;
    var lab = document.getElementById('wzoom-label');
    if (lab) lab.textContent = Math.round(wzoom * 100) + '%';
    if (!auto) { try { localStorage.setItem(WZOOM_KEY, String(wzoom)); } catch (e) {} }
  }

  function fitToOnePage() {
    var root = document.getElementById('print-root');
    var page = root && root.querySelector('.rr-page');
    if (!page) return null;                    /* 单栏文本版不参与缩放 */
    var prevStyle = root.getAttribute('style');
    root.setAttribute('style', 'display:block;position:absolute;left:-20000px;top:0;width:210mm;');
    page.style.zoom = '';
    page.style.minHeight = '0';
    var natural = page.scrollHeight;            /* 内容的自然高度 */
    page.style.minHeight = '';
    var zoom = 1, overflow = false;
    if (natural > A4_H_PX + 1) {
      zoom = Math.max(FIT_MIN, A4_H_PX / natural);
      page.style.zoom = zoom.toFixed(4);
      page.style.margin = '0 auto';
      overflow = natural * zoom > A4_H_PX + 1;  /* 压到下限仍塞不下 */
    }
    if (prevStyle) root.setAttribute('style', prevStyle); else root.removeAttribute('style');
    return { zoom: zoom, overflow: overflow };
  }

  /* 导出前的打印机指引。
     最常见的失败：在打印对话框里选了「Microsoft Print to PDF」（Windows 自带的虚拟
     打印机）。它会把文字全部转成图形轮廓 —— 导出的 PDF 没有文本层（无法选中/检索）、
     没有任何链接注释、页边距还会把 210×297mm 的双栏版切掉一截。必须选「另存为 PDF」。 */
  var PRINT_GUIDE_KEY = 're.printGuide.skip';

  function openPrintGuide() {
    var s = S.state;
    if (!s.analyzed) { U.toast('请先完成分析', false); return; }
    var skip = false;
    try { skip = localStorage.getItem(PRINT_GUIDE_KEY) === '1'; } catch (e) {}
    if (skip) { exportPdf(); return; }
    S.openDialog({
      title: '导出 PDF：目标打印机选「另存为 PDF」',
      sub: '选错这一项，PDF 会没有链接、内容被裁切',
      note: '<b>不要选「Microsoft Print to PDF」</b>（Windows 自带的那台虚拟打印机）。' +
            '它会把所有文字转成图形轮廓，导出的 PDF 没有文字层、链接全部失效、双栏版还会被页边距切掉一截。<br /><br />' +
            '要选的是 <b>「另存为 PDF」</b>（Chrome / Edge 里显示为 Save as PDF），它是浏览器内置的导出器。' +
            '<label style="display:flex;align-items:center;gap:6px;margin-top:10px;font-weight:400;cursor:pointer">' +
            '<input type="checkbox" data-print-guide-skip /> 下次不再提示</label>',
      text: [
        '操作顺序',
        '  1. 目标打印机 / 另存为  →  「另存为 PDF」',
        '  2. 纸张 A4，边距「无」或「默认」',
        '  3. 勾选「背景图形」，否则黄黑配色会丢失',
        '',
        '保存后自查',
        '  · 页面数必须是 1',
        '  · 三个链接有下划线，鼠标能点开',
        '  · 正文能用鼠标选中（选不中说明还是图片型 PDF，即打印机选错了）'
      ].join('\n'),
      confirm: true,
      confirmLabel: '打开打印对话框',
      confirmAction: 'print-now'
    });
  }

  function exportPdf() {
    var s = S.state;
    if (!s.analyzed) { U.toast('请先完成分析', false); return; }
    /* 打印期间临时替换 title：
       ① 兜底浏览器页眉显示（部分浏览器 margin 不归零时仍会渲染）；
       ② 「另存为 PDF」的默认文件名取 document.title，改成「姓名-目标岗位」更合适 */
    var prevTitle = document.title;
    var b = s.analysis.resumeBase;
    document.title = (b.personal.name || '简历') + '-' + (s.analysis.meta.position || '').replace(/[\\/:*?"<>|]/g, '');
    /* 渲染 + 单页兜底；overflow 表示压到下限仍塞不进一页 */
    var fit = fillPrintRoot();
    if (fit && fit.overflow) {
      var pct = Math.round(fit.zoom * 100);
      window.addEventListener('afterprint', function () {
        U.toast('内容超出一页：已压到 ' + pct + '% 仍溢出，建议删减 1–2 条后重导', false);
      }, { once: true });
    }
    function restoreTitle() { document.title = prevTitle; }
    window.addEventListener('afterprint', restoreTitle);
    U.toast('已唤起打印（黄黑双栏版式）：选「另存为 PDF」，保存后请核对为 1 页；溢出请切简洁风格');
    window.print();
    /* afterprint 兜底：个别浏览器不触发时定时恢复，重复恢复幂等 */
    setTimeout(function () {
      window.removeEventListener('afterprint', restoreTitle);
      restoreTitle();
    }, 3000);
  }

  /* 浏览器菜单打印 / Ctrl+P 不会经过「导出 PDF」按钮，print-root 此时是空的，预览一片白。
     在 beforeprint 里补一次填充，让任何来源的打印都能看到当前简历。 */
  window.addEventListener('beforeprint', function () {
    var el = document.getElementById('print-root');
    if (el && !el.innerHTML.trim()) fillPrintRoot();
  });
  window.addEventListener('afterprint', function () {
    var el = document.getElementById('print-root');
    if (el) el.innerHTML = '';
  });

  /* ---------------- JD 截图上传 ---------------- */
  /* canvas 压缩：长边 ≤1600px、JPEG 0.82。data: URL 画图不会污染画布，file:// 直开可用。 */
  function compressImage(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('读取文件失败')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('图片解码失败，请换 PNG / JPG 截图')); };
        img.onload = function () {
          var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          var canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* 最多 3 张；可分批选，累计上限 3。每次把当前全部截图一起送识别，便于跨图去重与按顺序拼接。 */
  function handleJdFiles(files) {
    var list = Array.prototype.slice.call(files || []).filter(function (f) {
      return /^image\//.test(f.type);
    });
    if (!list.length) { U.toast('请选择 PNG / JPG / WebP 图片', false); return; }
    var room = 3 - ((S.state.materials.jdImages || []).length);
    if (room <= 0) { U.toast('最多上传 3 张 JD 截图，请先移除已有截图', false); return; }
    var picked = list.slice(0, room);
    if (list.length > room) U.toast('最多上传 3 张，已忽略多出的 ' + (list.length - room) + ' 张');
    U.toast('正在压缩并识别 ' + picked.length + ' 张 JD 截图…');
    Promise.all(picked.map(function (f) { return compressImage(f, 1600, 0.82); }))
      .then(function (dataURLs) {
        var all = (S.state.materials.jdImages || []).concat(dataURLs);
        S.update(function (st) { st.materials.jdImages = all; });   // 显示预览
        return RE.ai.extractJdFromImage(all).then(function (jd) { return { jd: jd, count: all.length }; });
      })
      .then(function (res) {
        S.update(function (st) { st.materials.jd = res.jd; });       // 重渲染后 textarea 已带文本
        U.toast('识别完成：已转录 ' + res.count + ' 张截图、' + res.jd.length + ' 字 JD，请核对后再开始分析');
      })
      .catch(function (err) {
        var msg = (err && err.code === 'VISION_UNSUPPORTED')
          ? '当前模型不支持图片识别，请直接粘贴 JD 文本'
          : ((err && err.code ? err.code + '：' : '') + (err && err.message || '识别失败'));
        U.toast(msg, false);
      });
  }

  /* ---------------- 复制 / Dialog ---------------- */
  /* 从编辑后的双栏快照 HTML 派生纯文本（供复制 / buildResumeText 用），
     在隔离容器里取 innerText，不碰正在编辑的活节点。 */
  function deriveResumeText(html) {
    var box = document.createElement('div');
    box.innerHTML = html;
    return (box.innerText || box.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  /* 从当前 contenteditable 实时取快照（contenteditable 的输入同步落到 DOM，直接读即可） */
  function readEditedHtml() {
    var root = document.getElementById('export-edit-root');
    return root ? U.sanitizePrintHtml(root.innerHTML) : '';
  }

  function openCopy(kind) {
    var s = S.state;
    if (!s.analyzed) { U.toast('请先完成分析', false); return; }
    var labels = { resume: '最终简历', interview: '面试准备材料', full: '完整分析报告' };

    /* 简历：所见即所得——在黄黑双栏模板本体上编辑，保存的快照带样式，PDF 原样渲染（badcase #14） */
    if (kind === 'resume') {
      var ov = RE.ai.normalizeResumeOverride((s.resumeOverrides || {})[s.style]);
      var html = (ov && ov.html) || RE.steps.renderResumePrintable(s.analysis, s.style, s.bullets);
      S.openDialog({
        title: '预览 / 编辑最终简历',
        sub: (labels[kind] || '内容') + ' · ' + s.analysis.meta.position + ' · 当前风格：' + U.styleLabel(s.style),
        note: '<strong>所见即所得</strong>：直接点进下方双栏版式改文字，「保存」后 PDF 会保留这套黄黑双栏样式，复制则取编辑后的纯文本。想丢弃编辑、回到程序生成的版本，去第 6 / 8 步点「恢复结构化版本」。本次分析由 <b>' +
              esc(s.analysis.meta.provider || 'local-mock') + '</b> 产出。',
        wysiwyg: true,
        editable: true,
        html: html
      });
      return;
    }

    var text = RE.ai.buildExportText(s.analysis, kind, { style: s.style, bullets: s.bullets, resumeOverrides: s.resumeOverrides });
    S.openDialog({
      title: '复制' + (labels[kind] || '内容'),
      sub: (labels[kind] || '内容') + ' · ' + s.analysis.meta.position + ' · 当前风格：' + U.styleLabel(s.style),
      note: '<strong>交付方式</strong>：简历 PDF 用第 6 / 8 步「导出 PDF」按钮（浏览器打印 → 另存为 PDF）；本对话框用于复制文本。本次分析由 <b>' +
            esc(s.analysis.meta.provider || 'local-mock') + '</b> 产出。',
      text: text,
      editable: true
    });
  }

  /* ---------------- 事件委托 ---------------- */
  function onClick(e) {
    /* 点击遮罩空白处关闭 */
    if (e.target.classList && e.target.classList.contains('overlay')) {
      S.closeDialog(); return;
    }
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    var s = S.state;

    switch (a) {
      case 'use-sample':
        S.loadSample(); U.toast('已载入示例数据'); break;
      case 'clear':
        S.clearMaterials(); U.toast('已清空输入'); break;
      case 'analyze':
        startAnalyze(); break;
      case 'load-demo':
        S.loadDemo(); U.toast('已载入离线示例预览（非你的简历结果）'); break;
      case 'goto':
        S.go(parseInt(el.getAttribute('data-step'), 10)); break;
      case 'style':
        S.setStyle(el.getAttribute('data-style')); break;
      case 'gen-bullet':
        S.generateBullet(el.getAttribute('data-id')); break;
      case 'gen-all':
        U.toast('正在生成 bullet…');
        S.generateAllBullets().then(function (count) {
          if (!count) { U.toast('bullet 生成异常，可重试', false); return; }
          var parts = [];
          if (count.model) parts.push(count.model + ' 条模型生成');
          if (count.skeleton) parts.push(count.skeleton + ' 条示范骨架（未填回答）');
          if (count.local) parts.push(count.local + ' 条本地兜底（未走模型）');
          /* 兜底占比不为零时用警示样式：来源构成必须被看见（badcase #16/#17） */
          U.toast('生成完成：' + (parts.join(' · ') || '0 条'), count.local > 0 || !count.model);
        });
        break;
      case 'verify':
        U.toast('正在用官方兼容 SDK 验证连接…');
        RE.ai.apiFetch('/api/verify')
          .then(function (r) { return r.json(); })
          .then(function (v) {
            S.openDialog({
              title: 'DeepSeek 连接验证',
              sub: v.conclusion || '验证完成',
              note: '<strong>程序化回读</strong>：服务端用 OpenAI 兼容 SDK 逐一比对候选端点；只有 SDK 全部端点失败且均为 401 才判定 Key 失效。',
              text: JSON.stringify(v, null, 2)
            });
          })
          .catch(function (e) { U.toast('验证失败：' + (e.message || e), false); });
        break;
      case 'copy-bullet':
        U.copy(s.bullets[el.getAttribute('data-id')] || ''); break;
      case 'copy':
      case 'preview':
        openCopy(el.getAttribute('data-kind') || 'resume'); break;
      case 'export-pdf':
        openPrintGuide(); break;
      case 'print-now':
        /* 指引里勾了「不再提示」就记住，之后直接唤起打印 */
        (function () {
          var cb = document.querySelector('[data-print-guide-skip]');
          try {
            if (cb && cb.checked) localStorage.setItem(PRINT_GUIDE_KEY, '1');
            else localStorage.removeItem(PRINT_GUIDE_KEY);
          } catch (e) {}
        })();
        S.closeDialog();
        exportPdf();
        break;
      case 'remove-jd-image':
        S.update(function (st) {
          st.materials.jdImages = (st.materials.jdImages || []).filter(function (_, i) {
            return i !== Number(el.getAttribute('data-index'));
          });
        }); break;
      case 'clear-jd-images':
        S.update(function (st) { st.materials.jdImages = []; }); break;
      case 'market-retry':
        U.toast('正在重新生成市场分析报告…');
        RE.market.run(S.state.materials);
        break;
      case 'market-download':
        RE.market.download(); break;
      case 'export-kind':
        S.update(function (st) { st.exportKind = el.getAttribute('data-kind'); }); break;
      case 'close-dialog':
        S.closeDialog(); break;
      case 'wzoom-in':
        applyWzoom(wzoom + 0.1); break;
      case 'wzoom-out':
        applyWzoom(wzoom - 0.1); break;
      case 'wzoom-100':
        applyWzoom(1); break;
      case 'wzoom-fit':
        applyWzoom(fitHeightZoom()); break;
      case 'do-copy':
        if (s.dialog && s.dialog.wysiwyg) {
          var chtml = readEditedHtml();
          U.copy(deriveResumeText(chtml));
        } else {
          U.copy((s.dialog && s.dialog.text) || '');
        }
        break;
      case 'save-resume':
        if (s.dialog && s.dialog.wysiwyg) {
          var ehtml = readEditedHtml();
          var etext = deriveResumeText(ehtml);
          if (!etext.trim()) { U.toast('内容为空，未保存', false); break; }
          // 先同步 dialog 快照再触发重渲染，否则 renderDialog 会用旧 html 把编辑画面打回
          s.dialog.html = ehtml;
          S.saveResumeOverride({ html: ehtml, text: etext });
          U.toast('已保存：PDF 用编辑后的双栏版式，复制用编辑后的文本');
        } else {
          if (!s.dialog || !(s.dialog.text || '').trim()) { U.toast('内容为空，未保存', false); break; }
          S.saveResumeOverride(s.dialog.text);
          U.toast('已保存：后续复制与 PDF 导出将使用编辑后的版本');
        }
        break;
      case 'clear-resume-override':
        S.clearResumeOverride(); U.toast('已恢复结构化版本'); break;
      case 'reset':
        S.reset(); U.toast('已重置，可重新分析'); break;
    }
  }

  function onInput(e) {
    var t = e.target;
    if (!t) return;
    if (t.hasAttribute('data-model')) {
      S.setMaterial(t.getAttribute('data-model'), t.value);
      /* 不整页重渲染，只就地更新「开始分析」按钮可用态，避免输入失焦 */
      var btn = document.querySelector('[data-action="analyze"]');
      if (btn) {
        var m = S.state.materials;
        btn.disabled = !(m.jd.trim() && m.resume.trim() && String(m.company || '').trim());
      }
    } else if (t.hasAttribute('data-probe')) {
      S.setAnswer(t.getAttribute('data-probe'), t.value);
    } else if (t.hasAttribute('data-bullet')) {
      S.setBulletText(t.getAttribute('data-bullet'), t.value);
    } else if (t.id === 'export-text') {
      S.setDialogText(t.value);
    } else if (t.closest && t.closest('#export-edit-root')) {
      /* 所见即所得编辑：只把最新 DOM 同步进 dialog（不重渲染、不打断输入），
         让外部事件（如市场分析完成）触发的整页重渲染不会打回未保存的编辑 */
      var er = document.getElementById('export-edit-root');
      if (S.state.dialog && er) S.state.dialog.html = er.innerHTML;
    }
  }

  /* 所见即所得编辑区内的粘贴一律转纯文本：外部富文本/网页 HTML 会带脏标签，
     破坏双栏结构且绕过「只改文字」的假设；纯文本粘贴进版式节点最安全。 */
  function onPaste(e) {
    var t = e.target;
    if (!t || !t.closest || !t.closest('#export-edit-root')) return;
    e.preventDefault();
    var text = ((e.clipboardData || window.clipboardData) || {}).getData
      ? ((e.clipboardData || window.clipboardData).getData('text/plain') || '')
      : '';
    if (!text) return;
    if (document.execCommand) { document.execCommand('insertText', false, text); return; }
    var sel = window.getSelection();
    if (sel && sel.rangeCount) {
      var r = sel.getRangeAt(0);
      r.deleteContents();
      r.insertNode(document.createTextNode(text));
      r.setStartAfter(r.endContainer.lastChild || r.endContainer);
      r.collapse(true);
      sel.removeAllRanges(); sel.addRange(r);
    }
  }

  function onChange(e) {
    var t = e.target;
    if (!t) return;
    if (t.matches && t.matches('[data-jd-file]')) {
      handleJdFiles(t.files);
      t.value = '';   // 允许重复选择同一文件
      return;
    }
    /* select 在部分浏览器只触发 change，兜底一次 */
    if (t.tagName === 'SELECT' && t.hasAttribute('data-model')) {
      S.setMaterial(t.getAttribute('data-model'), t.value);
    }
  }

  /* ---------------- 启动 ---------------- */
  /* 恢复结果提示：区分「连分析结果一起回来」/「只回资料、旧结果因契约升级被清」/「只回资料」 */
  function announceRestore(r) {
    if (!r) return;
    var when = '';
    if (r.savedAt) {
      var d = new Date(r.savedAt);
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      when = '（' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + '）';
    }
    if (r.hadResults) {
      U.toast('已恢复上次会话' + when + '，从第 ' + r.step + ' 步继续；如需新分析请回第 1 步点「开始分析」');
    } else if (r.degraded) {
      U.toast('输入材料已恢复，但上一轮分析因版本升级已清除，请重新点「开始分析」', false);
    } else {
      U.toast('已恢复上次填写的输入材料' + when + '，点「开始分析」继续');
    }
  }

  RE.app.init = function () {
    RE.ai.captureToken();          // URL ?token=… → sessionStorage，供后续 API 请求携带
    S.subscribe(renderApp);
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('paste', onPaste);
    var restored = S.restore();    // 首渲染前回填上次会话（无快照则 no-op）
    renderApp(S.state);
    announceRestore(restored);
    /* 启动即回读 provider，顶栏明示「当前到底是谁在分析」 */
    RE.ai.detect().then(function (rt) { S.setRuntime(rt); });
  };

  RE.app.init();

})(window.RE = window.RE || {});
