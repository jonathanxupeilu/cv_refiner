# CODEBUDDY.md

This file provides guidance to CodeBuddy Code when working with code in this repository.

## 项目概述

「简历专家」—— JD 定制简历优化 Agent 的 Web 应用。前端为**零依赖静态页面**（传统 script + 全局命名空间 `window.RE`，无构建步骤），后端是单文件 Node 服务（`server.js`），通过 OpenAI 兼容 SDK 代理 DeepSeek。唯一 npm 依赖是 `openai`。

### 与 resume-expert Skill 的关系（Skill 化）

可复用的规则与评测资产**下沉到 Skill**（`~/.workbuddy/skills/resume-expert/`），本项目只保留 Web 端调用入口与文档。同一份资产两侧存在，但有明确真源：

| 资产 | 真源 | 项目侧角色 |
|---|---|---|
| R01–R11 规则 / golden / badcase | Skill `scripts/rules.json` | `eval/resume-rules-cases.json` 为同步副本 |
| 判定与评测脚本（check_rules / check_project_cut / verify_provenance / eval_snapshot） | Skill `scripts/` | `scripts/eval-snapshot.js` 薄包装转发 |
| 分析提示词 | 本项目 `prompts/analyze.system.md` | 真源，改这里 |

改动顺序固定：**Skill `rules.json` → 跑 Skill `eval_snapshot.js` 全绿 → 同步项目侧副本 + `prompts/analyze.system.md`**。直接改项目侧副本会被下次同步覆盖。

**市场分析能力反过来放在项目内**（`skills/market-research/`）：它要被服务端随镜像部署，不能依赖某台机器上的 `~/.workbuddy/skills/`。两者分工是：`resume-expert` 判「简历内容对不对」，`market-research` 产「公司理解」，互不引用对方的规则。

分支命名统一用连字符（`feature-fix` / `hot-fix`），不用下划线。

## 常用命令

```bash
npm start          # 启动服务，默认 http://localhost:5173（改 .env 的 PORT）
npm run verify     # 程序化验证：GET /api/health + /api/verify（需先启动服务）
npm run pack       # 生成干净部署包 deploy-package/（排除 .env/logs/node_modules/_*.js）
npm run eval       # 规则评测回归：跑 L1-L4 + 存快照 + 与上次对比退化（详见 docs/README-eval.md）
npm run test:export # 交付链路回归：真打 PDF，查文字层 / 链接注释 / 页数（5 条 B 系列 badcase，含所见即所得）
npm run test:market # 市场分析契约回归：结构 / 诚实性 / 渲染 / 简历三出口 / Python 引擎（25 项，不联网）
npm run test:market:live # 真 spawn 一次 market_research 的 CLI（挑已缓存公司，3–60 秒）
npm run test:json  # JSON 结构修复管线回归（脱敏合成样本）
npm run test:session # 会话持久化回归：localStorage 快照 / 恢复 / 版本降级 / 空白 / 配额降级（不联网）
npm run test:bullet # 第 5 步 bullet 机判轨回归：数字出处 / 裸百分比 / 空答泄漏 / 格式（14 项，不联网；-- --live 回放现场落盘样本）
npm run test:merge # 合并层回归：buildEffectiveResume 的 replace/skip/append/相邻去重/只读合成/孤儿键（6 项，不联网）
npm run test:src   # 来源链路回归：generateBullet {text,src} 契约 + 徽标渲染 + 一键生成计数（9 项，不联网）

# 单文件运行（无任何测试框架，验证走 /api/verify 与手动验收）
FORCE_MOCK=1 node server.js   # 强制本地 mock 模式，离线开发用
```

部署目标是 ModelScope 创空间（Docker，端口强制 7860）。部署全流程、踩坑记录见 `DEPLOY.md`；本地 Docker 用 `docker-compose.yml`（宿主 5173 → 容器 7860）。

评测相关文档：`docs/README-eval.md`（怎么跑 / 怎么看 / 出错怎么办）· `docs/eval-design.md`（分层设计与现状）。

