# 课程包导入与维护

> 更新：2026-12-31 · 相关提交 `a19eb5f`、`f064e63`、`5375ea6`、`c916d8c`、`b1736fc`
> 如需完整的 JSON Schema 示例（覆盖单选/多选/判断/填空/解答题）以及学习资料、期末真题、四六级与 R2 发布的完整扩充指南，请一并参阅 [题库与资料库扩充指南](CONTENT_EXPANSION.md)。

课程包用来在**不改动数学主库**（`dist/data/bank.json`）的前提下增加新科目。构建时由 `scripts/course_packs.py` 把 `data/packs/*/pack.json` 合并进站点题库。目前有五个课程包（其中 `chemistry-gc101` 与 `calculus-tongji8` 分别为 `chemistry`、`calculus` 科目的新教材扩展包）：

| 课程包 | 课程代码 | 来源记录 | 并入 | 排除（隔离） | 章节 / 知识节点 | 插图 |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `chemistry`（普通化学） | 019165 | 328 | 302 | 26 | 13 章 / 41 个节点 | 9 |
| `chemistry-gc101`（普通化学·101计划） | 019165 | 97 | 97 | 0 | 6 章 / 22 个节点 | 2 |
| `calculus-tongji8`（高等数学·同济第八版上册） | TONGJI8 | 888 | 888 | 0 | 7 章 / 53 个节点 | 71 |
| `regional-intercultural`（区域国别与跨文化沟通） | RIC | 119 | 119 | 0 | 6 个 Unit / 24 个节点 | 0 |
| `lab-safety`（实验室安全与环保） | LSEP | 1069 | 1069 | 0 | 6 章 / 19 个节点 | 15 |

普通化学默认教材《普通化学原理》302 题均为解答题，`answerOrigin` 为 `ai`（AI 参考推导，界面会标注），不是官方评分答案。来源说明见 `pack.json` 的 `notes` 字段。

普通化学通过多教材扩展包 `chemistry-gc101` 新增《普通化学·101计划》（杨娟主编，高等教育出版社，2025）第 2—7 章课后习题 **97 题**，覆盖第 2 章原子结构、第 3 章分子结构与晶体结构、第 4 章物质状态、第 5 章化学热力学、第 6 章化学平衡与第 7 章化学动力学（6 章、22 个知识节点），含习题 3.4、5.2 两张教材插图；原书未附参考答案，参考答案与解析均为 AI 推导并标注 `answerOrigin: ai`，在普通化学科目内与默认教材「普通化学原理」按教材独立切换。

高等数学通过多教材扩展包 `calculus-tongji8` 新增《高等数学》第八版上册（同济大学数学科学学院编）：收录第 1—7 章的教材例题 **310 道**与各节习题、总习题 **578 道**，共 **888 道解答题**，按原书 7 章、46 节与 7 个总习题整理为 **53 个节级知识节点**，含教材/习题解答插图 **71 张**。例题解答取自教材，习题答案与完整解答取自《高等数学习题全解指导（配第八版）上册》，均为官方来源（`answerOrigin: official`）；原书部分印刷笔误已在对应解析或 `pack.json` 的 `notes` 字段注明。该教材在高等数学科目内与默认教材「NEUMath」按教材独立切换。

区域国别与跨文化沟通收录 Unit 1、2、3、5、6、9 答案键中的判断题（23）、选择题（60）与 Blind Box 案例分析（36），不含 Discussion Questions、Translation、Toolkit Reflection 与 Writing Task。原文件为答案键而非完整试卷，部分题干/选项依据答案键解释整理还原，具体口径见 `pack.json` 的 `notes` 字段。

实验室安全与环保收录两部分题目共 **1069 题**：一是《实验室安全与环保》课件课堂练习/投票/主观题 41 题（单选 25、多选 15、主观解答 1），按课件归为前 5 章并含 15 张课件裁切插图，参考答案依据课件正文整理、统一标注 `answerOrigin: ai`；二是暨南大学实验室安全管控平台（silab.jnu.edu.cn）通识安全、电气安全、消防安全三个分类的去重题目 1028 题（原始 1140、分类内去重 1134、跨分类完全重复合并 106；合并后总计判断 664、单选 314、多选 90、主观 1），答案来自平台题库接口 `rightAnswer`、`answerOrigin: official`，平台未提供逐题解析。全部题目按 6 章、19 个知识节点重新归类（新增第 6 章实验室生物安全基础）；章节归类采用 `google/gemini-decision-2` 初筛 + 置信度 <0.7 的题目由常规模型复核的混合流程。具体口径见 `pack.json` 的 `notes` 字段。

