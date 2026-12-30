---
name: knowact-source-plaintext
description: >-
  Preprocess plain-text and clean digital sources (Markdown, TXT, text-only
  DOCX, clean text-layer PDFs, or pasted text) for KnowAct Academy. Use when
  raw study materials, questions, or exam papers are already readable text
  without needing OCR or complex third-party schema migration.
---

# 纯文本源预处理（Plain Text → 项目标准中间态）

适用于内容已为清晰可读文字的输入：`.md`、`.txt`、无图片/无自动编号的 `.docx`、具备干净文本层的 `.pdf`，或用户直接提供的纯文本。

## 1. 先验判断（避免误把脏源当纯文本）

在按纯文本处理前，先做 3 项快速检查：
1. **PDF 文本层检测**：用 PyMuPDF 抽样检查页文本；若单页有效字数 `< 80`、存在大量 `\ufffd`（`> 8`）或数学公式变成乱码/缺字形，**立刻转交 [knowact-source-ocr](../knowact-source-ocr/SKILL.md)**。
2. **DOCX 兼容性检测**：若 `.docx` 含图片、绘制对象、嵌入对象或 Word 自动编号（`word/document.xml` 中出现 `w:drawing`/`w:pict`/`w:object`/`w:altChunk`/`w:numPr`），`scripts/read_study_document.py` 会直接报错，**转交 [knowact-source-adapt](../knowact-source-adapt/SKILL.md)**。
3. **第三方结构化导出检测**：若源是 JSON/CSV/XLSX/Anki/题库平台导出包，**转交 [knowact-source-adapt](../knowact-source-adapt/SKILL.md)**。

## 2. 通用文本清洗规范

- **统一编码**：全部转为 UTF-8（无奇怪控制字符、统一 `\n` 换行）。
- **去噪**：剔除重复页眉/页脚、页码水印、广告语和空占位行。
- **数学公式规范化**：
  - 行内公式用 `$...$`（勿在 `$` 内侧留多余空格），行间公式用单行或多行 `$$...$$`（学习资料、课程包与期末真题均支持 `align*` / `aligned` / `cases` / `gathered` 等多行环境）；
  - 避免使用 KaTeX 不支持的冷门宏；遇到无法确认的模糊表达宁可保留原文标记，不要凭空臆造。
- **保留来源信息**：记录原始出处、题号、批次或参考链接，便于回溯审计。

## 3. 按目标类型输出中间产物

### 3.1 目标为「资料」（仅限非试卷类文档）
- 仅用于课程讲义、知识点总结、公式汇总、指南与笔记；**试卷、模拟卷、自测卷的整理版一律不走此节，必须走下方 3.3「套题」路径**（原档在真题模块对应试卷下作为链接给出）。
- 直接整理为 `.md`（推荐，支持标题目录、表格、代码块与 KaTeX）、`.txt`（纯字面 `<pre>` 展示）或纯文字 `.docx` / `.pdf`。
- 若为习概配对笔记：确保每个章节以一级标题 `# 标题` 开头，且第一个 `#` 之前**不能有任何正文**。
- 若为四六级写译学习笔记：按 `<a id="cet4-writing-NNN"></a>` 或 `<a id="material-NNN"></a>` + `### 编号｜场次｜主题` 分节。
- 下一步：转交 [knowact-ingest-materials](../knowact-ingest-materials/SKILL.md)。

### 3.2 目标为「试题」
- 在 `tmp/<pack-id>-source/` 下生成课程包标准源目录：`meta.json`、`taxonomy.json`、`questions.jsonl`（如有配图则放 `assets/`）。
- 严格区分题型：`single` / `multiple` / `boolean` / `fill` / `solve` / `proof`。
- **答案真实性红线**：
  - 源文本自带官方/教材标准答案：`answer.origin` 可填 `"official"` 或留空；
  - 源文本无答案、需由 AI 补写参考推导：必须显式写 `"origin": "ai"`，并在 `meta.json` 的 `known_notes` 说明；
  - 题干缺条件、缺图或题意残缺：必须标记 `"quality": {"quarantined": true}`，不得硬凑可评分题。
- 详细字段规范见 [course-pack-schema.md](../knowact-ingest-questions/references/course-pack-schema.md)。
- 下一步：转交 [knowact-ingest-questions](../knowact-ingest-questions/SKILL.md)。

### 3.3 目标为「套题」
- **历年期末真题**：先核对 `data/final-exam-schools.json` 确认学校与科目别名（`neu` 沿用无前缀 ID，新学校如 `jnu` 必须带 `<school-id>-` 前缀）：
  - **原卷逐页阅读形态**：拆写为 `experiments/pdf-documents/final-exam-reviewed/<paper-id>[-answers|-combined]-<页码>.md`（支持行内 `$...$` 以及单行/多行 `$$...$$` 块级公式，发布为显式 `'d'` token 并按 KaTeX `displayMode: true` 校验）；
  - **结构化互动答题形态**（无扫描 PDF 也可单独发布，或与既有原卷组成混合卷）：直接按 `zhixing.final-exam-paper.v1` 整理为 `data/final-exam-papers/<paper-id>.json`，详见 [final-exam-paper-schema.md](../knowact-ingest-exams/references/final-exam-paper-schema.md)。
- **四六级真题**：按 `四六级原始资料/<四级真题|六级真题>/<YYYY.MM>/<真题PDF|答案解析|听力音频>/` 归档，或整理出干净的 `[{"text": "...", "method": "text"}]` 分页 JSON 与 25 位听力答案键。
- 下一步：转交 [knowact-ingest-exams](../knowact-ingest-exams/SKILL.md)。

## 4. 交接前自检

- [ ] 文本编码为 UTF-8，无明显乱码、页眉残留或未闭合的 `$` 定界符。
- [ ] 所有临时中间文件放在 `tmp/`（受 `.gitignore` 忽略），未污染仓库根目录。
- [ ] AI 推导答案与残缺隔离题均已按红线显式标注。
