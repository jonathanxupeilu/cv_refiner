# Eval 使用说明

> 这份文档回答「**怎么跑、怎么看、出错怎么办**」。
> 为什么这样设计（分层依据、样本来源、退化口径）见 [`eval-design.md`](./eval-design.md)，本文不重复。

---

## 0. 先搞清楚评测代码在哪

评测代码**不在本仓库**，在 Skill 目录：

```
~/.workbuddy/skills/resume-expert/
├── scripts/          # 评测脚本（本项目通过薄包装调用）
├── eval/fixtures/    # 3 份真实简历片段，17 条样本共用
├── eval/snapshots/   # 历次评测快照
└── eval/r07-judge-cases.json
```

本项目只有一个入口文件：`scripts/eval-snapshot.js`，它负责定位 Skill 目录并转发。
位置由 `os.homedir()` 推导，可用环境变量覆盖：

```bash
RESUME_EXPERT_SKILL="D:/path/to/resume-expert" npm run eval
```

---

## 1. 三条命令，覆盖 90% 场景

```bash
# 全量：跑 L1-L4 → 存快照 → 与上次对比
npm run eval

# 只跑不存（CI 干跑 / 调试时不想污染快照历史）
npm run eval -- --no-save

# 机器可读（快照 JSON 含 diff，适合 CI 取值；配 --no-save 避免写快照）
npm run eval -- --json --no-save
```

> npm 传参必须加 `--`，否则参数会被 npm 自己吃掉。

首次运行会在 Skill 目录生成 `eval/snapshots/<时间戳>.json`，第二份起自动与上一份比对。

---

## 2. 输出怎么读

```
评测快照  2026-11-27 10:27:51
规则真源  resume-rules/v5  （11 条规则 · 14 golden · 14 badcase · sha cc6f3fa1363c）
层   名称                          样本  正确  准确率   失败
L1   静态规则（确定性）              17    17    100.0%   0
L2   结构契约（R10 取舍理由）        5     5     100.0%   0
L3   语义判定基线（R07 bigram）      10    7     70.0%    3
L4   数值溯源（R11）                 4     4     100.0%   0
合计  33/36 正确，准确率 91.7%

对比基准  2026-11-27T10-26-23.json（2026-11-27 10:26:23）
L1   静态规则（确定性）          不变    样本+0    正确+0    ±0
...
✓ 无退化：没有「上次通过、这次失败」的样本
· 仍未通过 2 项（基线固有，非退化）
```

上半部分是**本次绝对成绩**，下半部分是**与上次的差异**。差异分三类，只有第一类需要处理：

| 分类 | 含义 | 要不要管 |
|---|---|---|
| ✗ 退化：新增失败 | 上次通过、这次失败 | **必须管**，退出码 1 |
| ✓ 已修复 | 上次失败、这次通过 | 不用管，确认是有意改的即可 |
| · 仍未通过 | 两次都失败（基线固有） | 不用管，见下方 L3 说明 |

**L3 那 3 个失败是正常的**：bigram 基线故意不完美（召回 0.43），用来证明「R07 必须上 LLM Judge」这个结论。只要一直是这 3 条（`R07-P1` / `R07-P3` / `R07-G1`，都是措辞不同但内容相关的正样本），就不是问题；换成别的条目才是退化。真实 Judge 同口径是 10/10。

---

## 3. 分层与入口

| 层 | 判定方式 | 覆盖规则 | 样本 | 当前 |
|---|---|---|---|---|
| L1 静态规则 | 正则 / 结构解析 | R01-R06、R08、R09 | 17 | 17/17 |
| L2 结构契约 | 字段校验 | R10 项目取舍理由 | 5 | 5/5 |
| L3 语义判定 | bigram 基线 / LLM | R07 岗位相关性 | 10 | 7/10（基线）|
| L4 数值溯源 | 三值匹配（连单位） | R11 事实现取 | 4 | 4/4 |
| L5 交付门禁 | 构建器 + 人工 | 全部 | — | 交付时跑 |

**总计 36 个评测单元**（L1 17 + L2 5 + L3 10 + L4 4），当前 33/36（91.7%）。L3 的 3 个是设计内的基线缺口。

> 注：L3 的 10 条 = `eval/r07-judge-cases.json` 的 8 条场景 + `rules.json` 的 `R07-G1` / `R07-B1`（合并逻辑在 `scripts/r07-cases.js`）。所以别按「14 golden + 14 badcase = 28」去核对 36 这个数。

