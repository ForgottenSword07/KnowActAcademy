# 题库与资料库扩充指南

> 更新：2026-12-30 · 适用于新版 Vite 前端与 Cloudflare Pages + R2 拆分部署架构
>
> **AI Agent 技能配套**：本文档已拆分为工作区技能组（`.agents/skills/knowact-*`，共 10 个按「源形态 × 内容形态」正交拆分的 Skill），由 [knowact-content-router](../.agents/skills/knowact-content-router/SKILL.md) 统一分诊并串联执行。目录结构、发现机制与维护规范见[第 7 节](#7-ai-agent-skills-配置与维护说明)。

本文档汇总知行Hub全部 **5 类静态内容与增强层**的扩充路径、数据格式、校验脚本与发布流程，便于在遵守兼容性红线的前提下持续增加新科目、新资料、历年真题和四六级内容。

---

## 0. 扩充路径总览（先查表再动手）

| 你想扩充的内容 | 对应入口 | 推荐管线 | 主要改动/生成路径 | 进 Git？ | 改变 `bank.revision`？ | 需同步 R2？ |
| --- | --- | --- | --- | --- | --- | --- |
| **新增学科题库 / 已有科目扩展新教材**（如普化、高数新教材等） | `#/practice`、`#/compose`、`#/spaced` | 课程包管线（`import_course_pack.py`，扩展时加 `--extends`） | `data/packs/<id>/pack.json` + `assets/` | **是** | **是**（合并出新 `pdf-*`；不删 ID 时进度恢复前向兼容） | **是** |
| **新增学习资料 / 讲义 / 总结 / 公式汇总（非试卷类）** | `#/knowledge` | 知识库索引（`index_knowledge.py`） | `question-bank/...` + `data/study-materials.json` + `data/knowledge-sources.json` + `dist/data/knowledge.json` | 登记表进 Git，原件与 `dist/data/` 不进 Git | 否 | **是** |
| **新增/编辑数学小节知识卡** | `#/knowledge` | 小节卡片生成（`section_knowledge.py`） | `data/section-knowledge.json` → `dist/section-knowledge.mjs` | **是** | 否 | 否（前端壳随 Pages 发布） |
| **新增历年期末 / 模拟 / 自测真题试卷（含原档链接）** | `#/final-exams` | 期末卷发布（`publish_final_exams.py`） | `question-bank/期末考试/` + `experiments/pdf-documents/final-exam-reviewed/` + `data/final-exam-papers/` + `data/final-exam-sources.json` + `dist/final-exams/` | 校对稿、结构化卷与来源登记进 Git，PDF 与 `dist/final-exams/` 不进 Git | 否 | **是** |
| **新增英语四六级真题 / 听力 / 写译笔记** | `#/cet` | 四六级管线（`import_cet.py` 等） | `四六级原始资料/` → `dist/cet-content/` + `dist/data/cet-*.json` + `dist/cet6-supplements.mjs` | 仅 `cet6-supplements.mjs` 进 Git，其余大文件不进 Git | 否 | **是** |
| **补充数学主库解析 / 清晰公式 / 新增数学题** | `#/practice` | 编辑层脚本或课程包/转写管线 | `data/supplemental-analysis.json` / `data/readable-formulas.json` / 独立课程包 | **是** | 编辑层否；改主库/课程包是 | 改主库/课程包时**是** |

> [!IMPORTANT]
> **必须遵守的五条红线**
> 1. **禁止往数学主库（`dist/data/bank.json`）塞入非数学科目**：新科目一律走课程包（`data/packs/<id>/`）。
> 2. **禁止随意更改已有题号、章节 ID、资料 ID、期末卷 ID**：学习记录、错题本、收藏、手写笔迹（`zhixing-ink`）与云端同步都以这些 ID 为主键。
> 3. **保持 `revision` 为 `pdf-` + 16 位十六进制**：云端同步后端校验此格式。
> 4. **扩充任何数据或媒体后，不能只运行 `npm run build:pages`**：主站仅包含前端轻壳（约 10 MiB），全部 14 类数据/媒体资产托管在 R2（`assetsBase`），必须走拆包构建并增量同步 R2（见第 6 节）。
> 5. **禁止在学习资料中存储试卷，试卷与原档一律归入真题模块**：之后所有历年期末/期中真题、模拟卷、自测卷及试卷答案（含整理版与原档 PDF）一律存入真题模块（`#/final-exams` 或 `#/cet`）对应试卷下，原档在对应试卷页内作为链接给出（如 `final-exam-source/<sha256[:16]>.pdf`）；学习资料库（`#/knowledge`、`data/study-materials.json`）仅收录非试卷类讲义、总结、公式汇总与指南。混合批次必须先拆分分流，遇暂不匹配命名/Schema 的试卷应扩展真题管线而非降级写入学习资料。

---

## 1. 新增学科题库：课程包管线（推荐主力路径）

适合为任何新学科（或现有学科的独立补充题库）增加可刷题、可组卷、可间隔复习、可离线下载的题目。**无需修改任何前端代码**，导入并构建后即可在刷题练习、自定义组题、间隔复习、错题回顾、我的收藏和离线题库中自动出现。

> 现存范例与普通化学说明另见 [COURSE_PACKS.md](COURSE_PACKS.md)。

### 1.1 准备源目录

新建临时源目录（例如放在被 `.gitignore` 忽略的 `tmp/<pack-id>-source/`），结构如下：

```text
tmp/<pack-id>-source/
├── meta.json         # 课程元数据
├── taxonomy.json     # 章节与知识节点树（支持两级）
├── questions.jsonl   # 每行一道题（UTF-8 JSON Lines）
└── assets/           # 题目/选项/答案/解析引用的图片（文件名须与 figures[].path 的文件名一致）
```

#### `meta.json` 最小示例

```json
{
  "code": "010203",
  "name": "大学物理",
  "description": "力学、热学、电磁学、光学与近代物理练习库。",
  "known_notes": [
    "部分计算题参考答案由 AI 推导，请在界面标注并对照教材核实。"
  ]
}
```

#### `taxonomy.json` 最小示例

- `level: 1` 为顶层章，`chapter_ref` 会自动拼在章名前（例如 `"第1章 质点运动学"`）。
- `level: 2`（或其他非 1 层级且带 `parent_id`）会挂载为对应章的子节。

```json
{
  "nodes": [
    { "id": "phy.mechanics", "level": 1, "chapter_ref": "第1章", "name": "质点力学" },
    { "id": "phy.mechanics.kinematics", "level": 2, "parent_id": "phy.mechanics", "name": "运动学方程" },
    { "id": "phy.mechanics.newton", "level": 2, "parent_id": "phy.mechanics", "name": "牛顿运动定律" }
  ]
}
```

#### `questions.jsonl` 字段说明与各题型示例

每行一个 JSON 对象，支持 5 种题型（`scripts/import_course_pack.py` 中的 `TYPE_MAP`）：

| `type` 输入值 | 站点题型 | 判分方式 | `options` 要求 | `answer.md` 格式 |
| --- | --- | --- | --- | --- |
| `single` | 单选题 | 自动判分 | 至少 2 项，ID 不重复 | 单个选项 ID（如 `"B"`） |
| `multiple` | 多选题 | 自动判分 | 至少 2 项，ID 不重复 | JSON 数组字符串（`'["A","C"]'`）或逗号/空格分隔（`"A, C"`） |
| `boolean` | 判断题 | 自动判分 | 可省略（默认 `true`/`false` 对应「正确」/「错误」） | `"true"` 或 `"false"`（或自定义选项 ID） |
| `fill` | 填空题 | 自动判分（支持 `acceptedAnswers` 等价答案） | 无需 | 标准答案文本 |
| `solve` / `proof` | 解答题（`solution`） | 展示参考解答后自评（支持文字或手写板） | 无需 | Markdown + LaTeX 解答正文 |

单选 / 填空 / 解答题示例（每条在 `.jsonl` 中占**一行**，下方为可读性展开）：

```json
{
  "id": "phy-01-0001",
  "type": "single",
  "stem": {
    "md": "一质点沿 $x$ 轴运动，运动方程为 $x = 2t^2 - 4t$（SI），则 $t = 2\\,\\text{s}$ 时的瞬时速度为：",
    "figures": [
      { "path": "assets/fig-01.png", "alt": "质点运动示意图", "caption": "图 1-1", "sha256": "<可选，填写后会强校验>" }
    ]
  },
  "options": [
    { "id": "A", "md": "$0\\,\\text{m/s}$" },
    { "id": "B", "md": "$4\\,\\text{m/s}$" },
    { "id": "C", "md": "$8\\,\\text{m/s}$" },
    { "id": "D", "md": "$-4\\,\\text{m/s}$" }
  ],
  "answer": { "md": "B", "origin": "official" },
  "solution": { "md": "由 $v = \\frac{dx}{dt} = 4t - 4$，代入 $t = 2$ 得 $v = 4\\,\\text{m/s}$。" },
  "tags": {
    "kp_ids": ["phy.mechanics.kinematics"],
    "difficulty": 2,
    "keywords": ["速度", "求导"]
  },
  "quality": { "quarantined": false },
  "source": {
    "ref": "教材第1章 习题 1-1",
    "batch": "2026-12",
    "rights": "school-internal",
    "url": ""
  }
}
```

关键转换规则（来自 `scripts/import_course_pack.py`）：
- **章节归属**：取 `tags.kp_ids` 中第一个存在于 `taxonomy.json` 的节点 ID；若全部缺失则回落到第一章。
- **难度映射**：`tags.difficulty` `1–2` → `easy`，`3` → `medium`，`4–5` → `hard`。
- **Markdown 与公式**：支持段落、无序列表、表格、加粗/斜体/行内代码；`$...$`、`$$...$$`、`\(...\)`、`\[...\]` 原样保留给 KaTeX 渲染。
- **插图路径**：`figures[].path` 只需文件名存在于 `<source>/assets/`，导入后自动复制到 `data/packs/<id>/assets/` 并记录 SHA-256，构建时发布到 `course-pack-assets/<id>/` 并自动写入离线清单。
- **质量隔离**：`quality.quarantined: true` 默认跳过；若传 `--include-quarantined` 则并入并标记 `answerVerified: false`（仅供查阅、不计入评分）。
- **AI 答案提示**：若 `answer.origin` 为 `"ai"`，前端答题反馈会自动标注为 AI 参考推导而非官方标准答案。
- **等价答案**：填空题可在顶层提供 `"acceptedAnswers": ["4 m/s", "4m/s"]`。

### 1.2 执行导入与验证

```sh
source .venv/bin/activate
# 新增独立学科
python3 scripts/import_course_pack.py tmp/<pack-id>-source --id <pack-id> --symbol P

# 为已有科目扩展新教材（calculus / linear / chemistry 等）
python3 scripts/import_course_pack.py tmp/<pack-id>-source --id <pack-id> --symbol ∫ \
  --extends calculus --textbook-id jnu --textbook-name "微积分（暨大版）" \
  --school jnu --default-textbook-name "NEUMath"
```

- `--id`：仅允许 `[a-z0-9][a-z0-9-]*`，不得与数学主库（`calculus`、`linear`）或已有课程包重复。
- `--symbol`：科目卡片短符号（如 `C`、`P`）。
- `--extends` / `--textbook-id` / `--textbook-name` / `--school` / `--default-textbook-name`：扩展已有科目为多教材（`--textbook-id` 不能为 `default`；章节 ID 自动加 `<textbook-id>-` 前缀；构建期默认教材名：`calculus` / `linear` → `NEUMath`、`chemistry` → `普通化学原理`，其余科目 → `默认`）。
- 脚本采用**原子替换**：先在临时目录生成并通过 `validate_pack` 校验所有题号、章节引用与图片 SHA-256，全部通过才替换 `data/packs/<id>/`。

导入完成后：
1. 检查 `data/packs/<id>/pack.json` 与 `data/packs/<id>/assets/`（这两部分**需要提交到 Git**）。
2. 按第 6 节执行测试、拆包构建、校验与 R2 同步。
3. 同步更新 [COURSE_PACKS.md](COURSE_PACKS.md) 顶部表格、[README.md](../README.md)、[README.en.md](../README.en.md) 与 [REVIEW.md](REVIEW.md)。

> [!WARNING]
> **课程包的两个边界**：
> 1. 新增或重导课程包会改变站点 `revision`；`zhixing.progress-backup.v1` 轻量进度备份与云同步已支持在同为 `pdf-*` 的托管题库扩展后前向兼容恢复（只要不删已有 `questionId` 且引用题目全部存在）。
> 2. 数学小节知识卡（`data/section-knowledge.json`）只覆盖数学主库小节；课程包的知识点讲义建议走第 2 节「学习资料库」补充。

---

## 2. 扩充学习资料库（`#/knowledge`）

学习资料页包含三类内容：**通用学习资料**、**习概配对笔记**和**数学小节知识卡**。所有原始学习资料都放在 `question-bank/` 下，由 `scripts/study_sources.py` 与 `scripts/check_bank.py` 强制登记与 SHA-256 校验——**未登记的文件会直接阻断构建**。

> [!IMPORTANT]
> **边界准则：禁止在学习资料中存储试卷**
> 历年期末/期中真题、模拟卷、自测卷及其参考答案（无论原档 PDF 还是整理版 Markdown）**一律不得**再写入 `data/study-materials.json` 或放进学习资料分类目录，而必须归入真题模块（第 3 节 `#/final-exams` 或第 4 节 `#/cet`）对应试卷下，原档在其中作为链接给出。学习资料库仅用于存放课程讲义、知识点总结、公式汇总、指南与笔记；同一批资料若同时包含总结与试卷，须先拆分分流。

### 2.1 路径 A：新增通用学习资料（讲义 / 指南 / 课程笔记）

支持 `.pdf`、`.md`、`.docx`、`.txt` 四种格式：

1. **放置原件**：将文件放到 `question-bank/` 下的子目录（例如 `question-bank/其他/` 或新建 `question-bank/大学物理/`，不要放在 `question-bank/习概/` 或 `question-bank/期末考试/`）。文件名不要以 `.` 或 `~$` 开头。
2. **在 `data/study-materials.json` 登记**：

   ```json
   {
     "materials": [
       {
         "path": "question-bank/其他/新资料名称.md",
         "category": "开发工具",
         "title": "可选：自定义展示标题（默认取去扩展名的文件名）"
       }
     ]
   }
   ```

   - `path`：相对于仓库根目录的 POSIX 路径，必须在 `question-bank/` 内。
   - `category`：必填。新版前端 `src/infra/knowledge.ts` 会自动按 `category` 分组展示，**无需改前端代码**即可出现新分组。
   - `original`：可选。当同一份非试卷资料同时存在整理版（`.md`）和原档（`.pdf`）时，在整理版条目中填写 `"original": "question-bank/.../原档.pdf"` 并保持两者 `category` 一致；`scripts/index_knowledge.py` 会自动将其合并为单条资料并在阅读页内提供「原 PDF · 第 1 页」链接，不再拆出独立的「原档 / 整理版」分类或重复条目。
   - `id`：首次登记可省略，运行索引脚本后会自动按路径哈希生成 `ks-<12位十六进制>`；建议把生成的 `id` 回写固化到 `data/study-materials.json`（之后不得修改已有资料的 `id`，否则收藏与已读记录会失联）。

3. **各格式转换注意事项**：
   - `.md`：支持 Markdown 表格、围栏代码块、列表及 KaTeX 公式；自动提取 `h1–h6` 生成目录。
   - `.pdf`：不拆正文，直接以 PDF 汇编资料形式发布至 `knowledge-source/<id>.pdf`，支持全文检索与页内打开。
   - `.txt`：按纯文本 `<pre>` 原样转义展示，命令与尖括号不会被当成 HTML。
   - `.docx`：由 `scripts/read_study_document.py` 解析纯文字结构（标题、段落、表格、列表、`CodeBlock`/`PromptText` 样式、外部超链接）。**若 Word 文档包含图片、绘制对象、嵌入对象或自动编号（`drawing`/`pict`/`object`/`altChunk`/`numPr`），脚本会明确报错拒绝转换**——此时请先将 `.docx` 导出为 `.pdf` 或转为 `.md` 后再登记。

4. **生成索引并检查**：

   ```sh
   source .venv/bin/activate
   python3 scripts/index_knowledge.py
   npm run check:bank
   ```

   脚本会更新 `data/knowledge-sources.json`（进 Git）与 `dist/data/knowledge.json`（不进 Git，构建时同步至 R2）。

### 2.2 路径 B：扩充习概章节配对笔记（`question-bank/习概/`）

`scripts/index_knowledge.py` 会自动扫描 `question-bank/习概/` 下的 `.md` 与 `.pdf`（无需写入 `data/study-materials.json`）：

- **章节配对目录**：每个子文件夹内须满足 **1 份 `.md` 严格配对 1 份 `.pdf`**（否则报错）。
- **Markdown 切分规则**：每个一级标题（`# 标题`）切为一篇独立文章，第一个 `#` 之前不能有未分类正文；脚本会在配对 PDF 中自动搜索标题定位起始页码。
- **独立汇编 PDF**：未与 `.md` 位于同一子目录的 `.pdf` 自动归为「汇编资料」。
- 改动后同样运行 `python3 scripts/index_knowledge.py && npm run check:bank`。

### 2.3 路径 C：维护数学小节知识卡（`data/section-knowledge.json`）

小节知识卡与数学主库（`dist/data/bank.json`）的全部 182 个小节严格 1:1 对应（增删数学主库小节时必须同步维护）：

- 每条卡片包含必填字符串（≥8 字）：`overview`、`formula`、`condition`、`example`、`warning`、`method`；至少 2 步 `steps`；可选 `exercises`（`type` 仅允许 `填空` / `解答` / `判断`，含 `prompt` 与 `solution`）。
- 编辑 `data/section-knowledge.json` 后运行：

  ```sh
  python3 scripts/section_knowledge.py
  python3 scripts/section_knowledge.py --check
  ```

  生成的 `dist/section-knowledge.mjs` 需随 `data/section-knowledge.json` 一起提交到 Git。

---

## 3. 扩充历年期末真题库（`#/final-exams`）

期末真题采用「原始扫描 PDF（用于原卷对照、去水印渲染与**试卷内原档链接**） + 逐页校对 Markdown（用于清晰文字与 KaTeX 渲染） + 可选结构化互动答题 JSON（`data/final-exam-papers/`）」多轨融合机制，由 `scripts/final_exam_sources.py` 强制校验每份原件的每一页都被完整转写。

> [!IMPORTANT]
> **试卷唯一归属与原档链接准则**
> - 所有高校课程期末/期中真题、模拟卷、自测卷及其整理版、原档 PDF 均统一收纳到 `#/final-exams` 对应试卷下，**不得**在 `#/knowledge`（`data/study-materials.json`）中存储或重复登记。
> - 原档 PDF 随试卷存入 `question-bank/期末考试/<school-id>/`，构建期由 `publish_exam_sources()` 自动发布至 `final-exam-source/<sha256[:16]>.pdf`，在对应试卷页内作为原档链接提供查阅/下载；同时拥有整理版/结构化题目的试卷优先共用同一 `<paper-id>` 合并为混合卷。
> - 若遇到无明确学年或自测/模拟卷等暂不契合现有命名或 Schema 的试卷，应扩展本模块配置与解析规则后再入库，严禁降级塞入学习资料库。

### 3.1 新增高数（上）/ 线代期末试卷的标准流程

1. **放置原件 PDF**：学校与科目配置统一维护在 `data/final-exam-schools.json`（已内置 `neu` 东北大学与预留的 `jnu` 暨南大学）。将 PDF 放到 `question-bank/期末考试/`（或 `question-bank/期末考试/<school-id>/` 子目录），文件名需符合 `experiments/pdf-documents/publish_final_exams.py` 基于该配置编译的规则：

   ```text
   [学校前缀](高数(上)|线代)<YYYY-YYYY>[春|秋|秋季]期末试卷[(A卷|B卷)][参考答案|答案|+答案|(含答案)][(A卷|B卷)].pdf
   ```

   例如：`东大高数(上)2025-2026期末试卷(B卷).pdf`、`question-bank/期末考试/jnu/高数(上)2025-2026秋期末试卷.pdf`。
   - 放在根目录时必须带学校前缀；放在 `<school-id>/` 子目录时可省略前缀（若同时存在须一致）。新学校自动生成 `<school-id>-` 前缀的 `paper_id`（`neu` 通过 `legacyUnprefixedIds: true` 保留既有 ID）。
   - 若文件名未写明学期/A·B卷但封面有标注，在 `publish_final_exams.py` 的 `COVER_LABELS` 中补充。
   - 若为题答合订卷且答案从第 N 页单独开始，在 `SEPARATE_KEYS` 中登记起始页码。
   - 若原件带水印需要清洁渲染，可在 `data/final-exam-marks/first-page.json` 中按 `sha256[:16]` 配置首页水印区域。

2. **编写逐页校对稿（或先用本地 OCR 起草）**：
   - 校对稿路径：`experiments/pdf-documents/final-exam-reviewed/<paper-id>[-answers|-combined]-<页码>.md`（页码从 1 起算；合订卷拆出的答案沿用原 PDF 页码，例如 `calculus-2003-2004-answers-3.md`）。
   - 若无官方答案但要附自编解答：放到 `experiments/pdf-documents/final-exam-solutions/<paper-id>-<页码>.md`（须与题面页码一一对应，且该卷不能已有 `answers`）。
   - **格式规范**：
     - 每行一段；数学公式用成对 `$...$` 包围（独占一行的公式自动按行间公式渲染）。
     - 需从原 PDF 裁切插图时单独一行写：`![图的说明](pdf:左,上,右,下)`（坐标单位为 PDF point，原点在左上角，例如 `![区域示意图](pdf:42,421,249,539)`）。
   - 若本机已配 OCR 环境，可先生成草稿再人工校对：

     ```sh
     .cache/ocr-venv/bin/python experiments/pdf-documents/final_exam_ocr.py pages
     .cache/ocr-venv/bin/python experiments/pdf-documents/final_exam_ocr.py formulas
     .cache/ocr-venv/bin/python experiments/pdf-documents/final_exam_ocr.py formulas --retry
     .venv/bin/python experiments/pdf-documents/publish_final_exams.py --allow-ocr
     ```

3. **正式发布与单测校验**：

   ```sh
   source .venv/bin/activate
   python3 experiments/pdf-documents/publish_final_exams.py
   python3 -m unittest discover -s tests -p test_final_exams.py
   npm run check:bank
   ```

   脚本会自动更新 `data/final-exam-sources.json`（进 Git）、`dist/data/final-exams.json` 与 `dist/final-exams/<id>.<rev>.json`（不进 Git，构建时同步至 R2）；`build_static.py` 构建时还会把原卷 PDF 与去水印页面图发布到 `final-exam-source/`。

### 3.2 扩展到新学校或新科目（如暨南大学 / 普通化学 / 大学物理）

当前期末真题管线已通过 [data/final-exam-schools.json](../data/final-exam-schools.json) 解耦学校与科目硬编码（已预留 `jnu` 暨南大学选项）：

1. 在 `data/final-exam-schools.json` 的 `schools` 或 `subjects` 中补充条目（`id`、`name`、`prefixes`/`aliases`）。
2. 将原卷 PDF 放入 `question-bank/期末考试/<school-id>/`（或根目录带学校前缀），编写逐页校对稿并运行 `publish_final_exams.py`；新版前端 [FinalExamsPage.tsx](../src/features/final-exams/FinalExamsPage.tsx) 会自动读取 `dist/data/final-exams.json` 生成学校切换器与科目筛选按钮。
3. 如需在旧版 R2 索引未同步前也显示预留学校空态入口，可同步更新 [src/domain/final-exams.ts](../src/domain/final-exams.ts) 中的 `RESERVED_FINAL_EXAM_SCHOOLS`。

### 3.3 预留：符合刷题格式的真题互动答题区（`data/final-exam-papers/`）

当某套历年真题已整理为符合刷题练习题型格式（`single` / `multiple` / `boolean` / `fill` / `solution`）的结构化 JSON 时，可放入 `data/final-exam-papers/<paper-id>.json`：

- 文件顶层格式：`format: "zhixing.final-exam-paper.v1"`、`id`（与文件名一致）、`school`、`subject`、`year`、`term`、`version`、可选 `title`，以及非空 `questions` 数组（每题字段与课程包/刷题格式一致，支持可选 `section`、`number`、`score`、`acceptedAnswers`、`answerOrigin`、`answerVerified`）。
- 支持两种形态：**混合卷**（`paper-id` 与既有 PDF 原卷相同，合并写入 `questions` 与目录 `questionCount`，前端顶部提供「互动答题 / 原卷阅读」切换）与**纯结构化卷**（无原卷 PDF，`parts: {}`，仅提供互动答题区）。
- 作答进度独立保存在浏览器 `localStorage['zhixing.final-exams.progress.v1']`，不写入主题库统计、错题本、收藏与云端进度同步；手写草稿复用独立 `zhixing-ink` 存储并按规范化 ID（`fe:<paper>:<question>`）隔离。

---

## 4. 扩充英语四六级资料库（`#/cet`）

四六级模块由「原文/音频索引 + 听力波形 + 可判分听力套题 + 写译学习笔记 + 考后补充」五部分组成，原始资料目录 `四六级原始资料/` 位于仓库根路径且已加入 `.gitignore`。

### 4.1 原始资料目录约定

```text
四六级原始资料/
├── 四级真题/
│   └── 2025.06/
│       ├── 真题PDF/           # 真题卷（文件名含「第1套」或 `_1.pdf` 便于匹配音频）
│       ├── 答案解析/           # 解析 PDF/Word
│       └── 听力音频/           # .mp3 音频
├── 六级真题/
│   └── 2025.06/
│       ├── 真题PDF/
│       ├── 答案解析/
│       └── 听力音频/
└── 翻译与写作（每日更新）/     # 写译学习笔记 Markdown（二级路径自动归类为「学习笔记」）
    ├── 四级写作积累.md
    ├── 写作积累.md
    └── 翻译积累.md
```

### 4.2 四步增量构建流程

#### 第 1 步：导入真题、音频与笔记原文

`scripts/import_cet.py` 会按内容 SHA-256 去重生成 `dist/cet-content/<sha256前20位>.{json,mp3}` 并重建 `dist/cet-content/catalog.json`：

- **macOS 环境**（扫描版 PDF 走系统 Vision OCR）：

  ```sh
  swiftc scripts/cet_vision.swift -o .cache/cet_vision
  python3 scripts/import_cet.py --vision .cache/cet_vision --workers 4
  ```

- **Linux / 无 Vision 环境**：`import_cet.py` 默认只在文本层少于 80 字或大量乱码时调用 `--vision`（以及对 `.doc/.docx/.rtf` 调用 macOS `textutil`）。在 Linux 上导入纯文本型 PDF、`.md`、`.txt` 和 `.mp3` 时，可直接以文本提取或自行生成符合 `[{"text": "...", "method": "text"}]` 格式的 `dist/cet-content/<20位hex>.json`，并在 `dist/cet-content/catalog.json` 中追加条目（须保证 `source` 唯一且非空、`text` 符合 `./cet-content/<20位hex>.json`）。

#### 第 2 步：重新生成听力音频波形（需本机安装 `ffmpeg`）

```sh
python3 scripts/cet_waveforms.py
```

更新 `dist/data/cet-waveforms.json`，为 `dist/cet-papers/` 和 `dist/cet-content/` 下所有 `.mp3`/`.m4a` 生成 96 点振幅预览。

#### 第 3 步：更新听力可判分套题（`dist/data/cet-listening-sets.json`）

`scripts/build_cet_listening_sets.py` 遵循**绝不猜测答案**原则，仅接受四类可复现来源：
1. **手工核验登记（最稳妥）**：在 `dist/data/cet-answer-keys.json` 中按 `paper_id`（即真题在 `dist/cet-content/` 下的 20 位文件名前缀）写入 25 位 `A–D` 听力答案及来源说明：

   ```json
   "<20位paper_id>": {
     "listening": "DACBDABBCDBDAACBCACADCDAB",
     "reading": "<可选30位阅读答案>",
     "source": "2025年6月四级第1套 · 官方答案速查核验"
   }
   ```

2. 解析或试卷中完整的 `KEYS` / `答案速查` 25 题表；
3. 解析中逐题 `1.A` 行与同段「选项 X 为正确答案」交叉确认；
4. 解析中 `X）【精析】`、句号引用 `句（N）` 与 `因此答案为 X）` 三向对齐。
   - 若解析 PDF 是双栏排版导致 OCR 串行，可先加入 `scripts/ocr_two_column_batch.py` 的 `TARGETS`，运行分栏 OCR 再走 fail-closed 合并脚本：

     ```sh
     .cache/ocr-venv/bin/python scripts/ocr_two_column_batch.py --only <label>
     .cache/ocr-venv/bin/python scripts/merge_ocr_answer_keys.py
     ```

完成后运行：

```sh
python3 scripts/build_cet_listening_sets.py
```

#### 第 4 步：写译学习笔记与考后临时补充

- **写译学习笔记**：`scripts/build_cet_notes.py` 在 `build_static.py` 构建期自动执行，读取 `catalog.json` 中 `category == "学习笔记"` 的文件：
  - 每个章节/单课前用锚点分节：
    ```markdown
    <a id="cet4-writing-013"></a>
    ### 013｜2026年12月第1套｜主题名称
    ```
    （六级或通用材料可用 `<a id="material-001"></a>`，标题支持 `编号｜场次｜主题` 或 `001主题` 自动拆分标签）。
  - 如新增独立笔记书名，可在 `scripts/build_cet_notes.py` 的 `BOOKS` 字典中配置归属级别（`cet4`/`cet6`）与展示书名。
- **考后回忆 / 外部核对链接**：若某场新考试尚无完整原卷 PDF，可在 `dist/cet6-supplements.mjs` 中补充场次、外部解析链接与快速对答案键（此文件进 Git）。

---

## 5. 数学主库：红线、非破坏性编辑层与扩充方式

数学主库（`dist/data/bank.json`，8,425 题：高数 6,985 + 线代 1,440）已统一为文字 + LaTeX + 共享公式图模式（`contentMode: "native"`），且 `scripts/index_pdf_bank.py` 已加锁——一旦检测到 `contentMode == "native"` 就会拒绝覆盖。

### 5.1 不改主库即可完成的 3 类质量补充（推荐）

以下编辑层与主库分离，**不会改变 `bank.revision`**，改动后需运行对应发布脚本（`build_static.py` 会在构建时强校验一致）：

| 需求 | 编辑数据文件 | 发布命令 | 产出前端模块（进 Git） |
| --- | --- | --- | --- |
| 为原资料缺解析题补写解析 | `data/supplemental-analysis.json` | `python3 scripts/supplemental_analysis.py` | `dist/supplemental-analysis.mjs` |
| 用人工核对的 LaTeX 覆盖模糊公式图 | `data/readable-formulas.json`（需 `review: "visually-checked-original"`） | `python3 scripts/readable_formulas.py` | `dist/readable-formulas.mjs` |
| 更新小节知识卡 | `data/section-knowledge.json` | `python3 scripts/section_knowledge.py` | `dist/section-knowledge.mjs` |
| 增补逐题难度校准 / 复核 / 复算证据 | `data/difficulty-reviews/`、`data/question-reviews.json`、`data/independent-recompute.json` | 对应 `scripts/question_difficulty.py`、`question_reviews.py`、`independent_recompute.py`、`question_evidence.py` | 对应 `dist/*.mjs` |

### 5.2 如果要新增数学题目

视场景二选一：

1. **推荐方案：新建数学补充课程包**（例如 `--id calculus-extra`、`--id probability`）
   - 走第 1 节课程包管线，零风险不触碰 8,425 题主库、审计报告和 `count_questions.py` 基线；
   - 适合新增高数补充题集、概率论与数理统计、考研真题分类等。
2. **重型方案：扩充/修正原始数学主库（仅当必须改动既有 17 章原件）**
   - 原始 137 份 PDF 与 182 份补充 HTML 已从当前分支移除，需先按 [题库转写说明.md](题库转写说明.md) 恢复历史原件缓存：
     ```sh
     git fetch origin 276c33298d98f896b31daf7d73607977bffd666a
     python3 scripts/source_archives.py --restore-local
     ```
   - 新增 PDF 需登记到 `data/catalog.json`（新 HTML 登记到 `data/supplement-sources.json`），修改人工校对记录 `experiments/pdf-documents/manual-parts.json` / `manual-formulas.json`，再按顺序重跑 `experiments/pdf-documents/` 下的 `assemble.py` → `compare_versions.py` → `unify.py` → `validate_transcription.mjs` → `prepare_native_site.py --publish`。
   - 随后必须重新生成并校验全部依赖主库的报告与模块：`count_questions.py`、`audit_questions.py`、`question_difficulty.py`、`question_evidence.py`、`section_knowledge.py` 等。

---

## 6. 校验、Git 跟踪边界与线上发布闭环

### 6.1 哪些文件进 Git，哪些走 R2？

为控制 Git 仓库体积（当前约 30 MiB），仓库通过 `.gitignore` 将重资产与原始资料移出 Git 跟踪，仅保留元数据、脚本与课程包：

- **纳入 Git 跟踪**：
  - `data/packs/<id>/`（课程包 `pack.json` 与 `assets/`）
  - `data/study-materials.json`、`data/knowledge-sources.json`、`data/final-exam-sources.json`、`data/section-knowledge.json`、`data/supplemental-analysis.json`、`data/readable-formulas.json` 等登记与编辑层
  - `experiments/pdf-documents/final-exam-reviewed/` 与 `final-exam-solutions/`
  - `dist/section-knowledge.mjs`、`dist/supplemental-analysis.mjs`、`dist/readable-formulas.mjs`、`dist/cet6-supplements.mjs`
- **不进 Git（保留在本地工作区，构建拆包后上传 R2 `assets/`）**：
  - 原始资料：`question-bank/`、`四六级原始资料/`、`tmp/`
  - 构建期生成的数据与大媒体：`dist/data/`、`dist/cet-content/`、`dist/cet-papers/`、`dist/final-exams/`、`dist/question-figures/`、`assets/`、`_site/`

> [!NOTE]
> 在新克隆的机器上若要执行全量拆包构建（`build:split`），本地需要具备未进 Git 的原始数据目录（`dist/data/`、`dist/cet-content/`、`dist/cet-papers/`、`dist/final-exams/`、`dist/question-figures/`、`question-bank/`），请从备份盘或开发机同步后再构建。仅修改前端代码时只需 `npm run build:pages`，完全不需要这些本地重资产。

### 6.2 扩充内容后的标准校验与发布命令

每次扩充题库或资料后，按以下顺序执行：

```sh
source .venv/bin/activate

# 1. 资料登记检查 & 全套测试
npm run check:bank
npm run typecheck
npm test
npm run test:python

# 2. 本地全量拆包构建 + SHA-256 逐文件校验（包含 25 MiB 单文件红线）
npm run build:split
npm run verify:split

# 3. 本地预览核实（可配合浏览器检查科目卡片、渲染、深色模式公式与离线下载）
npm run build:next && npm run dev   # 打开 http://127.0.0.1:4188（本地单体预览）
```

确认无误后，发布到线上（Cloudflare R2 + Pages）：

```sh
# 仅同步新数据/题库到 R2（未改前端代码且不需要推 Git 时）
npm run deploy:r2

# 一体化：typecheck + 全量单测 + build:split + verify:split + R2 增量同步 + git push 触发 Pages 自动部署
# （先 git commit 已跟踪文件变动，再加 --push；加 --dry-run 可先预览）
npm run deploy -- --with-tests --push
```

> 底层 R2 同步由 `rclone copy assets/ r2:assets-study/ --transfers 16 --checkers 32` 完成，只上传增量变更的文件；覆盖 `build_static.py` 中 `EXTERNAL_ASSETS` 定义的全部 14 类路径（`cet-content/`、`final-exam-source/`、`cet-papers/`、`knowledge-source/`、`data/`、`question-content/`、`figure-index/`、`figure-packs/`、`question-figures/`、`question-images/`、`course-pack-assets/`、`final-exams/`、`cet-notes/`、`offline-manifest.json`）。

### 6.3 文档同步检查清单

内容数量或科目列表发生变化时，记得同步以下文件（生成报告不要手改）：

- [ ] `README.md` 与 `README.en.md`：同步科目列表、总题量与资料说明。
- [ ] `docs/COURSE_PACKS.md`：若新增/更新课程包，更新顶部统计表格。
- [ ] `docs/QUESTION_COUNTS.md`：仅当数学主库题量变化时，通过 `python3 scripts/count_questions.py` 重新生成。
- [ ] `docs/REVIEW.md`：在顶部追加本轮扩充日期、内容摘要、口径变化与验证结果。

---

## 7. AI Agent Skills 配置与维护说明

本仓库在根目录 `.agents/skills/` 下维护一套可直接被 Antigravity 及兼容工作区技能规范的 AI Agent 自动发现的技能组，用于将上述扩充流程标准化、低失误地交给 Agent 执行。

### 7.1 目录结构与自动发现机制

```text
.agents/skills/
├── knowact-content-router/       # 总入口：二维分诊矩阵、六条红线、拆包校验与 R2 发布收口
│   └── SKILL.md
├── knowact-source-plaintext/     # 源形态 1：纯文本（MD/TXT/纯文字 DOCX/干净文本 PDF/粘贴文本）
│   └── SKILL.md
├── knowact-source-ocr/           # 源形态 2：需 OCR（扫描 PDF/照片/公式图/双栏解析卷）
│   └── SKILL.md
├── knowact-source-adapt/         # 源形态 3：已有格式化但暂不契合项目（CSV/XLSX/JSON/Anki/含图 DOCX 等）
│   └── SKILL.md
├── knowact-source-media/         # 源形态 4：音视频与听力媒体（MP3/M4A 波形、套次对齐、字幕/转写）
│   └── SKILL.md
├── knowact-source-web/           # 源形态 5：从 Web 直接获取（公开检索、静态/浏览器抓取、直链下载、来源固定与本地化）
│   └── SKILL.md
├── knowact-ingest-materials/     # 目标形态 1：静态学习资料与笔记（#/knowledge、习概配对、四六级写译）
│   └── SKILL.md
├── knowact-ingest-questions/     # 目标形态 2：固定试题库（课程包 data/packs/<id>/）
│   ├── SKILL.md
│   └── references/
│       └── course-pack-schema.md # 完整 JSON Schema 与 5 种题型示例（按需加载）
├── knowact-ingest-exams/         # 目标形态 3：整卷套题（#/final-exams 期末卷与互动答题卷、#/cet 真题与听力）
│   ├── SKILL.md
│   └── references/
│       └── final-exam-paper-schema.md # 期末真题结构化互动答题卷 Schema 与示例（按需加载）
├── knowact-ingest-overlays/      # 目标形态 4：数学主库非破坏性增强层（缺解析/清晰公式/小节卡片/复核）
│   └── SKILL.md
└── material-3/                   # 第三方参考：Material Design 3 组件与 token 规范（前端 UI 用，非扩充流程）
    └── SKILL.md
```

- **自动发现**：Agent 打开本仓库时会自动扫描 `.agents/skills/*/SKILL.md`，**无需额外配置 `skills.json` 或手工安装**。
- **优先级**：工作区技能（`.agents/skills/`）优先级高于机器全局配置（`~/.gemini/config/`）和内置技能；整套目录已纳入 Git 跟踪，团队成员或新环境克隆仓库后开箱即用。
- **渐进披露（Progressive Disclosure）**：会话初始化时仅向模型注入每个 Skill 的 `name` 与 `description`，只有在任务匹配时才会按需读取对应 `SKILL.md` 及 `references/`，不占用日常开发上下文。

### 7.2 使用与组合方式

日常只需把待导入的原始文件放到 `tmp/`（或告知文件路径/URL），直接向 Agent 描述需求即可：

- **通用触发**：如“把 `tmp/physics-export.xlsx` 转成大学物理题库导入并校验” → Agent 自动激活 `knowact-content-router`，按二维矩阵串联 `knowact-source-adapt` → `knowact-ingest-questions`，最后回到 `knowact-content-router` 执行 `check:bank`、`build:split`、`verify:split`。
- **混合源触发**：如“把这批四六级 2025.06 扫描试卷 PDF + 听力 MP3 录入” → 并行/分批串联 `knowact-source-ocr` + `knowact-source-media` → `knowact-ingest-exams`。
- **显式指定**：也可在提示词中直接点名某个 Skill（如“按 `knowact-ingest-overlays` 为这 3 道缺解析高数题补写解析”）。

### 7.3 修改与新增 Skill 的规范

若后续脚本接口变化、新增内容形态或新增源适配流程，按以下约定维护：

1. **YAML Frontmatter 必填**：每个 `SKILL.md` 顶部必须包含：
   ```yaml
   ---
   name: knowact-<role>-<topic>   # 小写字母+连字符，必须与所在目录名完全一致
   description: >-
     第三人称描述「做什么」以及「何时使用」，便于 Agent 准确触发。
   ---
   ```
2. **保持正交与精炼**：
   - 源形态 Skill（`knowact-source-*`）只负责把原始输入变成项目标准中间态，不重复写 R2 发布命令；
   - 目标入库 Skill（`knowact-ingest-*`）负责按红线校验、落盘、跑专项单测，统一收口回 `knowact-content-router`；
   - 大段 JSON Schema、字段对照表或模板放到 `references/` 子目录并用相对链接引用，避免主 `SKILL.md` 臃肿。
3. **代码与技能同步**：入库/构建脚本与资料处理流程改动时需同步更新的 `SKILL.md` 与文档，统一以 [AGENTS.md §8.1](../AGENTS.md#81-docs-follow-code-same-turn-same-commit) 对照表为准。
4. **本地一致性校验**：修改或新增 Skill 后，可运行以下命令检查 frontmatter 与所有相对链接无断链：

   ```sh
   .venv/bin/python - <<'PY'
   import pathlib, re
   root = pathlib.Path('.')
   skills = sorted((root / '.agents/skills').glob('*/SKILL.md'))
   for s in skills:
       text = s.read_text(encoding='utf-8')
       fm = re.match(r'^---\n(.*?)\n---\n', text, re.S)
       assert fm, f'Missing frontmatter: {s}'
       name = re.search(r'^name:\s*(\S+)\s*$', fm.group(1), re.M)
       assert name and name.group(1) == s.parent.name, f'Name mismatch: {s}'
       assert re.search(r'^description:\s*.+$', fm.group(1), re.M), f'Missing description: {s}'
       for target in re.findall(r'\]\(([^)]+)\)', text):
           if target.startswith(('http://', 'https://', '#', 'mailto:', 'pdf:')):
               continue
           clean = target.split('#', 1)[0]
           assert not clean or (s.parent / clean).resolve().exists(), f'Broken link in {s}: {target}'
   print(f'OK: {len(skills)} skills validated.')
   PY
   ```
