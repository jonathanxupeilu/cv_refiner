# Eval 设计现状

> 盘点时间：2026-11-27（B 系列交付链路于 2026-12-07 补入，见第 9 节；R07 两条规则样本同日接入 L3；市场分析 Skill 于 2026-12-07 补入，见第 10 节）· 规则真源 `resume-rules/v5` · 样本 28 条（14 golden + 14 badcase）
>
> 只想跑起来？看 [`README-eval.md`](./README-eval.md)（操作手册）。本文讲设计与取舍。

## 1. 结论先行

评测分 **5 层**，共 5 个执行入口。规则样本 28 条全部有执行器覆盖（R07 的 2 条于 2026-12-07 接入 L3，见 5.1）；连场景样本与端到端门禁一起算，共 36 个判定单元。确定性层全部 100% 通过；语义层靠 LLM Judge；端到端交付有 5 道门禁。

盘点时发现并已修复 2 处一致性缺陷：prompt 缺 R11 注入、`_r01-r09.generated.md` 是旧产物。剩余待办见第 7 节（当前 2 项：跨行域回归、R07 样本扩充）。

除上述 5 层之外，还有两组**与服务部署强相关、不属于简历内容**的独立回归：B 系列（交付链路，9 项，第 9 节）与市场分析 Skill（18 项，第 10 节）。它们不进 `npm run eval` 的快照，单独命令跑。

---

## 2. 分层设计

| 层 | 名称 | 判定方式 | 覆盖规则 | 当前结果 |
|---|---|---|---|---|
| L1 | 静态规则 | 确定性正则 / 结构解析 | R01-R06 / R08 / R09 | **17/17** |
| L2 | 结构契约 | 确定性字段校验 | R10 + 构建器 3 门禁 | **5/5** |
| L3 | 语义判定 | LLM as Judge（对比 bigram 基线） | R07 | **10/10**（基线 7/10） |
| L4 | 数值溯源 | 三态匹配（连单位） | R11 | **4/4** |
| L5 | 端到端 | 5 道门禁串联 | 全规则 + 文件形态 | 1 次全绿 |

设计原则：**能用确定性判定的绝不上 LLM**。11 条规则里只有 R07 走语义，因为它依赖「岗位要求 ↔ 经历证据」的语义关联，正则表达不了。

---

## 3. 资产清单

| 路径（相对 Skill 根） | 类型 | 说明 |
|---|---|---|
| `scripts/rules.json` | 真源 | 11 条规则 + 28 条样本 + `config`（44 所顶尖校、公司业务名提示正则） |
| `eval/fixtures/*.txt` | 数据 | 3 份真实简历文本，17 条样本共用 |
| `eval/r07-judge-cases.json` | 数据 | R07 场景级 8 条（4 正 4 负），含 `judgeContract` |
| `scripts/r07-cases.js` | 合并器 | 把上面 8 条与 `rules.json` 的 `R07-G1` / `R07-B1` 合成 10 条，两个 Judge 共用（缺 `judge` 字段直接报错） |
| `scripts/check_rules.js` | 执行器 | L1，输出 JSON 数组 |
| `scripts/eval_rules.js` | 执行器 | L1 评测调度，跑样本并比对期望 |
| `scripts/check_project_cut.js` | 执行器 | L2（R10）六项判定 |
| `scripts/r07-judge.js` | 执行器 | L3 bigram 基线（离线、无 API） |
| `scripts/r07-llm-judge.js` | 执行器 | L3 真实 Judge（DeepSeek） |
| `scripts/verify_provenance.js` | 执行器 | L4 数值溯源 |
| `assets/resume-template/build_resume.js` | 执行器 | L2 构建器 3 门禁 |
| `F:/projects/cv_refiner/eval/resume-rules-cases.json` | 副本 | 与真源逐字节一致，供项目侧引用 |

**依赖方向**：项目侧只读副本，不参与判定；所有执行入口在 Skill 侧。改规则只改 `rules.json`，然后同步副本。

---

## 4. 覆盖矩阵

