---
name: knowact-ingest-overlays
description: >-
  Maintain non-destructive editorial and metadata overlays on KnowAct
  Academy's existing math core bank without altering bank.revision or question
  IDs: supplemental analyses for missing-explanation questions, visually
  verified readable LaTeX formulas, subsection knowledge cards, difficulty
  calibrations, and audit/recompute reviews. Use when enhancing or correcting
  existing questions rather than adding new subjects or exam sets.
---

# 非破坏性增强层入库（解析补写 / 清晰公式 / 小节卡片 / 质量复核）

用于在**不修改 `dist/data/bank.json`、不改动原题 ID、不破坏 `bank.revision`**的前提下，为现有数学主库补充解析、清晰公式、小节速查知识卡与质量审计数据。

> 所有增强层都在 `build_static.py` 构建阶段执行 `--check` 强校验——**只改 `data/*.json` 不跑对应发布脚本会导致构建失败**。

## 1. 五类非破坏性增强层对照

| 增强目标 | 编辑数据文件 | 发布命令 | 生成前端模块（进 Git） |
| --- | --- | --- | --- |
| **A. 原资料缺解析补写** | `data/supplemental-analysis.json` | `python3 scripts/supplemental_analysis.py` | `dist/supplemental-analysis.mjs` |
| **B. 模糊公式图清晰 LaTeX 覆盖** | `data/readable-formulas.json` | `python3 scripts/readable_formulas.py` | `dist/readable-formulas.mjs` |
| **C. 数学小节速查知识卡** | `data/section-knowledge.json` | `python3 scripts/section_knowledge.py` | `dist/section-knowledge.mjs` |
| **D. 五星难度校准** | `data/difficulty-reviews/*.json` | `python3 scripts/question_difficulty.py` | `dist/question-difficulty.mjs` |
| **E. 逐题人工复核 / 独立复算 / 质量证据** | `data/question-reviews.json`、`data/independent-recompute.json` | `python3 scripts/question_reviews.py`、`independent_recompute.py`、`question_evidence.py` | 对应 `dist/*.mjs` |

## 2. 各层硬性校验规则

### 2.1 缺解析补写（`data/supplemental-analysis.json`）
- 仅适用于主库中 `analysisMissing: true` 的题目；
- 每条记录必须严格匹配原题的 `referenceAnswer` 与 `sourceSha256`（防止来源变更后张冠李戴）；
- `status` 为 `"verified"`（已核实补写）或 `"review"`（指出原题疑点/待复核），正文 `body` 使用安全 HTML + `\(...\)` / `\[...\]` LaTeX。

### 2.2 清晰公式覆盖（`data/readable-formulas.json`）
- 键必须是 24 位十六进制公式图 ID（`[a-f0-9]{24}`），且存在于 `dist/question-figures/<前2位>-<version>.json` 中；
- 必须带 `"review": "visually-checked-original"` 与非空 `"latex"`（仅限对照原图人工肉眼核对后的结果，严禁批量写入未核对 OCR）。

### 2.3 数学小节知识卡（`data/section-knowledge.json`）
- 必须与 `dist/data/bank.json` 全部数学小节严格 1:1 匹配（`subjectId`、`sectionId`、`chapterId`、`sourceTitle` 一致）；
- 必填字段（每项长度 ≥ 8）：`overview`、`formula`、`condition`、`example`、`warning`、`method`；
- `steps` 至少 2 条非空字符串；可选 `exercises` 仅允许 `type` ∈ `{"填空", "解答", "判断"}` 且含 `prompt` 和 `solution`。

### 2.4 难度与复核层
- 遵循 [docs/QUESTION_DIFFICULTY.md](../../../docs/QUESTION_DIFFICULTY.md)、[docs/QUESTION_AUDIT.md](../../../docs/QUESTION_AUDIT.md) 与 [docs/INDEPENDENT_RECOMPUTE.md](../../../docs/INDEPENDENT_RECOMPUTE.md) 的评分与证据口径；
- 改动后依次执行对应脚本刷新派生报告与前端模块。

## 3. 校验与收口

```sh
source .venv/bin/activate
python3 scripts/supplemental_analysis.py --check
python3 scripts/readable_formulas.py --check
python3 scripts/section_knowledge.py --check
python3 scripts/question_difficulty.py --check
python3 scripts/question_reviews.py --check
python3 scripts/question_evidence.py --check
npm run typecheck && npm test && npm run test:python
```

- 这类增强层产物（`dist/*.mjs`）会被 Vite 打包进前端壳：若**仅修改了这些 `.mjs` 模块**而未改动 R2 数据文件，发布时走 `npm run deploy:pages -- --push` 即可（也可视需要走完整 `build:split` + `verify:split` 验证）。
- 同步在 `docs/REVIEW.md` 顶部追加记录。
