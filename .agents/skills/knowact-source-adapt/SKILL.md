---
name: knowact-source-adapt
description: >-
  Adapt pre-formatted or structured third-party sources whose schema, file
  format, or naming conventions do not yet match KnowAct Academy (e.g. CSV,
  XLSX, third-party JSON, Anki decks, Chaoxing/RainClassroom exports, DOCX
  files with embedded images or auto-numbering, or arbitrarily named exam
  PDFs). Use when data is already structured or formatted but needs schema
  mapping or format conversion before ingestion.
---

# 已有格式化但暂不契合项目的源适配（Schema / 格式转换）

适用于材料已有结构或排版，但**不能直接喂给本项目脚本**的场景。核心策略：**先诊断不兼容点 → 在 `tmp/` 写可复现的一次性转换脚本 → 抽样与全量字段校验 → 交给目标入库 Skill**。

## 1. 常见不兼容源与适配策略

| 不契合的表现 | 根本原因（项目约束） | 标准适配方案 |
| --- | --- | --- |
| **第三方题库导出**（JSON / CSV / XLSX / TSV / Anki / 超星 / 雨课堂 / 刷题网站导出） | 字段名、题型枚举、选项结构、章节树、图片路径与 `import_course_pack.py` 或 `final-exam-paper.v1` 不一致 | 按目标形态二选一：① 按章刷题库 → 在 `tmp/adapt_<id>.py` 输出 `tmp/<id>-source/{meta.json,taxonomy.json,questions.jsonl,assets/}`；② 整套历年期末真题（互动答题卷）→ 输出 `data/final-exam-papers/<paper-id>.json`（`zhixing.final-exam-paper.v1`，无需伪造 PDF 原卷，详见 [final-exam-paper-schema.md](../knowact-ingest-exams/references/final-exam-paper-schema.md)） |
| **含图片/图形/自动编号的 `.docx` 学习资料** | `scripts/read_study_document.py` 检测到 `drawing`/`pict`/`object`/`altChunk`/`numPr` 会显式拒绝，防止内容静默丢失 | **二选一**：① 若图文并重或排版固定，用 LibreOffice 导出为 `.pdf` 作为 PDF 资料登记；② 若需网页流式阅读，用 Pandoc/Python 转为 `.md`（自动编号展开为 Markdown 列表；若含图片注意学习资料当前不自动复制 MD 本地图片，优先方案 ①） |
| **`.doc` / `.rtf` / `.pptx` / `.epub` / HTML 资料** | `scripts/study_sources.py` 仅支持 `{.pdf, .md, .docx, .txt}` | 转换为 `.pdf`（保版式）或 `.md`（纯文本阅读），原件留在 `tmp/` 不放进 `question-bank/` |
| **公式定界符/HTML 标签不契合** | 课程包导入器期望 Markdown + `$...$`/`$$...$$`/`\(...\)`/`\[...\]`，对 HTML 实体会转义 | 清洗第三方 HTML（`<p>`/`<br>`/`<img>`/`<sup>`/`<sub>`）为干净 Markdown 与 LaTeX；把 `<img>` 下载/提取到 `assets/` 并改写为 `figures[]` |
| **期末真题 PDF 命名、学校归属或合订结构不符** | `publish_final_exams.py` 依据 `data/final-exam-schools.json` 强校验学校目录/前缀、科目别名、目录深度（仅 1–2 级）与题答分界 | 先核对或补充 `data/final-exam-schools.json`；优先归入 `question-bank/期末考试/<school-id>/`（可省文件名前缀，严禁建 3 级子目录或前缀与目录学校冲突），按 `<科目别名><YYYY-YYYY>[春|秋|秋季]期末试卷...pdf` 重命名；合订卷记录答案起始页供写入 `SEPARATE_KEYS`。**若为无明确学年、模拟卷或自测卷等暂不匹配正则的试卷，须扩展真题管线规则再入库，严禁降级写入学习资料（`data/study-materials.json`）**，原档统一在真题模块对应试卷下以链接给出 |
| **四六级目录扁平/文件名无套次标识** | `import_cet.py` 依赖 `<四级真题|六级真题>/<YYYY.MM>/<类别>/` 目录层级，`build_cet_listening_sets.py` 按 `第[123一二三]套` 或 `_\d.pdf` 匹配音频 | 整理到规范三级目录，并在文件名补齐套次标识（不要改动文件二进制内容以外的校验依据） |