## 1. 源目录格式

导入脚本读取一个目录，包含：

```text
<source>/
├── meta.json         # 课程元数据：code、name、description、known_notes、stats、batches
├── taxonomy.json     # 章节 / 知识点树
├── questions.jsonl   # 每行一条记录：id、type、stem.md、answer.md、solution.md、tags、quality、source
└── assets/           # stem/answer/solution 中 figures 引用的图片
```

- `type`：`solve`、`proof` → `solution`（解答题，自评）；另支持 `single`、`multiple`、`fill`、`boolean`。
- 选择题选项可放在 `options` 或 `stem.options`，答案必须与选项 ID 匹配，否则导入失败。
- `quality.quarantined: true` 的记录默认跳过；加 `--include-quarantined` 时并入但标记为不可评分（`answerVerified: false`）。
- `tags.difficulty` 1–5 映射为 `easy`（1–2）/ `medium`（3）/ `hard`（4–5）；`tags.kp_ids` 中第一个有效章节 ID 决定所属章节。
- 题干、答案、解析中的 Markdown 由 `scripts/rich_markdown.py` 统一转为安全 HTML，单行/多行 LaTeX 公式（`$...$`、`$$...$$`、`\(...\)`、`\[...\]`）原样保留给 KaTeX 渲染（公式内换行不会被 `<br>` 切碎）。

> [!NOTE]
> 课程包源目录不在仓库中（交接时放在被 `.gitignore` 忽略的 `tmp/`，区域国别与跨文化沟通源目录为 `tmp/regional-intercultural-source/`，实验室安全与环保源目录为 `tmp/lab-safety-source/`，普通化学·101计划扩展包源目录为 `tmp/chemistry-gc101-source/`，高等数学·同济第八版上册扩展包源目录为 `tmp/tongji8-source/`）。仓库只保存导入结果 `data/packs/<id>/`。如需重新导入，请保留一份源目录，并核对 `meta.json` 中 `sha256` 与源文件一致。

## 2. 导入

```sh
source .venv/bin/activate
python scripts/import_course_pack.py <source> --id chemistry --symbol C
```

- `--id`：课程包 ID，同时作为科目 ID、目录名和题目 `subjectId`；只允许小写字母、数字和连字符。
- `--symbol`：科目卡片上的短符号。
- 脚本先在临时目录生成并调用 `validate_pack` 校验，成功后才替换 `data/packs/<id>/`。任何一题出错都会保留原课程包。
- 输出统计：`sourceTotal`、`included`、`skippedQuarantined`、`assets`。

## 3. 构建期合并规则

`compose_bank(base_bank)`：

- 课程包科目 ID 和题号不能与主库或其他课程包冲突，否则构建失败。
- 合并后题库保留 `sourceRevision`（主库版本），并生成新的 `revision = 'pdf-' + sha256(主库版本 + 各课程包内容)[:16]`。同步后端只接受 `pdf-` 加十六进制的版本号，不要改这个前缀。
- 课程包插图复制到 `_site/course-pack-assets/<id>/`，`verify_site.py` 逐张校验 SHA-256 与图片可解码。
- 离线清单（`scripts/offline_manifest.py`）包含课程包插图。

> [!NOTE]
> 修改或重新导入任何课程包都会改变站点题库的 `revision`。`zhixing.progress-backup.v1` 轻量进度备份与云同步已支持在同为 `pdf-*` 的托管题库扩展后前向兼容恢复（只要不移除已有 `questionId` 且引用题目在当前题库中全部存在）。

## 4. 题量口径