## 架构

### 后端（server.js，单文件）

- **端点**：`GET /api/health`（provider/模型/密钥状态，脱敏只报长度/前缀）、`GET /api/verify`（SDK 逐一比对候选端点判定 key 可用性）、`POST /api/analyze`、`POST /api/bullet`、`POST /api/jd-ocr`（JD 截图 → 文本，OpenAI 兼容多模态 `image_url`）、`POST /api/market`（公司名 + 岗位 + JD → 报告；python 引擎落盘 `reports/<id>.html`，builtin 落盘 `reports/<id>.json`，响应带 `engine`）、`GET /report/:id`（先找 `<id>.html` 原样返回，否则用 `<id>.json` 渲染）。另有静态文件服务与可选访问口令保护（`APP_ACCESS_TOKEN`，只保护 API 不保护静态页；`/report/:id` 故意不校验口令，HR 要能直接打开，靠 40bit 内容哈希防枚举）。
- **配置**：`.env` 自解析（只认 `KEY=` 等号写法，冒号写法被忽略——曾因 `KEY:value` 静默为空踩坑）。进程环境变量优先于 .env。启动时快照 .env mtime，用于区分「没填 Key」与「填了 Key 但没重启」。
- **输出契约校验**：模型返回的 JSON 经 `validateAnalysis()`（对照 `prompts/analyze.schema.json`，版本 `resume-expert/v2`）严格校验，配有一套 JSON 结构修复管线（`repairJsonText` → `stripPrematureRootClose` → `insertMissingClosers` 交替执行（`repairStructural`）→ `balanceClosers` → `normalizeStructure` → `normalizeSummary`）；回归用例见 `scripts/check-json-repair.js`（`npm run test:json`）。修复失败就显式报错降级，**绝不静默伪造成功结果**。顶层 8 个字段：`jdParse / diagnosis / matching / probes / rewrite / resumeBase / interview / positioning`；`interview.statusChallenges`（在职状态质疑应对）与 `positioning`（年龄/经验段的 HR 预期）为 v2 新增。
- **单一口径**：分析只锚定用户提供的 JD 原文，`jd` 必填；无「通用版/无 JD」模式（曾短暂支持，已移除）。
- **日志**：每次调用写 `logs/analysis-last.json`（inputSizes、模型状态、归一化修正项），排查「简历是否送入模型」先看这里。
- **密钥纪律**：Key 只在服务端环境变量；日志/health 只报长度、前缀、字符集，绝不打印值。

### 前端（js/，加载顺序即依赖顺序）