## 2. 第三方题库 → 课程包标准映射清单

编写 `tmp/adapt_<pack-id>.py` 时，逐项核对以下 8 个必填映射（完整 Schema 见 [course-pack-schema.md](../knowact-ingest-questions/references/course-pack-schema.md)）：

1. **ID 稳定性与去重**：
   - 生成确定性题号（如 `<pack-id>-<chapter>-<seq>` 或原平台稳定 ID 加前缀），**严禁使用随机 UUID**（否则二次重导会破坏用户历史进度）；
   - 不得与主库（`s-*`、`u-*`）或其他课程包冲突。
2. **题型映射**：
   - 单选 → `single`；多选 → `multiple`；判断 → `boolean`；填空 → `fill`；计算/简答/论述/证明 → `solve` 或 `proof`。
3. **选项归一化**：
   - 将字典、字符串数组或带前缀 `"A. ..."` 的选项统一为 `[{"id": "A", "md": "..."}]`，去除选项正文里重复的 `"A."` 字母前缀；
   - 确保选项数量 `>= 2`、ID 唯一、正文非空。
4. **答案与判分值分离**：
   - `single`：`answer.md` 必须精确等于某个选项 `id`（如 `"B"`），不能夹带 `"选B，因为..."`（解析放 `solution.md`）；
   - `multiple`：`answer.md` 为 JSON 数组字符串（`'["A","C"]'`）或逗号分隔 ID（`"A,C"`），且每项均存在于选项中；
   - `boolean`：用 `"true"` / `"false"`（默认自动补「正确」/「错误」选项）；
   - `fill`：主答案放 `answer.md`，等价变体放顶层 `acceptedAnswers: [...]`。
5. **章节树与 `kp_ids`**：
   - 从源数据的章/节/标签构建 `taxonomy.json`（`level: 1` 为章，`level: 2` 带 `parent_id` 为节）；
   - 每题 `tags.kp_ids` 至少包含一个存在于 `taxonomy.json` 的节点 ID。
6. **难度归一化**：
   - 映射为整数 `1–5`（`1–2` → `easy`，`3` → `medium`，`4–5` → `hard`）。
7. **图片本地化**：
   - 将内嵌 base64、外链图片或本地相对路径图片统一落盘到 `tmp/<pack-id>-source/assets/`，计算并写入 `sha256`（可选但推荐），在对应 `stem`/`options`/`answer`/`solution` 中通过 `figures[]` 引用。
8. **脏数据隔离**：
   - 原导出中缺失答案、答案不在选项中、图片 404 或题干截断的记录，**不要丢弃也不要硬修**，设 `"quality": {"quarantined": true}` 并记录原因到 `tmp/<pack-id>-adapt-report.json`。

## 3. 适配脚本编写与干跑验证

1. 转换脚本与中间报告一律放在 `tmp/`，不进入 Git 跟踪。
2. 运行转换脚本后，至少执行三项自检：
   - 统计源记录总数 vs 成功转换数 vs 隔离数，确保无静默丢题；
   - 校验每行 `questions.jsonl` 均可 `json.loads`、无重复 `id`、所有 `figures[].path` 在 `assets/` 中存在；
   - 随机抽检至少 5 题（覆盖每种题型及含公式/插图的题），人工核对题干、选项、答案、解析与原源一致。
3. 交接给对应入库 Skill：
   - 资料 → [knowact-ingest-materials](../knowact-ingest-materials/SKILL.md)
   - 试题 → [knowact-ingest-questions](../knowact-ingest-questions/SKILL.md)
   - 套题 → [knowact-ingest-exams](../knowact-ingest-exams/SKILL.md)