| 规则 | 层 | 判定方式 | 样本 G/B | 入口 | 结果 |
|---|---|---|---|---|---|
| R01 篇幅 | L1 | 字数 >2000 或 bullet >20 | 1/1 | `eval_rules.js` | ✅ |
| R02 教育后置 | L1 | 顶尖校名单 + 毕业年限 + 相对位置 >25% | 2/1 | `eval_rules.js` | ✅ |
| R03 工具降级 | L1 | 「精通/熟练/掌握 + 工具名」正则 | 1/1 | `eval_rules.js` | ✅ |
| R04 公司业务说明 | L1 | 公司标题行 + 括号业务说明模式 | 1/1 | `eval_rules.js` | ✅ |
| R05 数据精确性 | L1 | 裸整数百分比正则（排除边界词） | 1/1 | `eval_rules.js` | ✅ |
| R06 单一岗位 | L1 | 剥离括号后多岗位词计数 | 1/1 | `eval_rules.js` | ✅ |
| R07 岗位经历相关 | L3 | LLM Judge，JSON 契约 `{relevant,evidence,gap}` | 1/1 | `r07-llm-judge.js`（合并后 10 条）| ✅ |
| R08 经历逆序 | L1 | 按板块分段比较起始年份 | 1/1 | `eval_rules.js` | ✅ |
| R09 品牌关键词 | L1 | 空泛形容词黑名单 | 1/1 | `eval_rules.js` | ✅ |
| R10 项目取舍 | L2 | 六项：覆盖性/一致性/完整性/具体性/JD 锚定/篇幅证据 | 2/3 | `check_project_cut.js` | ✅ |
| R11 事实现取 | L4 | 数值 token 连单位回原文匹配，三态 | 2/2 | `verify_provenance.js` | ✅ |

**R02 的 2 条 golden**：普通校后置 + 顶尖校前置（例外路径必须单独测，否则「一刀切后置」也能全绿）。

---

## 5. 各入口详解

### L1 `eval_rules.js` — 静态规则评测

```bash
node scripts/eval_rules.js [--verbose] [--only=R01,R02] [--rules=<备用规则文件>]
```

- 每条样本落盘为临时简历文本 → 真实调用 `check_rules.js` → 比对期望（golden 应 pass，badcase 应 fail）
- 退出码：全对 0，任一条错判或无法判定 1
- **自检机制**：`--rules=` 指向故意错配的副本，验证评测器能抓出错判（实测 1/2、退出码 1），避免「永远打勾」

### L2 `check_project_cut.js` — 项目取舍

```bash
node scripts/check_project_cut.js --data=<data.json> --jd=<jd.txt> [--json]
node scripts/check_project_cut.js --eval
```

- 输入是 `data.json` 的 `sourceProjects` + `projectDecisions`
- 六项判定：覆盖性（缺记录=静默丢弃）/ 一致性（cut 不得在交付）/ 完整性（jdRequirement+gap）/ 具体性（gap ≥20 字且非空泛）/ JD 锚定（能回原文或标条款号）/ 篇幅证据
- **必须带 `--jd`**：有 cut/merge 却没传 JD 一律判违规，防止编造条款蒙混

### L3 R07 — 双轨 Judge

```bash
node scripts/r07-judge.js --eval                              # bigram 基线，无 API
node scripts/r07-llm-judge.js --eval --project=<项目根>        # 真实 LLM
```

| Judge | 样本 | Acc | Precision | Recall | F1 |
|---|---|---|---|---|---|
| bigram 基线 | 10 | 0.70 | 1.00 | 0.429 | 0.60 |
| DeepSeek `deepseek-flash` | 10 | **1.00** | 1.00 | 1.00 | 1.00 |

基线召回只有 0.43——纯词面重合抓不到换措辞的相关经历（`R07-P1`、`R07-P3`、`R07-G1` 三条正样本被判 false），这正是需要 LLM 的证据。Judge 输出 JSON 契约 `{relevant, evidence, gap}`，`temperature=0`，`max_tokens≥4000`（reasoning 模型给 300 会返回空串）。

#### 5.1 评测集为什么是两处合并（2026-12-07 补）