- `data.js` — 单一真源：示例输入 `RE.sample`、风格 `RE.styles`、mock 分析结果 `RE.mock`（**Golden Dataset**，作为真实模型的评测基线保留，必须持续通过 `validateAnalysis` 全量校验）。
- `ai.js` — AI 能力层（唯一可替换点）：`RE.ai.detect/createProvider/generateBullet/buildEffectiveResume/buildExportText/extractJdFromImage`。双 provider：`deepseek`（真实调用）与 `local-mock`（离线基线），两者共用同一份 `analyze.schema.json` 契约。`generateBullet` 返回 `{text, src}`：`src = model/skeleton/local` 是来源真值，随 `state.bulletSrc` 持久化并在第 5 步界面展示（示范骨架/本地兜底不得冒充模型产出，badcase #16/#17）；新增任何 bullet 出口都必须带上来源。`RE.ai.buildEffectiveResume(analysis, bullets)` 是最终简历的单一合成入口：把第 5 步生成/编辑的 bullet 按「probe.bullet ↔ resumeBase bullet」相似度就地替换占位符，未命中的不进交付简历（仅在第 5 步提示手动合并），`trace` 记录每条去向供归因；`renderResume` / `buildResumeText` / `buildExportText` 都必须经它取数。
- `store.js` — 极简状态容器：全局单 state，`update(mutator, shouldRender)`；输入场景传 `shouldRender=false` 避免失焦。每次 update 防抖落盘 localStorage（`re.session.v1`），首渲染前 `RE.store.restore()` 回填——刷新/改前端后不再从零重填。白名单持久化（弹窗/忙标记不落盘、JD 截图 dataURL 不落盘），契约版本对不上时只保材料层、显式丢弃旧分析结果（绝不让旧结果冒充新输出）。
- `ui.js` — 无框架 UI 原子组件（纯函数 → HTML 字符串），`esc()` 转义。`renderDialog` 两种编辑态：① `editable:true`（非简历类）渲染可编辑 `<textarea>`，输入只写 state、不重渲染以免失焦；② `wysiwyg:true`（仅最终简历）把黄黑双栏模板本体（`renderResumePrintable` 输出的 `.rr-page`）放进 `contenteditable` 让用户点字直改，复制/保存前从编辑节点派生纯文本。底部「保存」把结果写入 `S.state.resumeOverrides[style]`（按风格隔离），后续复制 / PDF 导出优先使用；第 6 步「恢复结构化版本」清除覆盖。`sanitizePrintHtml()` 在保存前剥掉 contenteditable 可能带进的脚本/事件属性。验证连接等只读 dialog 仍用 `<pre>`、不显示保存按钮。
- `steps.js` — 8 个流程步骤的视图层；`app.js` — 布局渲染/导航/事件委托/分析编排。
- `market.js` — 市场分析 Skill 的前端调用层：`RE.market.run/abs/download`。分析成功后由 `app.js` 顺带触发，结果写入 `state.market`；报告链接经 `RE.reportLink.getUrl()` 进入简历（页面头部 / 复制文本 / PDF 左栏同一取数入口，见下方「三出口」约束）。
- **PDF 导出**：零依赖方案——`#print-root` 打印专用容器 + `@media print`（styles.css）+ `window.print()`，浏览器「另存为 PDF」即交付文件；不引入 jsPDF/CDN。**打印版式为黄黑双栏 A4 单页**（`RE.steps.renderResumePrintable`，js/steps.js），版式参数移植自 resume-expert Skill `assets/resume-template`（delivery-spec v1）：左栏 51mm = 求职意向→核心优势（=`resumeBase.skills`）→联系方式（contact 按「·」拆段、邮箱/手机打标签、附 `RE.portfolio` 链接）→教育背景；右栏 = 黄色姓名横幅（tagline=`capabilityByStyle` 前 5 项）→职业摘要→工作经历（公司名尾括号自动拆为灰色业务说明）→项目经历。取数仍必须经 `buildEffectiveResume`；第 6 步页面渲染保持单栏原样。**编辑版走所见即所得（badcase B05）**：`resumeOverrides[style]` 存 `{html,text}`——`html` 是编辑后的 `.rr-page` 双栏快照、`fillPrintRoot` 命中即原样注入（样式与链接一并保留），`text` 是同快照派生的纯文本、供复制与 `buildResumeText`。旧口径的纯字符串覆盖层（历史 localStorage 会话）经 `RE.ai.normalizeResumeOverride` 归一为 `{text, html:''}`，仍走单栏 `renderResumeTextToHtml`。CSS 挂在 `.rr-page` 作用域下避免与 `.resume` 冲突；改任何间距/字号后必须重验「打印为 1 页」（Skill 侧单页纪律同样适用）。验证方法：Node 离线渲染 markup → Edge headless `--print-to-pdf` → 数 `/Type /Page`。
- **JD 截图上传**：canvas 压缩（长边 1600px / JPEG 0.82，data: URL 不污染画布，file:// 可用）→ `/api/jd-ocr`；最多 3 张（前端 input `multiple` + 累计上限，后端 `images` 数组校验并兼容旧 `image` 字段），按输入顺序一次送模型，提示词负责跨图去重与拼接；模型不支持图片时按 `VISION_UNSUPPORTED` 明确提示粘贴文本。

### 提示词（prompts/，数据文件而非代码常量）

