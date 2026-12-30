---
name: knowact-content-router
description: >-
  Entry-point router and publish checklist for expanding KnowAct Academy's
  question banks and study libraries. Use whenever the user wants to add,
  import, convert, or publish new courses, questions, study materials, past
  final exams, or CET-4/6 papers/notes—especially when input format and target
  pipeline need to be triaged first, or at the end of any content expansion
  to run verification, split build, and Cloudflare R2 sync.
---

# KnowAct Academy 内容扩充总路由与发布闭环

在 KnowAct Academy 扩充任何内容前，先按**两个正交维度**分诊，再串联调用「1 个源处理 Skill → 1 个目标入库 Skill」，最后回到本 Skill 第 3 节完成校验与发布。

## 1. 二维分诊矩阵

### 维度 A：先看原始材料形态（5 类源处理 Skill）

| 原始材料特征 | 加载 Skill | 产出中间物 |
| --- | --- | --- |
| **纯文本**：`.md` / `.txt` / 纯文字 `.docx` / 文本层清晰的 `.pdf` / 用户粘贴文本 | [knowact-source-plaintext](../knowact-source-plaintext/SKILL.md) | 清洗后的 MD/TXT/纯文字 DOCX、结构化 JSONL 或逐页校对 MD |
| **需 OCR**：扫描 PDF、拍照/截图题图、手写笔记照片、含复杂公式或双栏排版的扫描试卷 | [knowact-source-ocr](../knowact-source-ocr/SKILL.md) | 经核验的文本/LaTeX、原页坐标裁图或分栏 OCR 证据 |
| **已有格式化但暂不契合项目**：CSV/XLSX/JSON/Anki/雨课堂/超星导出，含图片或自动编号的 `.docx`、`.pptx`/`.epub`、命名不合规范的试卷 | [knowact-source-adapt](../knowact-source-adapt/SKILL.md) | 经 `tmp/` 转换脚本适配为项目标准中间格式的文件 |
| **音视频 / 听力媒体**：四六级 `.mp3`/`.m4a`/`.wav` 听力录音、课程录音或带字幕教学录屏 | [knowact-source-media](../knowact-source-media/SKILL.md) | 规范化音频 + `cet-waveforms.json` 波形，或字幕/转写讲义草稿 |
| **从 Web 直接获取（网页 / 在线仓库 / 公开检索）**：无现成离线文件，需直接联网检索、抓取网页、拉取 GitHub 仓库、下载 PDF/MP3 直链或整理考后答案汇总链接 | [knowact-source-web](../knowact-source-web/SKILL.md) | 校验后的本地下载文件、固定版本/本地化图片的清洗文档，或轻量化外链补充配置 |

> 若一批材料混合了多种形态（例如既有纯文本讲义又有扫描试卷与听力音频），拆成子批次分别处理，再统一入库。

### 维度 B：再看目标内容形态（4 类入库 Skill）

| 目标内容与页面 | 加载 Skill | 核心管线 |
| --- | --- | --- |
| **资料**：非试卷类的课程讲义、知识点总结、公式汇总、指南、电子书、习概配对笔记、四六级写译笔记（`#/knowledge`、`#/cet` 笔记；**严禁收录任何试卷或其原档**） | [knowact-ingest-materials](../knowact-ingest-materials/SKILL.md) | `data/study-materials.json` + `index_knowledge.py` / `build_cet_notes.py` |
| **试题**：按题刷题/组卷/间隔复习的固定逐题库（新学科或已有科目新教材扩展包 `--extends`，`#/practice`、`#/compose`、`#/spaced`） | [knowact-ingest-questions](../knowact-ingest-questions/SKILL.md) | `import_course_pack.py` → `data/packs/<id>/` |
| **套题**：历年期末/期中真题、模拟卷、自测卷及其原档与互动答题卷（`#/final-exams`）、英语四六级真题套卷与听力套题（`#/cet`） | [knowact-ingest-exams](../knowact-ingest-exams/SKILL.md) | `publish_final_exams.py`（`final-exam-reviewed/` + `data/final-exam-papers/` + `final-exam-source/` 原档链接） / `import_cet.py` + `build_cet_listening_sets.py` |
| **非破坏性增强层**：针对已有题库补写解析、清晰公式覆盖、数学小节知识卡、难度校准与质量复核（不改原题 ID 与 `revision`） | [knowact-ingest-overlays](../knowact-ingest-overlays/SKILL.md) | `supplemental_analysis.py` / `readable_formulas.py` / `section_knowledge.py` / `question_difficulty.py` 等 |