R07 的样本原本只在 `eval/r07-judge-cases.json`（8 条场景），而 `rules.json` 里的 `R07-G1` / `R07-B1` 两条**没有任何脚本读**。28 条样本里实际只跑 26 条，盘点时被当成「有覆盖」——这是最危险的一种假覆盖：数字好看，样本从未执行。

改法不是删样本，也不是把两条塞进场景文件（那样 `rules.json` 就缺了 R07 的正负配对，与其它 10 条规则不一致），而是加一层合并器 `scripts/r07-cases.js`：

```
eval/r07-judge-cases.json   场景 8 条  ┐
                                      ├→ r07-cases.js → 两个 Judge 共用 10 条
scripts/rules.json  R07-G1/B1  2 条  ┘
```

| 来源 | 条数 | 作用 |
|---|---|---|
| `r07-judge-cases.json` | 8（4 正 4 负）| 岗位方向刻意分散，测区分度，含 4 条边界反例（有「系统/报表/POC」字样但无证据）|
| `rules.json` | 2（`R07-G1` / `R07-B1`）| 与其它规则同格式的正负配对，证明这条规则有 golden 也有 badcase |

合并器在样本缺 `judge` 字段（`role` / `requirements[]` / `experiences[]`）时**直接抛错**而不是跳过——以后往 `rules.json` 加 R07 样本忘了写这三个字段，会当场失败，不会再静默变成孤儿样本。

配套的一个改动：快照原来只记「失败项」，无法区分「新加了一条样本它没过」和「原来过的样本现在挂了」，加样本时必然误报退化。现在每层额外输出 `keys`（本次全部样本标识），快照 diff 把失败项分成四类：

| 分类 | 判定 | 影响退出码 |
|---|---|---|
| 退化（新增失败）| 基准里**有**这条样本，上次过这次挂 | 是，exit 1 |
| 新增样本未通过 | 基准里**没有**这条样本 | 否，只提示 |
| 已修复 | 上次挂这次过 | 否 |
| 仍未通过 | 两次都挂 | 否，基线固有 |

老快照没有 `keys` 字段，diff 自动退回旧口径（比不出就按退化算），不会因为升级脚本而失效。

### L4 `verify_provenance.js` — 数值溯源

```bash
node scripts/verify_provenance.js <本次原始简历文本> <data.json>
node scripts/verify_provenance.js --eval
```

三态：`attributed` 精确命中 / `derived` 原文有相近值需确认（多为 R05 取整改写）/ `orphan` 无出处（退出码 1）。

关键约束：**连单位一起匹配**。只比数值时，上一版的「准点率 12%」会被原文「12 年经验」误判为有出处。

---

## 6. 端到端门禁链（L5）

交付前依次跑，任一失败即阻断：

| # | 门禁 | 命令 | 通过条件 |
|---|---|---|---|
| 1 | 构建（3 道内建） | `build_resume.js <data.json>` | 裸整数 0 + PDF 1 页 + 要素齐全 |
| 2 | 数值溯源 | `verify_provenance.js <原始简历> <data.json>` | `orphan = 0` |
| 3 | 项目取舍 | `check_project_cut.js --data --jd` | 六项全过 |
| 4 | 规则文本校验 | `check_rules.js <成品文本>` | 8 条 pass、0 条 fail |
| 5 | 人工视觉 | PNG 渲染过一眼 | 无重叠 / 裁切 / 邮箱折行 |

门禁 1 的 3 道内建校验（裸整数、页数、要素）不并入 R02/R04 等版式规则——构建器只保证「不产出坏文件」，不为全部规则背书。

---

## 6.5 快照与退化检测（统一入口）

`scripts/eval_snapshot.js` 把 L1-L4 串成一次执行，结果存成 JSON 快照，**默认与上一份快照对比**，回答「这次改动有没有让别的样本退化」。

```bash
node scripts/eval_snapshot.js                    # 跑 + 存 + 对比（默认）
node scripts/eval_snapshot.js --no-save          # 只跑不存（CI 干跑）
node scripts/eval_snapshot.js --baseline=<file>  # 指定基准
node scripts/eval_snapshot.js --with-judge       # 追加真实 LLM Judge（需 API）
```