---

## 4. 按场景查命令

所有命令需先进入 Skill 目录：

```bash
cd ~/.workbuddy/skills/resume-expert
```

### 4.1 改了规则文本或样本

```bash
node scripts/eval_snapshot.js          # 先看有没有退化
node scripts/sync_prompt_rules.js F:/projects/cv_refiner   # 同步到 prompt
```

改了 `rules.json` 的任何内容（包括只改 `why` 文案）都会让 sha 变化，报告会提示「指标不可直接横比，只看失败集合增删」——这是正常提示，不是错误。

### 4.2 改了 `check_rules.js` 的判定逻辑

```bash
node scripts/eval_rules.js --verbose   # 逐条看判定与证据
node scripts/eval_snapshot.js          # 确认没有连带退化

# 直接校验某份简历文本（评审交付时用）
node scripts/check_rules.js <简历文本.txt>   # 11 条：8 条给 pass，R07/R10/R11 返回 null
```

`--verbose` 会打印每条样本落在哪个 fixture、实际 `pass` 值多少，定位误判时先开它。

### 4.3 只想验某几条规则

```bash
node scripts/eval_rules.js --only=R01,R08
```

### 4.4 想知道真实 LLM Judge 表现

```bash
node scripts/eval_snapshot.js --with-judge --project=F:/projects/cv_refiner
# 或单独跑
node scripts/r07-llm-judge.js --eval --project=F:/projects/cv_refiner
```

会多出一层 `L3-judge`。需要项目 `.env` 里的 `DEEPSEEK_API_KEY`，单次约 30-60 秒。
这一层**不进默认快照**——LLM 有随机性（即使 `temperature=0`），放进默认链路会让每次快照都在抖动。

### 4.5 交付一份简历前（L5 门禁）

```bash
DATA="F:/projects/cv_refiner/.workbuddy/resume-build/data_jd_finance.json"
JD="F:/projects/cv_refiner/cv&jd/jd.txt"
RAW="<本次原始简历文本>"      # PDF 先转文本：workbuddy-pdf x.pdf --format txt -o x.txt
OUT="<输出目录>"              # 用 Windows 绝对路径，如 C:/Users/你的用户名/AppData/Local/Temp/cv_out

# ① 项目取舍理由（R10）
node scripts/check_project_cut.js --data="$DATA" --jd="$JD"

# ② 数值出处（R11）——每次换 JD / 换版本都要重跑
node scripts/verify_provenance.js "$RAW" "$DATA"

# ③ 构建 + 三道门禁（页数 / 裸整数 / 要素完整）
node assets/resume-template/build_resume.js "$DATA" "$OUT"
```

三条都退出码 0 才算通过。`check_project_cut.js` **不传 `--jd` 时，裁剪项一律判违规**——因为「对应 JD 哪条」没法验真伪。

---

## 5. 退出码（接 CI 用）

| 退出码 | 含义 |
|---|---|
| 0 | 无退化，且所有层都正常执行 |
| 1 | 出现新增失败，**或**某层脚本执行报错（输出不是合法 JSON / 崩溃） |

注意：**基线固有失败不影响退出码**。所以 `npm run eval` 现在是 0，哪怕 L3 有 3 条没过。加新样本时也不会误报：基准里没有的样本失败会归到「新增样本未通过」，不算退化（见 §7）。

GitHub Actions 示例：

```yaml
- run: npm run eval
```

失败时用 `npm run eval -- --json --no-save` 拿结构化结果，`diff.newFailures` 就是退化清单。

---

## 6. 排查

| 现象 | 原因 / 处理 |
|---|---|
| `未找到 Skill 评测脚本` | Skill 没装到默认位置，设 `RESUME_EXPERT_SKILL=<目录>` |
| `基准快照不存在，跳过对比` | `--baseline` 路径写错；不传则自动用最新一份 |
| 某层显示「执行报错」 | 看报告底部会打印该层 stderr 尾部。常见是缺 `.env`、fixture 文件被删 |
| 报告说「规则真源已变更」 | 不是错误。指标不可横比，只看失败集合增删 |
| 快照越来越多 | 默认保留 30 份，`--keep=N` 调整，超出自动删最旧 |
| 路径含空格 | 必须加引号。`F:/projects/cv_refiner` 这类路径不含空格可省略 |
| 在 Git Bash 里用 `/tmp` | 不要传 `/tmp/x.json` 给 Node——Windows 下会解析成 `C:\tmp\x.json`。用 `C:/Users/<你>/AppData/Local/Temp/` 或相对路径 |