## 2. 不可违背的六条红线

1. **禁止改 `dist/data/bank.json` 塞入非数学科目**：新学科一律走课程包（`data/packs/<id>/`）。
2. **禁止擅改已有题号、章节 ID、资料 ID（`ks-*`）与已有期末卷 ID**：本地记录、错题、收藏、手写笔迹（`zhixing-ink`）与云端同步均以此为主键；`data/final-exam-schools.json` 中 `neu` 的 `legacyUnprefixedIds: true` 不得关闭，新增学校则严禁开启，且不得在前端硬编码学校分支。
3. **保持 `revision` 格式为 `pdf-` + 16 位十六进制**：由 `course_packs.py` 自动维护，勿手工破坏。
4. **扩充内容后严禁只跑 `npm run build:pages`**：主站 `_site/` 仅为 ~10 MiB 前端轻壳，14 类数据与媒体全部托管于 Cloudflare R2（`assetsBase`），必须执行拆包校验并同步 R2。
5. **期末真题学校与科目解耦登记**：新增学校或期末卷科目统一维护在 `data/final-exam-schools.json`（含 `prefixes`/`aliases`），原件仅允许放 `question-bank/期末考试/` 根目录或 `<school-id>/` 一级子目录。
6. **禁止在学习资料中存储试卷，试卷与原档一律归入真题模块**：之后所有历年期末/期中真题、模拟卷、自测卷及试卷答案（无论整理版还是原档 PDF）均**不得**再登记到 `#/knowledge`（`data/study-materials.json`），必须统一存入真题模块（`#/final-exams` 或 `#/cet`）对应试卷下，并将原档作为该试卷内的链接给出（如 `final-exam-source/<sha256[:16]>.pdf`）。同一批输入若混有讲义/公式总结与试卷，必须先拆分分流；若某试卷暂不契合现有真题命名或 Schema（如无明确学年或自测卷），应扩展真题管线而非降级写入学习资料。

## 3. 统一校验与发布闭环（所有入库 Skill 的最终收口）

入库完成后按顺序执行：

```sh
source .venv/bin/activate

# 1. 资料登记检查 + 类型检查 + 全部单测
npm run check:bank
npm run typecheck
npm test
npm run test:python

# 2. 拆包构建 + 全量 SHA-256 与 25 MiB 单文件校验
npm run build:split
npm run verify:split
```

可选本地单体预览（确认科目卡片、渲染、深色公式与离线清单）：

```sh
npm run build:next && npm run dev   # http://127.0.0.1:4188
```

### Git 跟踪边界与线上同步

- **进 Git**：`data/packs/<id>/`、`data/study-materials.json`、`data/knowledge-sources.json`、`data/final-exam-schools.json`、`data/final-exam-sources.json`、`data/final-exam-papers/`、`data/section-knowledge.json`、`data/supplemental-analysis.json`、`data/readable-formulas.json`、`experiments/pdf-documents/final-exam-reviewed/`、`final-exam-solutions/`、`dist/*.mjs` 生成模块。
- **不进 Git（留在本地并推 R2）**：`question-bank/`、`四六级原始资料/`、`tmp/`、`dist/data/`、`dist/cet-content/`、`dist/cet-papers/`、`dist/final-exams/`、`dist/question-figures/`、`assets/`、`_site/`。
- **同步线上**（未经用户明确要求不要执行 `git push` 或远程上传，可先 `--dry-run` 预览）：
  - 仅同步 R2 数据：`npm run deploy:r2`
  - 完整校验 + R2 同步 + 推送触发 Pages：`npm run deploy -- --with-tests --push`

### 文档同步检查

- [ ] 若科目或总题量变动，同步更新 `README.md`、`README.en.md` 与 `docs/COURSE_PACKS.md`。
- [ ] 在 `docs/REVIEW.md` 顶部追加本轮扩充日期、内容摘要、口径变化与验证结果。
- [ ] 完整背景说明见 [docs/CONTENT_EXPANSION.md](../../../docs/CONTENT_EXPANSION.md)。
