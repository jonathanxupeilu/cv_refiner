#!/usr/bin/env node
/* eval-snapshot.js — 项目侧评测入口（薄包装）
   转发到 resume-expert Skill 的 scripts/eval_snapshot.js，避免开发者记绝对路径。

   用法：
     npm run eval                 # 跑 L1-L4 + 存快照 + 与上次对比
     npm run eval -- --no-save    # 只跑不存
     npm run eval -- --with-judge # 追加真实 LLM Judge

   Skill 目录解析顺序：
     1. 环境变量 RESUME_EXPERT_SKILL
     2. 默认 ~/.workbuddy/skills/resume-expert
*/
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const skillDir = process.env.RESUME_EXPERT_SKILL
  || path.join(os.homedir(), '.workbuddy', 'skills', 'resume-expert');
const target = path.join(skillDir, 'scripts', 'eval_snapshot.js');

if (!fs.existsSync(target)) {
  console.error('未找到 Skill 评测脚本：');
  console.error('  ' + target);
  console.error('可用 RESUME_EXPERT_SKILL=<Skill 目录> 指定位置。');
  process.exit(1);
}

const res = spawnSync(process.execPath, [target, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(res.status === null ? 1 : res.status);