---

## 7. 快照里存了什么

```json
{
  "createdAt": "2026-11-27T02:26:23.000Z",
  "rules": { "version": "resume-rules/v5", "rules": 11, "golden": 14, "badcases": 14, "sha256": "cc6f3fa1363c" },
  "layers": [
    { "layer": "L1", "total": 17, "correct": 17, "accuracy": 1,
      "keys": ["R01|golden|eval/fixtures/resume-good-1page.txt"],
      "failures": [] }
  ],
  "summary": { "total": 36, "correct": 33, "accuracy": 0.9167, "failing": ["L3"], "errored": [] },
  "diff": { "baseline": "2026-12-07T14-02-56.json", "newFailures": [], "fixedFailures": [],
            "stillFailing": [], "newSamples": [] }
}
```

- `rules.sha256` — 规则文件的指纹，用来判断「这次指标变化是不是因为样本改了」
- `layers[].keys` — **本次全部样本**的标识（不只是失败的）。有它才能区分「新加的样本没过」和「原来过的样本挂了」。老快照没这个字段，diff 时自动退回旧口径
- `layers[].failures[].key` — 失败项的稳定标识（`规则|类型|fixture`），diff 靠它做集合比较
- `diff` — 快照当时对比的基准和结果，事后回看不必再跑。四类：`newFailures`（退化）、`newSamples`（新增样本未通过，不算退化）、`fixedFailures`（已修复）、`stillFailing`（基线固有）

---

## 8. 当前基线（2026-12-07）

| 项 | 值 |
|---|---|
| 规则真源 | `resume-rules/v5`，11 条规则 / 14 golden / 14 badcase |
| L1 静态规则 | 17/17 |
| L2 结构契约 | 5/5 |
| L3 语义基线 | 7/10（Acc 0.70 / P 1.0 / R 0.43） |
| L3 真实 Judge | 10/10（最近一次） |
| L4 数值溯源 | 4/4 |
| L5 构建器 | 示例数据 1 页 18/18；真实数据 1 页 22/22 |
| 合计 | 33/36（91.7%），L3 的 3 条为设计内基线缺口 |

基线变动时请同步更新本表和 `eval-design.md`。

---

## 9. 另一条独立回归：交付链路（B 系列）

上面 0–8 节全部是「简历内容是否合规」，跑的是 Skill 里的规则评测。这里补一条完全独立的：**PDF 打得出来、打开能用**。代码全在本仓库，不依赖 Skill。

```bash
npm run test:export            # 9 项断言（约 10–20 秒）
npm run test:export -- --keep  # 保留临时 PDF，用来人工核对版式
```

它用 headless Edge / Chrome 真渲染一遍、真打两份 PDF，然后查三个指标：PDF 里有没有文字层（`/Font`）、有没有链接注释（`/Subtype /Link`）、是不是 1 页（`/Type /Page`）。覆盖 4 个已发生过的故障：

| id | 故障 | 断言 |
|---|---|---|
| B01 | Ctrl+P 预览空白 | B01-a/b/c |
| B02 | PDF 链接点不动 | B02-a/b |
| B03 | 打印机选错导致图片型 PDF | B03 |
| B04 | 内容溢出到第 2 页 | B04-a/b/c |

**什么时候必须跑**：改了 `js/app.js` 的打印逻辑、`js/steps.js` 的 `renderResumePrintable` / `renderResumeTextToHtml`、`styles.css` 里 `.rr-page` / `.print-root` / `.resume-text` 附近的样式。只要动了这三处之一，人工看 PDF 容易漏（尤其「编辑过的简历」那条路径），跑这个更快。

**失败怎么读**：每条失败信息都直接指向具体故障形态，例如

```
FAIL  B02-b  编辑态（单栏文本版）链接同样是 <a>
      → 存在裸 URL —— 这正是 2026-12-07 那次「点不动」的复现形态
```

对照 [`../eval/export-badcases.json`](../eval/export-badcases.json) 对应 id 的 `evidence` 与 `rootCause` 两栏排查。

