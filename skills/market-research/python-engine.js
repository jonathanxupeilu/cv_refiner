/* ============================================================
   python-engine.js · 调用 F:/projects/market_research 那条真管线
   ------------------------------------------------------------
   为什么不重写：那个项目已经有检索（Tavily）+ 东方财富财务接口 + 七维度模板，
   产出 100KB 级别、带几十条原文来源的报告。本仓库内置的 9 板块只是「没有它时的兜底」，
   两条路走同一个入口，谁在跑写在响应里的 engine 字段。

   调用方式就是它自己的 CLI：scripts/report.py
     --company 公司名  --role 岗位  --industry ""（留空＝按公司名自动判断）
     --focus JD 摘要   --answers 不存在的路径（不传产品判断，避免把示例数据当作者判断）
     --out 本仓库 reports/<id>.html

   注意三件事（都是踩点）：
     1. cwd 必须是它项目根目录：它用 load_dotenv() 读自己的 .env（另一套 LLM / Tavily 密钥）
     2. --answers 必须显式指向一个不存在的文件：默认值是 answers.sample.json（蔚来的样例），
        不传就会把蔚来的产品判断印到别的公司报告里
     3. Windows 控制台默认 GBK，必须给 PYTHONIOENCODING=utf-8，否则中文进度行乱码
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const DEFAULT_TIMEOUT = 180000;   // 冷启动要检索 + 模型，20~30 秒；留足余量

/* 只认「有 .venv + report.py」的目录，别把半个环境当可用 */
function detect(home) {
  const dir = String(home || '').trim();
  if (!dir) return null;
  const py = process.platform === 'win32'
    ? path.join(dir, '.venv', 'Scripts', 'python.exe')
    : path.join(dir, '.venv', 'bin', 'python');
  const script = path.join(dir, 'scripts', 'report.py');
  try {
    if (!fs.existsSync(py) || !fs.existsSync(script)) return null;
  } catch (e) { return null; }
  return { python: py, script: script, home: dir };
}

/* 从 CLI 的收尾那行抠出「N 条来源」和「总耗时 N 秒」，面板上要显示 */
function parseSummary(lines) {
  const out = { sources: 0, engineSeconds: 0, industry: '' };
  for (const line of lines) {
    const m = line.match(/(\d+)\s*条来源/);
    if (m) out.sources = parseInt(m[1], 10);
    const t = line.match(/总耗时\s*([\d.]+)\s*秒/);
    if (t) out.engineSeconds = parseFloat(t[1]);
    const g = line.match(/行业名自动判断：「([^」]+)」/);
    if (g) out.industry = g[1];
  }
  return out;
}

function run(env, job) {
  const args = [
    env.script,
    '--company', job.company,
    '--role', job.position || '产品经理',
    '--industry', '',
    '--focus', String(job.focus || '').slice(0, 400),
    /* 不存在的路径＝不带产品判断：报告里少一节，但不会把样例数据当作者观点 */
    '--answers', path.join(env.home, '.cache', '_no_answers.json'),
    '--out', job.out
  ];
  const started = Date.now();
  const timeout = job.timeout || DEFAULT_TIMEOUT;

  return new Promise(function (resolve) {
    let child;
    try {
      child = spawn(env.python, args, {
        cwd: env.home,
        env: Object.assign({}, process.env, {
          PYTHONIOENCODING: 'utf-8',
          PYTHONUTF8: '1',
          PYTHONDONTWRITEBYTECODE: '1'
        }),
        windowsHide: true
      });
    } catch (e) {
      resolve({ ok: false, code: 'PY_SPAWN_FAILED', message: '调用 Python 失败：' + e.message });
      return;
    }

    const lines = [];
    let settled = false;
    let stderrTail = '';

    const timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch (e) {}
      resolve({
        ok: false, code: 'PY_TIMEOUT',
        message: '市场分析报告超过 ' + Math.round(timeout / 1000) + ' 秒仍未完成',
        hint: '换一家公司重试，或改成内置引擎（.env 设 MARKET_ENGINE=builtin）。',
        lines: lines
      });
    }, timeout);

    const onLine = function (buf) {
      const text = String(buf).replace(/\r/g, '');
      text.split('\n').forEach(function (s) {
        const t = s.trim();
        if (t) lines.push(t);
      });
    };
    child.stdout.on('data', onLine);
    child.stderr.on('data', function (buf) { onLine(buf); stderrTail = String(buf).slice(-400); });

    child.on('error', function (e) {
      if (settled) return;
      settled = true; clearTimeout(timer);
      resolve({ ok: false, code: 'PY_SPAWN_FAILED', message: '无法启动 Python：' + e.message, lines: lines });
    });

    child.on('close', function (code) {
      if (settled) return;
      settled = true; clearTimeout(timer);
      const elapsedMs = Date.now() - started;
      const summary = parseSummary(lines);

      if (code !== 0) {
        /* exit 2 = 它自己的 PipelineError（行业名判断不出来那类），原因在 stdout 里 */
        const reason = lines.filter(function (l) {
          return !/^\s*$/.test(l) && !/Traceback|File "|^\s+/.test(l);
        }).pop() || stderrTail || ('exit ' + code);
        resolve({
          ok: false, code: code === 2 ? 'PY_REJECTED' : 'PY_FAILED',
          message: String(reason).slice(0, 300),
          hint: code === 2
            ? '公司名可能不像一个品类明确的公司。试试补全别名，如「爱回收（万物新生）」。'
            : '查看 logs/market-python.log 里的完整输出；也可以改成内置引擎重试。',
          lines: lines, elapsedMs: elapsedMs
        });
        return;
      }

      let html = '';
      try { html = fs.readFileSync(job.out, 'utf8'); }
      catch (e) {
        resolve({ ok: false, code: 'PY_NO_OUTPUT', message: '命令跑完了但没找到输出文件', lines: lines, elapsedMs: elapsedMs });
        return;
      }
      if (html.length < 4000) {
        resolve({ ok: false, code: 'PY_NO_OUTPUT', message: '输出文件过小，疑似未写完', lines: lines, elapsedMs: elapsedMs });
        return;
      }
      resolve(Object.assign({
        ok: true, html: html, lines: lines, elapsedMs: elapsedMs
      }, summary));
    });
  });
}

module.exports = { detect: detect, run: run, parseSummary: parseSummary, DEFAULT_TIMEOUT: DEFAULT_TIMEOUT };
