---
name: knowact-source-ocr
description: >-
  Preprocess scanned PDFs, photographed pages, image-heavy problem sets, and
  two-column scanned answer keys that require OCR, formula recognition, region
  cropping, or watermark cleaning for KnowAct Academy. Use whenever source
  materials lack a usable text layer or contain scanned equations/figures.
---

# 需 OCR 源预处理（扫描件 / 图片 → 可校对中间态）

适用于无可用文本层、扫描模糊、含复杂数学/化学公式图片、或双栏排版会导致普通文本提取串行的原始资料。

## 1. 判定是否需要 OCR 与选路

| 扫描源场景 | 推荐提取链路 | 输出形态 |
| --- | --- | --- |
| **期末真题扫描 PDF**（`question-bank/期末考试/` 或 `<school-id>/`） | 仓库内置 `experiments/pdf-documents/final_exam_ocr.py` | 逐页草稿 → 人工校对为 `final-exam-reviewed/<paper-id>-*.md` + `pdf:x0,y0,x1,y1` 插图标记 |
| **四六级扫描真题 / 双栏解析 PDF** | macOS `scripts/cet_vision.swift` + `import_cet.py`；双栏解析走 `scripts/ocr_two_column_batch.py` + `merge_ocr_answer_keys.py` | `dist/cet-content/<20hex>.json` 与三向核验的 25 位听力答案键 |
| **扫描版教材/习题集/单题图片**（目标为课程包试题） | 本地 OCR / 视觉模型提取 + 裁切题图到 `tmp/<id>-source/assets/` | `tmp/<id>-source/{meta.json,taxonomy.json,questions.jsonl,assets/}` |
| **扫描版讲义/电子书**（目标为学习资料） | 优先直接作为 PDF 汇编资料原样保留；确需全文检索/重排再 OCR 转 Markdown | 原 `.pdf` 或校对后的 `.md` |

> [!IMPORTANT]
> **质量铁律（Fail-Closed）**
> - 未经核验的 OCR 候选**不得**直接覆盖正式题库或生成可评分答案。
> - 无法确认的公式、截断题干、缺条件题，必须标记 `quality.quarantined: true`（试题）或保留原图/原 PDF 对照，严禁猜测补全。
> - 四六级听力答案严禁凭选项语义猜测，必须通过三向交叉校验或人工对照原件核验。

## 2. 分场景 OCR 操作步骤

### 2.1 期末真题扫描 PDF（多校 / 多科）

1. 先确认原件已按 `data/final-exam-schools.json` 归位至 `question-bank/期末考试/`（带学校前缀）或 `question-bank/期末考试/<school-id>/`（仅允许 1–2 级目录）。若本机已准备 `.cache/ocr-venv/`，按页与公式两阶段起草：
   ```sh
   .cache/ocr-venv/bin/python experiments/pdf-documents/final_exam_ocr.py pages
   .cache/ocr-venv/bin/python experiments/pdf-documents/final_exam_ocr.py formulas
   .cache/ocr-venv/bin/python experiments/pdf-documents/final_exam_ocr.py formulas --retry
   .venv/bin/python experiments/pdf-documents/publish_final_exams.py --allow-ocr
   ```
2. 对照原扫描 PDF 逐页人工校对，写入 `experiments/pdf-documents/final-exam-reviewed/<paper-id>[-answers|-combined]-<页码>.md`（注意：非 `neu` 学校的 `<paper-id>` **必须带 `<school-id>-` 前缀**，如 `jnu-calculus-2024-2025-fall-1.md`）：
   - 每行一段，成对 `$...$` 包围行内公式，复杂推导/分段函数/对齐环境可使用单行或多行 `$$...$$` 块级公式（含 `align*` / `aligned` / `cases` 等），去除重复页眉、广告和答题区横线；
   - 原卷几何/函数插图不要强转文字，单独一行写成 `![图的说明](pdf:左,上,右,下)`（坐标为原 PDF point，原点左上角，可用 PyMuPDF 检查 `page.rect` 边界，确保矩形完全落在页内）。
