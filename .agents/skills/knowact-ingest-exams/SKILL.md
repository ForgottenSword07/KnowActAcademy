---
name: knowact-ingest-exams
description: >-
  Ingest full exam paper sets into KnowAct Academy: university past final exam
  papers under question-bank/期末考试/ via publish_final_exams.py (#/final-exams)
  and CET-4/6 past papers, listening audio sets, waveforms, answer keys, and
  post-exam supplements (#/cet). Use when adding complete exam papers rather
  than standalone topic questions or general study notes.
---

# 套题入库（历年期末真题 / 英语四六级真题与听力套题）

负责将已校对或适配好的整套试卷发布到 `#/final-exams` 或 `#/cet`。若扫描件尚未 OCR/校对或文件名/目录结构不规范，先运行 [knowact-source-ocr](../knowact-source-ocr/SKILL.md) 或 [knowact-source-adapt](../knowact-source-adapt/SKILL.md)。

> [!IMPORTANT]
> **试卷唯一归属与原档链接准则**
> 1. **唯一归属真题模块**：之后所有历年期末/期中真题、模拟卷、自测卷及试卷答案（含整理版与原档 PDF）一律存储到真题模块（`#/final-exams` 或 `#/cet`）对应试卷下，**严禁**再存储或冗余登记到学习资料库（`#/knowledge`、`data/study-materials.json`）。
> 2. **原档在对应试卷下以链接给出**：试卷原档 PDF 随试卷归档在 `question-bank/期末考试/<school-id>/`（经 `publish_exam_sources()` 发布为 `final-exam-source/<sha256[:16]>.pdf`）或 `#/cet` 对应考次下，在真题模块该试卷页内作为原档链接提供查阅/下载；禁止拆出「原档」「整理版」到学习资料库。
> 3. **同卷合流（混合卷优先）**：同时具备原档 PDF 与整理版/结构化题目时，共用同一 `<paper-id>` 合并为混合卷（互动答题 + 原卷阅读 + 原档链接）；若遇无明确学年或自测/模拟卷等暂不契合现有命名或 Schema 的试卷，应扩展真题模块规则（`data/final-exam-schools.json`、`publish_final_exams.py` 或附件字段）再入库，**不得降级写入学习资料**。

## 1. 路径 A：历年期末真题（`#/final-exams`）

### 1.1 原件放置与命名规则
学校与科目映射统一维护在 `data/final-exam-schools.json`（已内置 `neu` 东北大学与预留的 `jnu` 暨南大学，后续扩展只需编辑该文件，无需改动前端硬编码）。

将原扫描 PDF 放入 `question-bank/期末考试/`（或按学校子目录放入 `question-bank/期末考试/<school-id>/`），文件名匹配 `data/final-exam-schools.json` 中登记的学校前缀与科目别名：

```text
[学校前缀]<科目别名><YYYY-YYYY>[春|秋|秋季]期末试卷[(A卷|B卷)][参考答案|答案|+答案|(含答案)][(A卷|B卷)].pdf
```

- **目录层级限制**：仅支持 1 级（`question-bank/期末考试/<文件>.pdf`，此时**必须**带已登记的学校前缀，如 `东大高数(上)...`、`暨大线代...`）或 2 级（`question-bank/期末考试/<school-id>/<文件>.pdf`，子目录名须为已登记的 `school_id`，文件名前缀可省略；若同时填写前缀则必须与目录学校一致，且不支持更深子目录）。
- **`paper_id` 规则**：新学校一律生成 `<school-id>-<subject>-<year>[-(spring|fall)][-(a|b)]`（如 `jnu-calculus-2024-2025-fall`）；仅 `neu` 保留 `legacyUnprefixedIds: true` 以兼容既有 41 套无前缀试卷 ID，**严禁对新学校开启 `legacyUnprefixedIds`，也不得关闭 `neu` 的该标记**。
- **配置表强校验规则（`data/final-exam-schools.json`）**：
  - `format` 必须为 `"zhixing.final-exam-schools.v1"`，`defaultSchool` 必须在 `schools` 中；
  - `schools[].id` 与 `subjects` 键必须符合 `^[a-z][a-z0-9-]*$` 且唯一；
  - 不同学校的 `prefixes` 不能冲突，不同科目的 `aliases` 不能冲突（否则 `publish_final_exams.py` 报错中止）。
- 封面有学期/A·B 卷但文件名未标明：在 `publish_final_exams.py` 的 `COVER_LABELS` 补充。
- 题答合订卷且答案从第 N 页单独开始：在 `SEPARATE_KEYS` 登记起始页码。
- 首页需要去水印：在 `data/final-exam-marks/first-page.json` 按原件 `sha256[:16]` 配置坐标框。

### 1.2 校对稿与自编解答
- 逐页校对稿放 `experiments/pdf-documents/final-exam-reviewed/<paper-id>[-answers|-combined]-<页码>.md`（页码从 1 起算，必须覆盖每份 PDF 的每一页，否则校验报错）。
- 若无官方答案需附自编解答：放 `experiments/pdf-documents/final-exam-solutions/<paper-id>-<页码>.md`（页码须与 `paper` 逐页一致，且该卷不能同时存在 `answers`）。
- 校对稿与自编解答同时支持行内 `$...$` 和单行/多行 `$$...$$` 块级公式（后者发布为显式 `'d'` token，并经 `check_latex.cjs` 按 KaTeX `displayMode: true` 校验）。
- 插图裁切语法（独占一行）：`![图的说明](pdf:左,上,右,下)`（原 PDF point 坐标，原点左上角）。

### 1.3 发布与测试
```sh
source .venv/bin/activate
python3 experiments/pdf-documents/publish_final_exams.py
python3 -m unittest discover -s tests -p "test_final_exams.py"
node --test tests/final-exams.test.mjs
npm run check:bank
```
脚本更新 `data/final-exam-sources.json`（进 Git）、`dist/data/final-exams.json` 与 `dist/final-exams/<id>.<rev>.json`（不进 Git，拆包同步 R2）。前端可通过 `#/final-exams?school=<school-id>` 直达指定学校并持久化最近选择（`localStorage['zhixing.final-exams.school.v1']`）。

### 1.4 扩展到新学校或新科目期末真题
1. 在 `data/final-exam-schools.json` 的 `schools` 或 `subjects` 中新增条目（填写 `id`、`name`、`shortName` 与无冲突的 `prefixes`/`aliases`，新学校勿设 `legacyUnprefixedIds`），前端会基于 `dist/data/final-exams.json` 自动渲染学校切换项与科目筛选标签。
2. 将原件 PDF 放入 `question-bank/期末考试/<school-id>/`（推荐）或根目录带学校前缀，按 `<paper-id>` 补齐逐页校对稿（或提供结构化答题卷，见 1.5 节）后运行 `publish_final_exams.py`、`test_final_exams.py` 与 `tests/final-exams.test.mjs`。
3. 如需在尚未同步 R2 的旧索引下也预留空态学校入口，可同步更新 `src/domain/final-exams.ts` 中的 `RESERVED_FINAL_EXAM_SCHOOLS`（其余学校元数据与空态提示均由 `normalizeFinalExamCatalog` 自动处理，无需改 UI 逻辑）。

### 1.5 结构化互动答题卷（`data/final-exam-papers/<paper-id>.json`）
支持把单套期末真题整理为符合刷题格式（`single` / `multiple` / `boolean` / `fill` / `solution`）的结构化 JSON，接入 `#/final-exams` 的互动答题区（`FinalExamPracticeView`），完整 Schema 与示例见 [references/final-exam-paper-schema.md](./references/final-exam-paper-schema.md)：

- **混合卷**：`<paper-id>` 与既有 PDF 原卷一致（且 `school` 相同），`publish_final_exams.py` 自动合并 `questions` 与原卷 `parts` 并在目录写入 `questionCount`，前端顶部显示「互动答题 / 原卷阅读」切换。
- **纯结构化卷**：无扫描 PDF 原卷时直接放 `data/final-exam-papers/<paper-id>.json`，发布后生成 `parts: {}` 与 `questionCount`，前端直接展示互动答题区。
- **核心约束**：`format` 必须为 `"zhixing.final-exam-paper.v1"`；文件名 stem 与 `id` 一致并遵守学校前缀规则；`school`/`subject` 已登记于 `data/final-exam-schools.json`；题目经 `validate_practice_questions()` 强校验（唯一 `id`、选项与答案匹配、可选 `section`/`number`/`score`/`acceptedAnswers`/`difficulty`/`answerOrigin`/`answerVerified`）。源 JSON 中的 `stem`、`options[].text`、`analysis` 与解答题 `answer` 均按 Markdown+LaTeX 在发布期经 `scripts/rich_markdown.py` 统一编译（支持多行 `$$...$$` / `\[...\]`、自动转义 `<`/`&`，并经 KaTeX 严格校验；客观/填空题 `answer` 保持原始判分键不变）。
- **状态隔离**：作答进度独立保存于 `localStorage['zhixing.final-exams.progress.v1']`（不污染主题库统计/错题/收藏/云同步），手写草稿复用 `zhixing-ink` 并以 `fe:<paper>:<question>` 隔离。
- 完成后同样运行第 1.3 节的 `publish_final_exams.py`、`test_final_exams.py` 与 `tests/final-exams.test.mjs`。

---

## 2. 路径 B：英语四六级真题套卷与听力套题（`#/cet`）

### 2.1 导入原文与音频
原始目录：`四六级原始资料/{四级真题,六级真题}/<YYYY.MM>/{真题PDF,答案解析,听力音频}/`

- **macOS**：
  ```sh
  swiftc scripts/cet_vision.swift -o .cache/cet_vision
  python3 scripts/import_cet.py --vision .cache/cet_vision --workers 4
  ```
- **Linux / 手工增量追加**：将分页文本 JSON（`[{"text": "...", "method": "text"|"ocr"}]`）或 `.mp3` 按内容 SHA-256 前 20 位命名为 `dist/cet-content/<20hex>.{json,mp3}`，并在 `dist/cet-content/catalog.json` 追加记录（`source` 必须全局唯一）。

### 2.2 生成听力音频波形（需本机 `ffmpeg`）
```sh
python3 scripts/cet_waveforms.py
```
更新 `dist/data/cet-waveforms.json`。

### 2.3 构建可判分听力套题
- 严禁猜测答案。人工核验过的 25 位 `A–D` 听力答案登记到 `dist/data/cet-answer-keys.json`（键为真题 `dist/cet-content/<20hex>.json` 的 20 位前缀）：
  ```json
  "<20位paper_id>": {
    "listening": "DACBDABBCDBDAACBCACADCDAB",
    "reading": "<可选30位阅读答案>",
    "source": "2025年6月四级第1套 · 官方答案速查核验"
  }
  ```
- 双栏解析 PDF 可先走 [knowact-source-ocr](../knowact-source-ocr/SKILL.md) 第 2.2 节的 `ocr_two_column_batch.py` + `merge_ocr_answer_keys.py`。
- 重建听力套题目录：
  ```sh
  python3 scripts/build_cet_listening_sets.py
  ```
  验证输出中的套题总数与带音频套数，并运行 `node --test tests/cet*.test.mjs`。

### 2.4 考后临时回忆 / 外部链接补充
尚无完整原卷 PDF 的最新场次，可直接在 `dist/cet6-supplements.mjs` 补充场次、外部解析链接与快速对答案键（此文件进 Git）。

## 3. 收口与发布

回到 [knowact-content-router](../knowact-content-router/SKILL.md) 第 3 节执行 `check:bank`、`typecheck`、全量单测、`build:split`、`verify:split`、文档同步与 R2 同步。