**找不到浏览器**：默认按顺序找 Edge / Chrome 的常见安装路径，都没有就报错退出。用 `--browser=<exe>` 或环境变量 `BROWSER_BIN` 指定。

**逐条背景**（每个故障的真实证据、修法、残余风险）见 `eval-design.md` 第 9 节。

---

## 10. 第三条独立回归：市场分析 Skill（`npm run test:market`）

简历之外还有一件交付物：随简历一起给 HR 的公司市场分析报告。它有两个引擎，同一个入口（`POST /api/market`）按环境裁决：

| 引擎 | 产出 | 何时启用 |
|---|---|---|
| `python` | `F:/projects/market_research` 那条真管线：七维度模板、Tavily 检索、东方财富财务接口，一份 90–125 KB、50–81 条原文来源 | 隔壁目录有 `.venv` + `scripts/report.py` 时自动启用（`MARKET_ENGINE=auto`） |
| `builtin` | 本仓库 `skills/market-research/` 的 9 板块，只靠模型记忆，无检索 | 找不到 Python 项目，或显式 `MARKET_ENGINE=builtin` |

```bash
npm run test:market        # 25 项断言，约 2 秒，不联网、不调模型、不碰 Python
npm run test:market:live   # 真 spawn 一次 Python CLI，约 3–60 秒，挑已缓存的公司
```

**它不评价报告写得好不好**（那要人读），只守住四件机器能判的事：

| 组 | 断言在守什么 | 数量 |
|---|---|---|
| 契约 | 提示词 / `schema.json` / `fixture.json` 三处字段对得上；缺顶层或子字段会被挡 | 6 |
| 诚实性 | 报告里出现 `http(s)` 链接直接判失败（模型无检索能力，等于编引用）；`confidence` 非法值被归一 | 2 |
| 渲染 | 九个板块都在、空数据不崩、所有字段转义（`<script>` 不会漏出来） | 3 |
| 三出口 + 运行态 | 自动报告地址同时出现在页面头部 / 复制文本 / PDF 左栏；手填永久地址优先；都没有时整行不渲染；`file://`、无公司名、mock 模式都有可解释的跳过态 | 7 |
| Python 引擎 | `detect` 只认「.venv + report.py」齐全的目录；能从句尾抠出「N 条来源」；Python 不存在时报 `PY_SPAWN_FAILED` 而不是挂起；python 引擎下不被本服务 mock 拦住；`report` 为 null 时面板照常渲染 | 5 |
| 入口可见性 | 永久链接入口在「未生成 / 失败」状态下也可见（用户真实反馈过找不到）；第 1 步确实渲染出绑定 `materials.reportUrl` 的输入框 | 2 |

**为什么「三出口」要单列一组**：报告链接的数据来源从「用户手填一个 URL」变成了「分析后自动生成」，取数入口是 `RE.reportLink.getUrl()`。任何出口绕过它，就会重现 2026-12-07 那次「页面有、复制没有」的 bug。这组测试用 `vm` 跑真实的 `data.js / ai.js / store.js / market.js / steps.js`，不是手写假 HTML。

**什么时候必须跑**：改了 `RE.reportLink` / `state.market` 的结构、`skills/market-research/` 里任何文件、简历三个出口的渲染。**真跑 Python 引擎**用 `npm run test:market:live`（它只挑已缓存公司，不主动产生检索费用）；**真模型联调**走 `POST /api/market`，结果落在 `logs/market-last.json`、`logs/market-python.log` 与 `reports/<id>.html|json`。

**已知残余风险**：

1. 报告链接指向当前服务地址（`/report/<id>`），本地 `localhost` 发给 HR 打不开；容器重建后 `reports/` 会丢。所以面板提供了「下载 HTML」与「永久链接覆盖」（第 1 步填写）两个出口，测试只保证「有链接时三处一致」，保证不了「这个地址永远可达」。
2. `python` 引擎依赖隔壁仓库的 `.venv` 与它自己的 `.env`（另一套 LLM / Tavily 密钥）。本仓库打 Docker 包时不带它 → 容器里自动落回 `builtin`，产物会从「带 81 条来源的七维度报告」退回「9 板块无检索报告」。这是设计上的降级，不是故障，但**不能对外承诺「容器里也是同一份报告」**。