3. 若扫描件带明显水印，核查 `data/final-exam-marks/first-page.json` 是否需要登记该原件 `sha256[:16]` 的首页去水印框。
4. （可选）若该套卷同时需要支持 `#/final-exams` 互动答题区，可在校对后按 `zhixing.final-exam-paper.v1` 拆题产出 `data/final-exam-papers/<paper-id>.json`（与同 `<paper-id>` 原卷自动合并为「互动答题 + 原卷阅读」混合卷，详见 [final-exam-paper-schema.md](../knowact-ingest-exams/references/final-exam-paper-schema.md)）。
5. 下一步：转交 [knowact-ingest-exams](../knowact-ingest-exams/SKILL.md) 去掉 `--allow-ocr` 正式发布。

### 2.2 四六级扫描 PDF 与双栏解析 PDF

- **全量文本/OCR 导入（macOS）**：
  ```sh
  swiftc scripts/cet_vision.swift -o .cache/cet_vision
  python3 scripts/import_cet.py --vision .cache/cet_vision --workers 4
  ```
  脚本对每页自动判定：仅当有效字符 `< 80` 或 `\ufffd > 8` 时调用 Vision OCR。
- **双栏解析答案提取（防串行）**：
  1. 在 `scripts/ocr_two_column_batch.py` 的 `TARGETS` 中登记新卷路径与听力解析页码范围；
  2. 运行分栏 OCR，输出证据到 `artifacts/cet-two-column-ocr/<label>.json`：
     ```sh
     .cache/ocr-venv/bin/python scripts/ocr_two_column_batch.py --only <label>
     ```
  3. 运行 fail-closed 合并脚本（自动执行 2024.12 回归测试 + 三向无冲突检查 + 已有套次字节级回归保护）：
     ```sh
     .cache/ocr-venv/bin/python scripts/merge_ocr_answer_keys.py
     ```
- **Linux 无 Vision 环境**：使用本地 OCR（如 PaddleOCR/Tesseract/视觉模型）提取每页文本，按 `[{"text": "...", "method": "ocr"}]` 写入 `dist/cet-content/<sha256前20位>.json`；听力答案经人工核验后直接写入 `dist/data/cet-answer-keys.json`。
- 下一步：转交 [knowact-ingest-exams](../knowact-ingest-exams/SKILL.md)。

### 2.3 扫描习题集 / 教材图片（目标为课程包试题）

1. 将需要保留的示意图、分子结构、电路图、坐标系图像裁切为清晰 PNG/WebP，放入 `tmp/<pack-id>-source/assets/`。
2. OCR 提取题干、选项、答案、解析后，**逐题校验**：
   - 成对 `$` / `$$` 与 LaTeX 语法可被 KaTeX 渲染；
   - 上下标、化学式、负号、分式、根指数、矩阵维度与原图一致；
   - 插图通过 `figures: [{"path": "assets/<name>", "alt": "...", "caption": "..."}]` 挂载。
3. 任何无法 100% 确认原题条件的记录设 `"quality": {"quarantined": true}`；AI 补解设 `"answer": {"md": "...", "origin": "ai"}`。
4. 下一步：转交 [knowact-ingest-questions](../knowact-ingest-questions/SKILL.md)。

### 2.4 扫描版学习资料（目标为 `#/knowledge`，仅限非试卷类）

- **试卷/模拟卷/自测卷的扫描件严禁走本节**，一律走 2.1（期末真题）或 2.2（四六级真题），原档在真题模块对应试卷下作为链接提供。
- 若主要供查阅且版式复杂（大量图表、批注）：**直接保留原始 `.pdf`** 走 [knowact-ingest-materials](../knowact-ingest-materials/SKILL.md)，避免 OCR 破坏版面。
- 若需转成可检索的 Markdown 笔记：OCR 后按 `# 标题` / `## 小节` 整理并核对关键术语与公式，同时建议保留原 PDF 以便对照。

## 3. 交接前自检

- [ ] 无未核验的 OCR 乱码进入正式答案字段。
- [ ] 所有裁切插图文件存在、清晰、方向正确且未裁掉关键标注。
- [ ] 期末卷插图坐标 `pdf:x0,y0,x1,y1` 均在对应 PDF 页面矩形内。
- [ ] 临时 OCR 缓存与脚本仅存放在 `.cache/` 或 `tmp/`。