**快照内容**（`eval/snapshots/<时间戳>.json`）：

```json
{
  "createdAt": "2026-11-27T02:26:23.000Z",
  "rules": { "version": "resume-rules/v5", "rules": 11, "golden": 14, "badcases": 14, "sha256": "cb1122665d52" },
  "layers": [{ "layer": "L1", "total": 17, "correct": 17, "accuracy": 1, "failures": [] }],
  "summary": { "total": 34, "correct": 32, "accuracy": 0.9412, "failing": ["L3"] }
}
```

带 `rules.sha256` 是为了识别「规则本身变了」——此时指标不可直接横比，只能看失败集合的增删。

**退化判定口径**：只有「上次通过、这次失败」才算退化。基线固有的失败（如 R07 bigram 漏判 2 条正例）不算——否则每次都会误报。输出分三类：

| 类别 | 含义 | 退出码影响 |
|---|---|---|
| 新增失败 `newFailures` | 退化 | 1 |
| 已修复 `fixedFailures` | 变好 | 0 |
| 仍未通过 `stillFailing` | 基线固有 | 0 |

某层脚本崩溃（stdout 非 JSON / 非零退出且无输出）记为 `errored`，同样退出码 1，不会静默当成 0 分。

**已实测的五种场景**：正常（33/36，无退化，exit 0）· 注入超长内容触发 R01 失败（L1 标「退化」、正确 -1、exit 1）· 还原后（exit 0）· 真实 Judge 缺 `.env`（L3-judge 标「执行报错」、exit 1）· 加一条基准里没有的样本（归入「新增样本未通过」，exit 0）。

**项目侧入口**：`npm run eval` → `scripts/eval-snapshot.js` 薄包装，用 `os.homedir()` 定位 Skill 目录（可用 `RESUME_EXPERT_SKILL` 覆盖），不必记绝对路径。

---

## 7. 缺口与风险

| # | 问题 | 影响 | 状态 |
|---|---|---|---|
| 1 | prompt 只注入 R01-R10，缺 R11 | 模型不会主动做「数字出处」自检，全靠交付后脚本拦截；发现时已返工 | ✅ 已修（补第 11 条 + 标题/自检清单同步） |
| 2 | `prompts/_r01-r09.generated.md` 是旧产物（9 条、文件名过时） | 误当最新片段粘贴，会丢 R10/R11 | ✅ 已修（改名 `_r01-r11.generated.md`，`sync_prompt_rules.js` 输出名改为按真源动态生成） |
| 3 | 只验证过 1 个行域（AI 产品 / 金融交易） | 换纯技术岗、非金融岗时，板块切分与单位匹配是否失效未知 | ⏳ 待做（需第二份异行 JD） |
| 4 | 评测结果无快照 | 无法回答「这次改动让哪条退化了」，只能靠当时控制台输出 | ✅ 已修（`eval_snapshot.js` 存 `eval/snapshots/`，自动 diff 出退化） |
| 5 | R07 样本仅 8 条 | 换行域后区分度可能不足，扩样本需人工标注 | ⏳ 待做（已从 8 条增至 10 条，见 5.1） |
| 7 | `rules.json` 里 R07 的正负样本没有任何执行器读 | 28 条样本只跑了 26 条，「有覆盖」是假象 | ✅ 已修（`r07-cases.js` 合并两处真源，本栏记录于 2026-12-07 盘点） |
| 6 | 项目侧无执行入口 | 开发者要跑评测得知道 Skill 目录，路径写在文档外 | ✅ 已修（`npm run eval` 转发到 Skill 脚本，路径由 `os.homedir()` 推导） |

---

## 8. 一次完整验收的命令清单