`analyze.system.md`（分析提示词）、`bullet.system.md`（追问转 bullet）、`analyze.schema.json`（输出契约，前后端共用）。**调优提示词/契约改这里，不改 server.js**。

### 市场分析 Skill（skills/market-research/）

输入「公司名 + 岗位 + JD」，产出一份「面试前 30 分钟能读完」的公司理解，并作为简历的第 3 个固定链接交付。与 `prompts/` 同级但独立：技能自带提示词、契约、渲染器，服务端只负责调模型与落盘。

| 文件 | 作用 | 改它的后果 |
|---|---|---|
| `prompt.system.md` | 研究框架（市场规模 / 竞争格局 / 客户 / 驱动力 / 岗位上下文）+ 诚实性硬约束 | 直接决定报告质量 |
| `schema.json` | 输出契约：顶层字段、必填子字段、数量区间、枚举 | 与渲染器字段必须对得上 |
| `render.js` | 报告 JSON → 单文件 HTML（无外部依赖，可离线打开 / 打印） | `GET /report/:id` 与「下载 HTML」都走它 |
| `fixture.json` | 离线样例报告（有赞），供测试与本地预览 | 改契约要同步改它 |

### 两个引擎，同一个入口

`POST /api/market` 背后可能是两套完全不同的产出，启动时按环境裁决，响应里带 `engine` 字段：

| 引擎 | 是什么 | 产物 | 启用条件 |
|---|---|---|---|
| `python` | 转调 `../market_research` 的 `scripts/report.py`（Tavily 检索 + 东方财富财务接口 + 七维度模板） | 90–125 KB 单文件 HTML，50–81 条原文来源，`reports/<id>.html` | 该目录下 `.venv` 与 `scripts/report.py` 齐全（`MARKET_ENGINE=auto` 默认） |
| `builtin` | 本仓库 `skills/market-research/`：提示词 + 契约 + `render.js` | 结构化 JSON 渲染的 9 板块页，`reports/<id>.json` | 找不到 Python 项目，或 `MARKET_ENGINE=builtin` |

三条这条技能独有的纪律（与简历规则 R 系列不同，别混）：

1. **不许编数字、不许编引用**：模型没有实时检索能力，所以提示词禁精确假数字、禁 `http(s)` 链接（`validateMarket` 见到链接直接判失败），无法确认的内容进 `gaps`（核实清单）。
2. **失败不降级成假报告**：`local-mock` 模式直接返回 `MOCK_MODE` 并说明原因，绝不生成示例公司数据冒充。
3. **报告与简历解耦**：市场分析失败只影响第 2 步面板，不阻断简历流程；也不会让简历挂上旧公司的报告链接（`startAnalyze` 会清 `state.market`）。

字段改动顺序固定（只影响 `builtin`）：**提示词 → `schema.json` → `render.js` → `fixture.json` → `npm run test:market` 全绿**。

调 Python 引擎的几个硬约束（`skills/market-research/python-engine.js` 里都写了原因）：

- **cwd 必须是它项目根目录**：它用 `load_dotenv()` 读自己的 `.env`（另一套 LLM / Tavily 密钥），换 cwd 就没 key。
- **`--answers` 必须显式指向一个不存在的文件**：默认值是 `answers.sample.json`（蔚来样例），不传就会把蔚来的产品判断印到别的公司报告里。
- **`PYTHONIOENCODING=utf-8`**：Windows 控制台默认 GBK，不给就乱码，进度行解析全废。
- **不静默降级**：python 引擎失败就报错（`PY_TIMEOUT` / `PY_REJECTED` / `PY_FAILED`），不偷偷换 builtin —— 两份产物的证据密度差一个量级，换了会被当成「报告变糊了」。

## 关键约束（违反会导致已踩过的坑复发）

