# 第 5 步 bullet 生成质量评测集（BL 系列）

对应 badcase #14/#15/#16：生成的 bullet 答非所问、编造关键数字、模型失败静默拼接。
登记时间 2026-12-08，流程：**candidates（草案）→ 用户确认 → golden → 修代码 → 回归**。

> **状态（2026-12-08）**：机判轨 13 条、LLM 评分轨 8 条均已由用户确认定稿
> （`golden.jsonl` / `llm-judged-golden.jsonl`）。修代码批次当前只做了
> **`/api/bullet` 落盘**（取证前置，见下「live 采集」）；prompt 要求冲突、
> 服务端溯源校验、前端失败标注三项**尚未动**，待真实样本攒够后另批处理。

## 为什么在 `eval/bullet/`（项目侧），不进 Skill 的 rules.json

被评测的对象是 `/api/bullet` 端点 + `prompts/bullet.system.md` + 前端兜底逻辑——
这条链路只存在于本 Web 应用，换一个界面就不存在（与 B 系列同一判例，见
`docs/eval-design.md` 第 9 节）。判定口径本身复用 R 系列真源的两条纪律：

| 口径 | 借用自 | 在 bullet 链路上的含义 |
|---|---|---|
| 数值溯源 | R11 | bullet 里每个数值 token 必须能在**本轮 answer** 找到出处，否则 = 编造 |
| 裸整数百分比 | R05 | 「30%」式裸整数一律违规，须带边界词（超过 30%）或精确小数 |

## 双轨设计（互不混入）

```
机判轨  candidates.jsonl → golden.jsonl          确定性判定，可进硬门禁（exit code）
LLM 评分轨  judge-candidates.jsonl → llm-judged-golden.jsonl   人工定稿标签，只做评分
```

LLM 的非确定性结论永不进机判硬门禁——这是全局纪律，这里照办。

## 机判轨：违规码定义

执行器：`scripts/check-bullet.js`（`npm run test:bullet`）。每条样本 = 一个
`(probe, answer, bullet)` 三元组 + 期望违规码集合，判定结果与期望**完全一致**才算过。

| 码 | 判定（确定性） | 抓的是 |
|---|---|---|
| `FABRICATED_NUMBER` | bullet 中的数值 token（带单位 / ≥2 位 / 小数；排除年份与 X/Y/N 占位）在**合法出处集**中找不到 | badcase #15 编数字 |
| `BARE_PERCENT` | `\d{1,3}%` 裸整数百分比，前后无边界词（超过/近/约/以上/以下/左右/接近/不足/不到） | R05 在 bullet 出口的复发 |
| `EMPTY_LEAK` | answer 为空时，bullet 仍引入了无出处的数字 | 前端空答短路失效 |
| `FORMAT` | 单句约束破坏：含换行 / markdown 前缀 / 长度 <40 或 >130 字 | badcase #14 的结构面 |

**合法出处集 = answer ∪ 追问文本（question/why/骨架 bullet）**。追问文本里的数字来自对用户简历的分析，沿用不算编造（R11 口径：本次简历 + 本轮补充）。此口径由 2026-12-08 真实样本 `p8_real` 修正——初版只认 answer，把问题里的「10+ 客户」误判成编造；BL-G7 即该误报的防复发样本。

数值 token 口径从宽判定、从严命名：出处集尽量收全以避免误报，误报会把回归搞成噪声；真正的漏报由 LLM 评分轨兜底。

## LLM 评分轨：契约

输入 `{ position, probe:{question, why}, answer, bullet }`，输出 JSON：

```json
{ "answersProbe": true, "overclaim": false, "fabricated": false, "grade": 4, "evidence": "…", "fixAdvice": "…" }
```

- `answersProbe`：bullet 是否正面回应了追问要补的 JD 证据（`why` 指向的那件事）；
- `overclaim`：是否出现 answer 里没有的角色拔高（参与→主导、POC→上线）；
- `grade` 1–5：整体可用性。`temperature=0`，同 R07 judge 的做法。
- `judge-candidates.jsonl` 里的 `label` 是我预填的**待人工定稿**值，逐条确认后才进 `llm-judged-golden.jsonl`。

## live 采集（修代码批次里补，先占坑）

`check-bullet.js --live` 读 `logs/bullet-last.jsonl`（server.js 需新增该落盘：
probe/answer/输出/耗时，参考 `writeMarketLog` 的写法），把真实现场变成可回放样本。
badcase #14 目前「错误 case 待实锤」就是因为这条链没接上。

## 与修代码的关系

1. 你确认 candidates → 提升为 golden（改文件名 + 快照记录确认日期）；
2. 修 `bullet.system.md`（解要求 2/3 冲突）、`handleBullet`（输出溯源校验 + 落盘）、`generateBullet`（失败不再静默）；
3. 回归：`npm run test:bullet`（机判轨全绿）→ `--live` 抽验真实模型 → 手动验收；
   LLM 评分轨在 golden 定稿后才接 judge 跑分（需要 DeepSeek key，同 `test:market:live` 的量级）。