```bash
# Skill 目录（Windows: %USERPROFILE%\.workbuddy\skills\resume-expert）
cd ~/.workbuddy/skills/resume-expert

# 一条命令跑完 L1-L4 + 存快照 + 与上次对比（推荐）
node scripts/eval_snapshot.js

# 分项执行（排查单层时用）
node scripts/eval_rules.js            # 期望 17/17，exit 0
node scripts/check_project_cut.js --eval   # 期望 5/5，exit 0
node scripts/verify_provenance.js --eval   # 期望 4/4
node scripts/r07-judge.js --eval      # 基线 Acc 0.70（10 条）
node scripts/r07-llm-judge.js --eval --project=F:/projects/cv_refiner   # 期望 10/10

# 项目侧等价入口（任意目录）
cd F:/projects/cv_refiner && npm run eval
npm run test:export                   # 交付链路：真打 PDF 查文字层 / 链接 / 页数

# 真实交付数据回归
node scripts/check_project_cut.js \
  --data="F:/projects/cv_refiner/.workbuddy/resume-build/data_jd_finance.json" \
  --jd="F:/projects/cv_refiner/cv&jd/jd.txt"
```

当前基线（2026-12-07）：L1 17/17 · L2 5/5 · L3 7/10（真实 Judge 10/10）· L4 4/4 → 合计 33/36 = 91.7% · 样例构建 1 页 18/18 · 真实数据 1 页 22/22。

---

## 9. B 系列：交付链路 badcase（2026-12-07 补入）

前面 8 节讲的是**简历内容对不对**（R01–R11）。2026-12-07 用户在一个下午里连续反馈了 4 个故障，全都属于另一类问题：**内容是对的，但文件出不来**——预览空白、链接点不动、PDF 被切、多一页。这类问题一条规则都命中不了，因此单独成组，编号 B01–B04，登记在 [`../eval/export-badcases.json`](../eval/export-badcases.json)。

| id | 现象（用户的话）| 根因 | 现状 |
|---|---|---|---|
| B01 | Ctrl+P 预览一片白 | 打印容器只在点按钮时才填 | fixed |
| B02 | PDF 里链接点不动 | 编辑态导出把 URL 渲染成纯文本 | fixed |
| B03 | 内容被切、多一页、字选不中 | 打印对话框选成 `Microsoft Print to PDF` | mitigated |
| B04 | 第 2 页只有一行，像被截断 | `min-height:297mm`，内容多几毫米就掉页 | fixed |

三个设计判断：

**1. 为什么不并入 `rules.json`。** R 系列的真源在 Skill，服务于「生成简历」这个动作，任何调用 Skill 的 agent 都要守；B 系列只属于这个 Web 应用的导出实现，换一个界面就不存在。混在一起会让 Skill 的规则文件背上一堆与内容无关的条目。

**2. 为什么断言要开浏览器。** 三个故障全部发生在排版阶段：容器有没有内容、URL 是 `<a>` 还是死文本、内容比一页高多少。纯 Node 断言只能证明「代码里有这行字」，证明不了「打出来是对的」。所以 `check-export.js` 用 headless 浏览器真渲染一遍、真打两份 PDF，再从 PDF 字典层读三个指标：

| 指标 | 读法 | 不满足意味着 |
|---|---|---|
| `/Font` | 字典层出现次数 > 0 | 文字被转成图形 → 打印机选错（B03）|
| `/Subtype /Link` | ≥ 3 | 链接是死文本（B02）|
| `/Type /Page` | = 1 | 内容溢出到第 2 页（B04）|

**3. 为什么每条都要做负向验证。** 断言写完当场把缺陷重新注入了一遍，确认它真的会红：

| 注入的缺陷 | 红掉的断言 |
|---|---|
| 编辑态链接化关掉 | B02-b（链接数 0）|
| 缩放下限 0.85 → 0.99 | B04-b（2 页）、B04-c（zoom=0.99）|
| `beforeprint` 监听改名 | B01-a/b/c 连带全红 |

跑一次约 10–20 秒（5 次浏览器 + 2 份 PDF），代价换的是「改打印样式不用手工导 PDF 逐项看」。

```bash
npm run test:export            # 9 项断言，exit 0 才算过
npm run test:export -- --keep  # 保留 PDF，人工核对版式
```

**边界说明**：B03 只能做到 mitigated。应用能弹出指引告诉用户别选错打印机，但拦不住用户勾「下次不再提示」后继续选错——这是人的操作，代码消除不掉。

---

