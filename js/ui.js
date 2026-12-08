/* ============================================================
   ui.js · 无框架 UI 原子组件（纯函数 -> HTML 字符串）
   ============================================================ */
(function (RE) {
  'use strict';

  var UI = {};
  RE.ui = UI;

  UI.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  UI.nl = function (s) { return UI.esc(s).replace(/\n/g, '<br>'); };

  UI.badge = function (text, tone) {
    return '<span class="badge ' + (tone || 'neutral') + '">' + UI.esc(text) + '</span>';
  };

  UI.progress = function (score, tone) {
    return '<div class="progress ' + (tone || '') + '"><i style="width:' + Math.max(0, Math.min(100, score)) + '%"></i></div>';
  };

  UI.section = function (title, idx, note, body) {
    return '<div class="section">' +
      '<div class="section-title">' +
        (idx != null ? '<span class="st-idx">' + UI.esc(idx) + '</span>' : '') +
        UI.esc(title) +
        (note ? '<span class="section-note">' + UI.esc(note) + '</span>' : '') +
      '</div>' + body + '</div>';
  };

  UI.card = function (body, opts) {
    opts = opts || {};
    return '<div class="card ' + (opts.cls || '') + '">' + body + '</div>';
  };

  UI.strength = function (s) {
    var map = { '强': 'green', '中': 'amber', '弱': 'red', '缺失': 'red' };
    return UI.badge(s, map[s] || 'neutral');
  };

  UI.level = function (s) {
    var map = { high: ['高优', 'red'], mid: ['中优', 'amber'], low: ['低优', 'neutral'] };
    var m = map[s] || ['—', 'neutral'];
    return UI.badge(m[0], m[1]);
  };

  UI.ring = function (score) {
    return '<div class="score-ring" style="--p:' + score + '">' +
      '<div class="num">' + score + '<small>/ 100</small></div></div>';
  };

  UI.table = function (headers, rows, opts) {
    opts = opts || {};
    var h = '<thead><tr>' + headers.map(function (x) {
      return '<th' + (x.w ? ' style="width:' + x.w + '"' : '') + '>' + UI.esc(typeof x === 'string' ? x : x.t) + '</th>';
    }).join('') + '</tr></thead>';
    var b = '<tbody>' + rows.map(function (r) {
      return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody>';
    return '<div class="table-wrap"><div class="tbl-scroll"><table>' + h + b + '</table></div></div>';
  };

  UI.empty = function (icon, title, desc, actionHtml) {
    return '<div class="empty"><div class="empty-icon">' + icon + '</div>' +
      '<h3>' + UI.esc(title) + '</h3><p>' + UI.esc(desc) + '</p>' +
      (actionHtml || '') + '</div>';
  };

  UI.callout = function (html, kind) {
    return '<div class="callout ' + (kind || '') + '">' + html + '</div>';
  };

  /* 保存所见即所得编辑结果前的防御性清洗：contenteditable 里用户可能贴入/敲入
     脚本标签、事件属性、javascript: 链接。只保留版式需要的 class/style/href/target/rel，
     其余属性一律剥掉——交付 PDF 的 HTML 必须只含我们自己生成的结构。 */
  UI.sanitizePrintHtml = function (html) {
    var box = document.createElement('div');
    box.innerHTML = html;
    var drop = box.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button');
    for (var i = 0; i < drop.length; i++) drop[i].parentNode.removeChild(drop[i]);
    var all = box.querySelectorAll('*');
    for (var j = 0; j < all.length; j++) {
      var el = all[j];
      var attrs = Array.prototype.slice.call(el.attributes);
      for (var k = 0; k < attrs.length; k++) {
        var n = attrs[k].name.toLowerCase();
        var keep = (n === 'class' || n === 'style' || n === 'href' || n === 'target' || n === 'rel');
        if (!keep || n.indexOf('on') === 0 || (n === 'href' && /^\s*(javascript|data):/i.test(attrs[k].value))) {
          el.removeAttribute(attrs[k].name);
        }
      }
    }
    return box.innerHTML;
  };

  /* ---------- Dialog ---------- */
  UI.renderDialog = function (dialog) {
    var root = document.getElementById('dialog-root');
    if (!dialog) { root.innerHTML = ''; return; }
    root.innerHTML =
      '<div class="overlay" data-action="overlay">' +
        '<div class="dialog' + (dialog.wysiwyg ? ' wide' : '') + '" data-stop="1">' +
          '<div class="dlg-head">' +
            '<div><div class="dlg-title">' + UI.esc(dialog.title) + '</div>' +
            (dialog.sub ? '<div class="dlg-sub">' + UI.esc(dialog.sub) + '</div>' : '') + '</div>' +
            '<button class="dlg-close" data-action="close-dialog" aria-label="关闭">✕</button>' +
          '</div>' +
          '<div class="dlg-body">' +
            (dialog.note ? '<div class="callout warn" style="margin-bottom:14px">' + dialog.note + '</div>' : '') +
            (dialog.wysiwyg
              ? '<div class="dlg-edit-hint">直接点进双栏版式改文字；「保存」后 PDF 保留这套样式，复制取编辑后的文本。' +
                '「100%」按真实字号改字，「整页」通览全页（字会小）。</div>' +
                '<div class="wzoom-bar">' +
                  '<button class="btn ghost xs" data-action="wzoom-out" aria-label="缩小">−</button>' +
                  '<span id="wzoom-label">—</span>' +
                  '<button class="btn ghost xs" data-action="wzoom-in" aria-label="放大">＋</button>' +
                  '<button class="btn ghost xs" data-action="wzoom-100">100%</button>' +
                  '<button class="btn ghost xs" data-action="wzoom-fit">整页</button>' +
                '</div>' +
                '<div class="dlg-wysiwyg-wrap"><div id="export-edit-root" contenteditable="true" spellcheck="false">' + dialog.html + '</div></div>'
              : dialog.editable
              ? '<div class="dlg-edit-hint">内容可直接编辑，复制以编辑后的文本为准。</div>' +
                '<textarea id="export-text" class="dlg-edit" spellcheck="false">' + UI.esc(dialog.text) + '</textarea>'
              : '<pre id="export-pre">' + UI.esc(dialog.text) + '</pre>') +
          '</div>' +
          '<div class="dlg-foot">' +
            (dialog.confirm
              ? '<button class="btn" data-action="close-dialog">取消</button>' +
                '<button class="btn primary" data-action="' + UI.esc(dialog.confirmAction || 'close-dialog') + '">' +
                  UI.esc(dialog.confirmLabel || '确定') + '</button>'
              : '<span class="placeholder-note">简历 PDF：第 6 / 8 步「导出 PDF」按钮（打印 → 另存为 PDF）</span>' +
                (dialog.editable ? '<button class="btn primary" data-action="save-resume">保存</button>' : '') +
                '<button class="btn" data-action="close-dialog">关闭</button>' +
                '<button class="btn accent" data-action="do-copy">复制内容</button>') +
          '</div>' +
        '</div>' +
      '</div>';
  };

  /* ---------- Toast ---------- */
  var toastTimer = null;
  UI.toast = function (msg, ok) {
    var root = document.getElementById('toast-root');
    root.innerHTML = '<div class="toast">' + (ok === false ? '✕' : '✓') + ' ' + UI.esc(msg) + '</div>';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { root.innerHTML = ''; }, 2400);
  };

  UI.copy = function (text) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); UI.toast('已复制到剪贴板'); }
      catch (e) { UI.toast('复制失败，请手动选择文本', false); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { UI.toast('已复制到剪贴板'); }, fallback);
    } else { fallback(); }
  };

  UI.styleLabel = function (s) {
    var f = RE.styles.filter(function (x) { return x.key === s; })[0];
    return f ? f.label : s;
  };
  UI.pick = function (style, obj) { return obj[style] || obj.balanced || Object.values(obj)[0]; };

})(window.RE = window.RE || {});
