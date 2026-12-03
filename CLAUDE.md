# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 文档真源

本项目的完整工程指南维护在 `CODEBUDDY.md`（项目概述、常用命令、架构、关键约束），两份文档共用同一内容，**改指南改 `CODEBUDDY.md`，不要在本文件里重复**。下面通过 import 加载它；若 import 未生效，请直接读取 `CODEBUDDY.md`。

@CODEBUDDY.md

## 补充指针

- `badcase.md`：历史踩坑与回归案例清单（bullet 回流、导出覆盖、mock 冒充、本硕混排等）。改动相关链路前先查对应条目，避免复发。
- 评测体系 L1–L5 的脚本与真源不在本仓库，在 Skill 目录 `~/.workbuddy/skills/resume-expert/`（`RESUME_EXPERT_SKILL` 可覆盖）；`npm run eval` 只是转发包装。跑法与排错见 `docs/README-eval.md`。
- 本项目无测试框架，验证 = `npm run verify` + `npm run eval` + 用户手动验收，三者不可互相替代。

## Windows / Git Bash 环境陷阱

- 本机为 win32 + Git Bash：把 `/tmp/x.json` 传给 Node 会解析成 `C:\tmp\x.json`，改用 Windows 绝对路径（如 `C:/Users/<user>/AppData/Local/Temp/`）或相对路径。
- 含空格/`&` 的路径（如 `cv&jd/`）在 shell 命令中必须加引号。
- Dockerfile 必须保持 LF 换行（CRLF 会污染 RUN/HEALTHCHECK）。