## 10. 市场分析 Skill：怎么测一个「写观点的技能」（2026-12-07 补入）

简历规则可以判对错（有没有编数字、教育经历是否合并）。市场分析报告不行——它本质是一篇观点文本，写得好不好只有人能判。所以这个 Skill 的测试不碰「质量」，只守**可证伪的四件事**：契约对不对得上、有没有编造、能不能渲染、链接有没有进简历。

| 组 | 断言 | 为什么必须有 |
|---|---|---|
| 契约 | 10 个顶层字段 + 必填子字段 + 数量区间 | 提示词、`schema.json`、`render.js`、`fixture.json` 是四份手写资产，最容易漂移 |
| 诚实性 | 出现 `http(s)` 链接判失败；`confidence` 非法值归一 | 模型没有实时检索，链接=伪造引用；这是这个技能最大的失败模式 |
| 渲染 | 九板块齐全、空数据不崩、全字段转义 | 报告直接 `GET /report/:id` 吐 HTML，模型输出等于不可信输入 |
| 三出口 | 页面 / 复制文本 / PDF 左栏同一地址，含 `file://` / 无公司名 / mock 三种跳过态 | 2026-12-07 已因「数据源切换」踩过一次同类 bug |
| Python 引擎 | 环境探测、进度行解析、spawn 失败不挂起、mock 下不被拦、`report=null` 面板不崩 | 引擎是可切换的，「切过去就废」不能等跑起来才发现 |
| 入口可见性 | 永久链接入口在「未生成 / 失败」状态下也可见 | 真实用户反馈过：报告没生成过就找不到那个输入框 |

四个设计判断：

**1. 为什么不并入 R 系列。** R01–R11 判的是「简历正文合不合规」，服务于任何调用 resume-expert Skill 的 agent；市场分析只在这个 Web 应用里产出交付物，换个界面就不存在。混进去会让规则文件背上一堆与简历无关的条目。同理也不并入 B 系列：B 系列只问「文件能不能打开」，这里问「内容有没有编」。

**2. 为什么不做 LLM Judge。** R07 做 Judge 是因为要判「证据是否支持岗位要求」，有明确的对错方向。市场分析的「好」没有客观标准，用 Judge 只会训出一个「看起来专业」的偏好，还可能把「诚实地说未核实」判成低分——那正好与设计目标相反。所以质量靠人读（`logs/market-last.json`），机器只守硬约束。

**3. 为什么三出口要单独用 `vm` 跑真实脚本。** 报告链接从「用户手填」变成「分析后自动生成」，`RE.reportLink.getUrl()` 成了唯一入口。用手写假 HTML 测不出「某个出口绕过它」这类问题；用 `vm` 把 `data.js / ai.js / store.js / market.js / steps.js` 真跑一遍，才能同时验到绝对 URL 拼接、`file://` 空值、覆盖优先、非法协议过滤这四层。

**4. 为什么允许「两个引擎输出不同格式」，而不是把 Python 模板移植过来。** 隔壁 `market_research` 是一条真管线：Tavily 检索 → 公司层 → 东方财富财务接口 → 判断层 → 七维度渲染，一份报告带 50–81 条原文来源。把这套版式和数据契约移植到 Node，只能搬走「长什么样」，搬不走「数据哪来的」——结果是一份看起来一样、里面全是模型记忆的报告，比现在更危险。所以选择**转调它的 CLI**（`scripts/report.py`），并接受它的约束：需要它自己的 `.venv` 与 `.env`、冷启动 20–60 秒（实测小红书 58 秒、爱回收命中缓存 2.3 秒）、容器里没有就落回 `builtin`。两条路都不静默切换：响应里带 `engine` 字段，面板文案不同，`test:market:live` 单独验真跑。

**验证记录（2026-12-07）**：契约与三出口 25 项全绿；内置引擎真实模型联调一次（`deepseek-flash`，13.1s）产出 5 家竞品、3 条判断、5 条核实清单，`confidence=中` 且明确写出「AI 产品进展无法实时核实」；Python 引擎端到端两次——爱回收命中缓存 2.3 秒 / 81 条来源 / 125 KB，小红书冷启动 58.5 秒 / 60 条来源，板块与 `output/米哈游行业分析报告.html` 完全同源。

