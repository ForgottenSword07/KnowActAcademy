# 项目文档索引与维护约定

> 更新：2026-12-29

## 文档地图

| 主题 | 文档 | 何时阅读 |
| --- | --- | --- |
| 题库与资料扩充 | [CONTENT_EXPANSION.md](CONTENT_EXPANSION.md) | 扩充新学科题库（课程包）、学习资料、历年期末真题、四六级资料、数学编辑层、R2 发布与 [AI Agent Skills 配置](CONTENT_EXPANSION.md#7-ai-agent-skills-配置与维护说明) |
| 前端架构 | [FRONTEND_ARCHITECTURE.md](FRONTEND_ARCHITECTURE.md) | 修改界面、新增功能页、了解 Vite 新版前端与 Cloudflare 拆分部署 |
| 课程包 | [COURSE_PACKS.md](COURSE_PACKS.md) | 普通化学、区域国别与跨文化沟通课程包现状与课程包构建细节 |
| 开发记录 | [REVIEW.md](REVIEW.md) | 里程碑/架构级变更与验证基线（常规小改动看 `git log`）；旧版前端历史见 [archive/REVIEW-legacy-2026.md](archive/REVIEW-legacy-2026.md) |
| 题库来源 | [题库转写说明.md](题库转写说明.md) | 了解 137 份 PDF 与 182 份 HTML 如何合并为 8,425 题 |
| 题量 | [QUESTION_COUNTS.md](QUESTION_COUNTS.md) | 由 `scripts/count_questions.py` 生成，只统计数学主库 |
| 难度 | [QUESTION_DIFFICULTY.md](QUESTION_DIFFICULTY.md) | 五星标准与 `scripts/question_difficulty.py` |
| 质量审计 | [QUESTION_AUDIT.md](QUESTION_AUDIT.md) · [INDEPENDENT_RECOMPUTE.md](INDEPENDENT_RECOMPUTE.md) · [TRANSCRIPTION_DUPLICATES.md](TRANSCRIPTION_DUPLICATES.md) · [QUESTION_REVIEW_0009_0013.md](QUESTION_REVIEW_0009_0013.md) | 逐题扫描、独立复算、转写重复复核 |
| 质量交接 | [QUESTION_QUALITY_HANDOFF.md](QUESTION_QUALITY_HANDOFF.md) · [NEXT_PHASE_QUESTION_REVIEW.md](NEXT_PHASE_QUESTION_REVIEW.md) | 继续逐题复验前阅读 |
| 学习规则 | [PREPARATION_LEARNING.md](PREPARATION_LEARNING.md) | 备考模式的掌握与抽测规则（README 链接） |
| 同步后端 | [../backend/README.md](../backend/README.md) | 自建进度同步服务 |

## 数据文件（勿手工改）

| 文件 | 用途 |
| --- | --- |
| `docs/original-checksums.json` | 原始文件校验快照，`scripts/verify_original.py`、`tests/test_knowledge.py`、`tests/test_pdf_bank.py` 读取 |
| `docs/brand-icons.json` | 品牌图标来源与处理记录 |
| `docs/images/*.png` | README 截图（旧版前端界面） |

## 目录速览

| 目录 | 内容 | 是否提交 |
| --- | --- | --- |
| `dist/` | 共享静态数据、题库资产、WASM 线代引擎与 `src/`/单测复用的 `@legacy/*.mjs` 模块 | 是 |
| `src/`、`index.html`、`vite.config.ts`、`tsconfig.json` | Vite 新版前端 | 是 |
| `data/` | 题库索引、审计、复核记录；`data/packs/` 为课程包 | 是 |
| `scripts/` | 构建、校验、题库处理脚本 | 是 |
| `.agents/skills/` | 工作区 AI Agent 技能（`knowact-content-router` + 5 源形态 + 4 内容入库 Skill） | 是 |
| `tests/` | `*.test.mjs`（Node）、`test_*.py`（Python）、`*-browser.mjs`（Playwright） | 是 |
| `tools/la-dsl-web/` | 线代出题引擎 Go → WASM 源 | 是 |
| `backend/` | 可选同步服务 | 是 |
| `_site/`、`.vite-dist/`、`.build/`、`.cache/`、`artifacts/` | 构建产物、缓存、测试报告 | 否 |
| `tmp/` | 临时交接文件与导入源，**不进仓库** | 否 |

## 每次改动后的检查

```sh
npm run check:bank
npm test
npm run test:python
npm run typecheck          # 改动 src/ 时
npm run build:pages        # 构建 Cloudflare Pages 纯前端壳 → _site/
npm run verify:split       # 校验 _site/ + assets/
npm run test:browser       # 仅覆盖旧版前端
```

当前基线：Node 194 项、Python 57 项全部通过（2026-12-28）。

## 文档维护约定

1. 仅在**里程碑级改动**（跨模块新特性、架构/存储/同步变更、课程包或数据口径变动）时在 [REVIEW.md](REVIEW.md) 顶部追加一节：日期、核心决策/口径变化与验证基线；日常小修、文案与单 commit UI 微调直接以 Git 提交记录为准。
2. 题量、可评分数等数字变化时，同步更新 README.md、README.en.md 与对应生成报告；生成报告应通过脚本重新生成，不要手改。
3. 交接文档可先放在 `tmp/`，交接完成后把长期有效的内容并入 `docs/`，再删除临时文件。
4. 中英文 README 内容需保持一致；README 面向学习者，实现细节放在 `docs/`。