- 推送前脱敏门禁：全局 `pre-push` hook（`~/.git-hooks/pre-push`）会扫描所有受 git 跟踪的文件，命中 `~/.git-sensitive-patterns`（全局）或 `.git/info/sensitive-patterns`（项目本地）中的规则时阻止推送。敏感词清单只存本地、不进仓库；被拦下时先脱敏，**不要绕过 hook**。
- 用户 bullet 回流：第 5 步的 `S.state.bullets` 不写回分析契约，只在渲染/导出时经 `RE.ai.buildEffectiveResume` 合入最终简历。任何新增的最终简历出口（页面渲染 / 复制文本 / PDF）都必须透传 `s.bullets`，否则「补充资料不生效、X/Y/N 占位符仍在」的 bug 会复发。简历文本出口还须透传 `s.resumeOverrides`（用户在导出预览中点「保存」的编辑版，形状 `{html,text}`：PDF 用 html、复制用 text，读取一律经 `RE.ai.normalizeResumeOverride` 兼容历史字符串），否则保存操作对该出口不生效；同时 `startAnalyze` 与 `setAnalyzeError` 必须清空 `resumeOverrides`，否则上一轮保存的文本（尤其离线示例预览）会覆盖新分析结果，表现为「导出结果是 mock 数据」。
- 报告链接三出口：简历头部 / 复制文本 / PDF 左栏三处都从 `RE.reportLink.getUrl()` 取数，优先级 `materials.reportUrl`（用户托管后的永久地址）> `state.market.url`（自动生成的 `/report/<id>`）。它返回的必须是**绝对 URL**（`RE.market.abs` 拼 `location.origin`），`file://` 直开时返回空 → 整行不渲染，而不是渲染一条打不开的死链。新增任何简历出口都要接这个函数，`npm run test:market` 有 7 项断言专盯这里。
- 报告存储：报告落盘在 `reports/<id>.json`（builtin）或 `reports/<id>.html`（python）（已 gitignore、`.dockerignore`、`pack-deploy.js` 三处排除，静态服务也屏蔽）。`GET /report/:id` 先找 `.html` 原样吐出，找不到再用 `.json` 渲染。**容器重建会丢**，所以面板必须提供「下载 HTML」；这是已知残余风险，不要用「链接一定能长期打开」去承诺用户。
- 永久报告链接的唯一填写位置是**第 1 步**「永久报告链接」输入框（`materials.reportUrl`）；第 2 步面板只显示状态与「去第 1 步填写」按钮。不要再把它塞回「已生成」分支里 —— 报告没生成过的人会找不到入口（用户实际反馈过）。
- 输入字段：`materials.company`（公司名称）已取代旧的 `industry`。分析提示词、`buildAnalysis.meta`、第 8 步统计卡、`buildExportText` 的「公司：」全部跟着走；`server.js` 的 analyze payload 也只送 `company`。
- 教育经历：`resumeBase.education` 是数组，本科 / 硕士（含在职）必须逐段成项，不得合并或遗漏；Golden Dataset 已含硕士 + 本科两段，任何契约改动后须通过 `require('./server.js').validateAnalysis(RE.ai.buildMockAnalysis(...))` 全量校验（顺带修复了 mock 曾漏 `positioning` 导致校验不过的既存缺陷）。
- 模型相关：现役模型 `deepseek-flash` / `deepseek-v4-pro`；`deepseek-chat`/`deepseek-reasoner` 已停用（2026-07-24）。`DEEPSEEK_MAX_TOKENS` 默认 32000（16K 实测会截断完整简历输出）。
- Dockerfile 必须保持 LF 换行（CRLF 会污染 RUN/HEALTHCHECK）；`.dockerignore` 必须含 `deploy-package/` 与 `_*.js`，否则部署目录会打进镜像。
- 判断第三方 API key 是否失效：必须用官方 SDK 走 `/api/verify` 端点比对，不做裸 HTTP 探测。
- 失败兜底：模型异常时前端显示失败面板并说明「简历确实已送入模型」，不得用示例数据（陈默/ERP/WMS）冒充结果——验收第 6 项专查这一点。
- 改动交付：启动服务 + 给出可操作测试路径，等用户手动确认；已有实例先停掉重启（不热重载）。