- 数学主库：8,425 条记录（README 与 [QUESTION_COUNTS.md](QUESTION_COUNTS.md) 只统计这部分，`scripts/count_questions.py --check` 也只核对主库）。
- 合并后站点题目索引：8,425 + 302 + 97 + 119 + 1069 + 888 = **10,900** 条（`verify_site.py` 输出与新版前端学习概览显示此数；课程包插图共 97 张）。
- 数学证据、难度初评、独立复算等报告只覆盖数学主库，不包含课程包。

## 5. 测试

| 测试 | 覆盖 |
| --- | --- |
| `tests/test_course_packs.py` | 课程包加载与合并（不修改主库对象）、插图复制与校验（按全部课程包资产汇总）、只用校验通过的新包替换旧包、选择题选项与判分值及富文本解析保留 |
| `tests/course-pack.test.mjs` | `normalizeBank` 保留科目符号 / `sourceRevision` / `answerOrigin`、合并后数学证据映射不错位、AI 参考推导在反馈中明确标注 |
| `tests/test_offline_manifest.py` | 离线清单收录 `course-pack-assets/` |
| `tests/local-bank-browser.mjs` 等浏览器用例 | 合并题库后旧版界面的科目切换、题量与备份恢复 |

新增课程包后至少运行：

```sh
npm run test:python
npm test
npm run typecheck
npm run build:split && npm run verify:split
```

本地单体预览可使用 `npm run build:next && npm run dev`。

## 7. 扩展已有科目（多教材切换）

如需为**已有科目**（如数学主库 `calculus`/`linear` 或现有课程包 `chemistry`）新增另一本教材，而**不改动 `dist/data/bank.json`** 且**不破坏数学证据映射**，可在导入时使用扩展包参数：

```sh
python scripts/import_course_pack.py tmp/chemistry-gc101-source --id chemistry-gc101 --symbol C \
  --extends chemistry --textbook-id gc101 --textbook-name "普通化学·101计划"
```

- `pack.json` 会写入 `extendsSubjectId`、`textbook`（及可选 `defaultTextbookName`），并自动为章节 ID 添加 `<textbook-id>-` 前缀防冲突；`chemistry` 当前包含默认教材「普通化学原理」与扩展教材「普通化学·101计划」，`calculus` 当前包含默认教材「NEUMath」与扩展教材「高等数学（同济第八版·上册）」。
- 构建期 `compose_bank()` 会为各科目补全默认教材条目（`calculus` / `linear` → `NEUMath`，`chemistry` → `普通化学原理`，其余科目如 `lab-safety`、`regional-intercultural` → `默认`），再并入新教材章节与题目（保留 `source.format: "pack"`，`dist/question-evidence.mjs` 自动跳过）。
- 练习页使用四级 Hash 路由 `#/practice/:subjectId/:textbookId/:chapterId/:questionId`（纯树形浏览，仅对多教材科目显示教材切换条，单教材科目无感直通）；跨章节与跨教材自由组题已拆出为独立一级模块 `#/compose`（`src/features/compose/`），支持按教材独立全选或全选本科目全部教材。
- 轻量进度备份（`zhixing.progress-backup.v1`）允许在同为 `pdf-*` 的托管题库扩展后继续恢复，只要备份引用的全部 `questionId` 在当前题库中存在即可。

## 8. 新增一门课程的步骤

1. 准备源目录（第 1 节格式，完整 JSON 示例见 [CONTENT_EXPANSION.md](CONTENT_EXPANSION.md#1-新增学科题库课程包管线推荐主力路径)），确认图片都在 `assets/`。
2. 运行导入命令，检查输出统计与 `data/packs/<id>/pack.json`。
3. 运行全量测试与拆包校验（`npm run build:split && npm run verify:split`），并在本地浏览器（`npm run build:next && npm run dev`）确认科目卡片、章节树、插图、深色模式公式。
4. 同步更新 README（中英文）中的科目列表与题量说明，以及本文件开头的课程包表格。
5. 在 [REVIEW.md](REVIEW.md) 顶部追加一条记录。
6. 提交 `data/packs/<id>/` 与文档改动后，执行 `npm run deploy -- --with-tests --push`（或 `npm run deploy:r2`）将更新后的题库与插图增量同步至 Cloudflare R2。