**边界**：测试保证「有链接时三处一致」，保证不了「这个地址永远可达」。`reports/` 是容器内文件，重建即丢；因此产品侧必须保留「下载 HTML」与「永久链接覆盖」（第 1 步），且不能对外承诺链接长期有效。另有一条结构性限制：Python 引擎的产物质量依赖隔壁仓库存在，部署包不带它 —— 容器里的报告会降级成 9 板块版本，这必须在验收口径里写清楚，否则「本地看着很好、线上完全不一样」会被当成 bug。

---

## 11. 第 5 步「经历追问」链路：5 个环节各自的覆盖账（2026-12-08 补入）

bullet 质量事故（badcase #14–#17）逼出来的一次盘点：「经历追问」不是一件事，是 5 个环节，当时只覆盖了不到一半。本节是这张账的当前状态，下次有人问「覆盖了么」直接看表。

| # | 环节 | 评什么 | 入口 | 性质 |
|---|---|---|---|---|
| 1 | 生成追问（analyze→probes） | ~~没得评~~ 现仅 `validateAnalysis` 结构校验 | `npm run eval`（L2） | **缺口**：「问得对不对」无样本，见下文 |
| 2 | 回答→bullet 产出（/api/bullet） | 数字出处 / 裸百分比 / 空答泄漏 / 格式 | `npm run test:bullet` | 机判硬门禁，14/14；口径=answer ∪ 追问文本（`p8_real` 误报修正，BL-G7 防复发） |
| 3 | 来源真值（model/skeleton/local/edited） | 兜底不得冒充模型产出（#16/#17） | `npm run test:src` | 契约 + 徽标渲染 + 一键计数，9/9 |
| 4 | 合并进最终简历（buildEffectiveResume） | replace/skip/append/去重/只读/孤儿键（#1/#6/#7/#8 交汇点） | `npm run test:merge` | 6/6；此前三条真实事故的链路零断言 |
| 5 | 端到端现场 | 真实 (追问,回答,产出) 三元组 | `npm run test:bullet -- --live` | 观察型取证（落盘 bullet-last.jsonl，带 promptTag 版本归因），不是门禁 |

设计判断：

**1. 来源必须是一等公民。** 生成函数返回值从裸字符串改为 `{text, src}`，src 随会话持久化、界面按来源打徽标——「它是不是模型写的」是用户判断信任的前提，丢了就无法事后归因。评分轨样本 BLJ 的 `overclaim/fabricated` 维度也依赖 src 区分。

**2. 机判轨的出处集收「answer ∪ 追问文本」。** 追问文字里的数字来自本轮简历分析，沿用不算编造（R11 同源口径）。初版只认 answer 在真实样本 `p8_real` 上误报「10+ 客户」——真实样本是评测集口径的检验者，golden 定稿≠口径定稿。

**3. 跨 shell 测试中文必须 `--data-binary @file`。** Git Bash 内联 `-d '中文'` 会让服务端收到 U+FFFD，模型对乱码「填空」产出看似严重的跑偏——曾据此得出「flash 是主凶」的错误结论并落进 badcase，后由 hexdump 证据撤回。落盘里出现 `efbfbd` 字节即此污染指纹。教训已记 badcase #14。

负向验证（证明断言能红）：`MATCH_MIN` 0.14→0.99 → C1 红（replace 误判 append）；skeleton 冒充 model → S1/S6/S7 三红；均恢复后回绿。

**当前基线（2026-12-08）**：test:bullet 14/14 · test:src 9/9 · test:merge 6/6 · --live 已接真实落盘。

**遗留缺口（按优先级）**：① 环节 1「追问生成质量」无机判样本（可确定性判：追问必须锚定 matching 里 weak/missing 的 JD 要求、6–10 条、两两 bigram 不重复、面试类带 skip 标记；语义「是否可答/清晰」走 judge）——需先出样本草案过 golden 确认；② 评分轨 8 条 label 已定稿但无 runner（仿 r07-llm-judge.js，需 API）。
