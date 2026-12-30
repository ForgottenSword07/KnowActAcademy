---
name: knowact-ingest-materials
description: >-
  Ingest and index standalone non-exam study materials and notes into KnowAct
  Academy: general study guides, summaries, formula sheets, and handouts under
  question-bank/ via data/study-materials.json and scripts/index_knowledge.py,
  paired Xigai notes, and CET writing/translation study notes. Use when adding
  readable non-exam documents, PDFs, or notes; NEVER use for exam papers,
  mock/self-test papers, or their original PDF archives (route all papers to
  knowact-ingest-exams instead).
---

# 资料入库（通用学习资料 / 习概配对笔记 / 四六级写译笔记）

负责把已清洗或适配好的静态学习资料正式登记、索引并接入 KnowAct Academy。若原始资料尚未清洗、需要 OCR、来自音视频/网页或 `.docx` 含图片/自动编号，先运行对应的 `knowact-source-*` Skill；若要编辑与数学主库小节 1:1 绑定的速查知识卡（`data/section-knowledge.json`），请改用 [knowact-ingest-overlays](../knowact-ingest-overlays/SKILL.md)。

> [!IMPORTANT]
> **试卷禁入学习资料准则（硬约束）**
> - **之后严禁在学习资料库（`#/knowledge`、`data/study-materials.json`）中存储任何试卷及其原档**——包括历年期末/期中真题、模拟卷、自测卷、试卷参考答案，以及对应的原档 PDF 或整理版 Markdown。
> - 所有试卷一律转交 [knowact-ingest-exams](../knowact-ingest-exams/SKILL.md) 存入真题模块（`#/final-exams` 或 `#/cet`）对应试卷下，并将原档作为该试卷内的链接给出，不得在学习资料中拆建「原档」「整理版」条目。
> - 若同一批材料同时包含知识点总结/公式汇总与试卷/自测卷，**必须先拆分分流**：仅将非试卷类文档留在学习资料库，试卷全部走真题管线；遇到暂不匹配现有真题命名或 Schema 的试卷（如无明确学年或自测卷），应先扩展真题管线，严禁降级写入 `data/study-materials.json`。

## 1. 选择对应的资料子路径

| 资料类型 | 放置位置 | 登记 / 配置文件 | 索引脚本 |
| --- | --- | --- | --- |
| **A. 通用学习资料**（课程讲义、知识点总结、公式汇总、编程/工具指南、电子书、非试卷 PDF 汇编） | `question-bank/<分类目录>/`（避开 `习概/` 与 `期末考试/`） | `data/study-materials.json` | `scripts/index_knowledge.py` |
| **B. 习概章节配对笔记** | `question-bank/习概/<章节子目录>/` | 自动扫描（无需写入 `study-materials.json`） | `scripts/index_knowledge.py` |
| **C. 四六级写译学习笔记** | `四六级原始资料/翻译与写作（每日更新）/` | `dist/cet-content/catalog.json` + `scripts/build_cet_notes.py` | 构建期自动运行 `build_cet_notes` |

## 2. 路径 A：通用学习资料（`#/knowledge`）

仅支持 `.pdf`、`.md`、`.docx`（纯文字结构）、`.txt`。

1. 将文件放入 `question-bank/<分类目录>/`（文件名不得以 `.` 或 `~$` 开头）。
2. 编辑 `data/study-materials.json`，在 `materials` 数组追加条目：
   ```json
   {
     "path": "question-bank/其他/示例讲义.md",
     "category": "课程讲义",
     "title": "可选展示标题（不填则取去扩展名的文件名）",
     "original": "question-bank/其他/示例讲义.pdf"
   }
   ```
   - `category` 自动成为 `#/knowledge` 的新分组，**无需修改前端代码**。
   - **原档与整理版统一（`original` 字段）**：同一份非试卷资料同时有整理版（`.md`）与原档（`.pdf`）时，**不要拆成「原档」「整理版」两个分类或两条独立资料**；保留原档 `.pdf` 登记（用于 `knowledge-source/` 发布与 ID 固化），在整理版条目上填写 `"original": "question-bank/.../原档.pdf"` 并统一 `category` 与 `title`，索引脚本会自动把原 PDF 挂载到整理版文章页内作为链接。
   - 已有条目**严禁修改 `id`**（格式 `ks-<12位hex>`），否则用户已读/收藏记录失效。
   - `.md` 正文统一由 `scripts/rich_markdown.py` 编译：先屏蔽围栏/行内代码块，再完整保护单行及多行 `$$...$$` / `\[...\]` / `\(...\)` / `$...$`（保留 `\\` 与 `&`，自动转义 `<`/`>`）。
3. 运行索引脚本并检查：
   ```sh
   source .venv/bin/activate
   python3 scripts/index_knowledge.py
   npm run check:bank
   ```
4. **固化 `id`（推荐）**：从生成的 `data/knowledge-sources.json` 中抄回新条目的 `ks-*` ID 写入 `data/study-materials.json`，再跑一次 `python3 scripts/index_knowledge.py && npm run check:bank` 确保 `materialsSha256` 同步。

> 若 `.docx` 触发 `Word 文档包含尚未支持的图片、对象或自动编号` 报错，回退至 [knowact-source-adapt](../knowact-source-adapt/SKILL.md) 转为 `.pdf` 或 `.md` 后再登记。

## 3. 路径 B：习概配对笔记（`question-bank/习概/`）

- 章节子目录中必须满足 **1 个 `.md` 严格配对 1 个 `.pdf`**（同目录下不得多出或缺少 PDF）。
- `.md` 按一级标题 `# 标题` 自动拆分多篇文章，第一个 `#` 之前**不能有未分类正文**。
- 未与 `.md` 同目录的独立 `.pdf` 自动归为「汇编资料」。
- 运行 `python3 scripts/index_knowledge.py && npm run check:bank`。

## 4. 路径 C：四六级写译学习笔记（`#/cet` 笔记视图）

- 笔记 Markdown 使用 `<a id="cet4-writing-NNN"></a>` 或 `<a id="material-NNN"></a>` 后紧跟 `##`/`### 标题` 分节（标题支持 `编号｜场次｜主题` 或 `001主题`）。
- 若新增笔记书名，在 `scripts/build_cet_notes.py` 的 `BOOKS` 字典中登记 `(level, title)`。
- 通过 `scripts/import_cet.py`（或更新 `dist/cet-content/<20hex>.json` 与 `catalog.json` 中 `category: "学习笔记"` 条目）导入后，`build_static.py` 会自动生成 `cet-notes/`。

## 5. 校验与收口

完成入库后，运行 `python3 -m unittest discover -s tests -p "test_knowledge.py"`（路径 A/B），再回到 [knowact-content-router](../knowact-content-router/SKILL.md) 第 3 节执行全量单测、`build:split`、`verify:split` 与 R2 同步。
