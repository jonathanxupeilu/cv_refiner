# 市场分析 Skill（market-research）

给「简历专家」提供公司 / 行业理解的**可复用能力包**：输入公司名 + 岗位 + JD，输出一份结构化报告 + 一个可直接打开的 HTML 页面，并作为简历里的第三个固定链接交付。

设计目标不是写行业研报，而是回答求职者在面试前真正会问的四个问题：

1. 这家公司靠什么赚钱？
2. 它在一个什么牌桌上，对手是谁，空档在哪？
3. 这个岗位为什么现在被招？
4. 我进去面试能说什么、必须核实什么？

## 目录

| 文件 | 作用 |
|---|---|
| `prompt.system.md` | 系统提示词（真源）：研究框架、诚实性硬约束、输出 JSON 结构 |
| `schema.json` | 输出契约：顶层字段、必填子字段、数量区间、枚举 |
| `render.js` | 报告 JSON → 单文件 HTML（服务端 `GET /report/:id` 用；也可离线渲染） |

改字段必须三处同时改：提示词 → 契约 → 渲染器。`npm run test:market` 会挡住不一致。

## 调用方式

### 1. 应用内（默认路径）

`POST /api/market`，body：

```json
{ "company": "爱回收（万物新生）", "position": "AI 产品经理", "jd": "…", "city": "上海" }
```

返回：

```json
{ "ok": true, "id": "a1b2c3d4e5", "url": "/report/a1b2c3d4e5", "report": { … }, "elapsedMs": 18234 }
```

- 报告写入 `reports/<id>.json`，`GET /report/<id>` 实时渲染成 HTML。
- `id` 是内容哈希：同一公司 + 岗位 + 同一版内容会得到同一个地址，重复生成不会堆垃圾。
- **链接不带访问口令**：HR 打开不需要 token；`id` 有 40 bit 随机性，不可枚举。

### 2. 离线 / 命令行

```bash
node -e "const r=require('./skills/market-research/render');const fs=require('fs');\
fs.writeFileSync('out.html',r.render(JSON.parse(fs.readFileSync('reports/xxx.json','utf8'))))"
```

## 诚实性纪律（这个 Skill 最重要的一条）

模型没有实时检索能力，硬编数字就是给用户埋雷。因此：

1. **禁止精确假数字**：没有把握的规模 / 增速只写量级或「未核实」，并进 `gaps`。
2. **禁止伪造引用**：不输出 URL、不写「据 XX 研报」。校验器见到 `http(s)://` 直接判失败。
3. **近期动态逐条标 confidence**：`高 / 中 / 低`，拿不准就少写或不写。
4. **报告页自带免责声明**：AI 生成、非实时、对外使用前按核实清单确认。

验收到「不能编」这件事，靠三处：提示词硬约束、`schema.json` 的 `honesty` 段、`npm run test:market` 的链接检测。

## 与其他资产的关系

- 与 `market-research-agent`（通用市场研究框架）同源：市场规模 / 竞争格局 / 客户 / 驱动力四段骨架来自它，本 Skill 把它裁剪成「求职者可执行」的粒度，并加了岗位解读与核实清单。
- 与 `resume-expert` Skill 解耦：那里判「简历内容对不对」（R01–R11），这里只产出外部理解，不参与简历正文评分。
- 报告链接进入简历的三个出口（页面 / 复制文本 / PDF）走 `RE.reportLink.getUrl()`，与 `RE.portfolio` / `RE.aiResume` 同一个取数入口，不另起路径。
