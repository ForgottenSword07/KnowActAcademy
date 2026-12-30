---
name: knowact-ingest-questions
description: >-
  Ingest fixed scorable or self-assessed question banks into KnowAct Academy
  via the course-pack pipeline (scripts/import_course_pack.py ->
  data/packs/<id>/). Use when adding a new subject question bank or a
  standalone supplemental question pack; for non-destructive overlays on
  existing math questions use knowact-ingest-overlays.
---

# 固定试题库入库（课程包管线）

负责将已整理为标准源目录的题目导入 KnowAct Academy，自动支持刷题练习、自定义组题、间隔复习、错题回顾、收藏、手写板与离线下载，**无需修改前端代码**。

> 若源数据尚未整理为标准 `meta.json` / `taxonomy.json` / `questions.jsonl`，先按源形态使用对应的 `knowact-source-*` Skill；若要为已有数学题补解析/修公式/标难度，改用 [knowact-ingest-overlays](../knowact-ingest-overlays/SKILL.md)。

## 1. 主力路径：课程包导入（新增学科或补充题包）

### 1.1 检查源目录与 Schema
确认 `tmp/<pack-id>-source/` 包含 `meta.json`、`taxonomy.json`、`questions.jsonl` 与 `assets/`（有插图时）。完整字段约束与 5 种题型示例见 [references/course-pack-schema.md](./references/course-pack-schema.md)。

导入前核对 5 项硬性要求：
- `--id` 仅含 `[a-z0-9][a-z0-9-]*`，不与 `calculus`、`linear` 或已有 `data/packs/*` 冲突；
- 所有题号全局唯一，不与数学主库或其他课程包冲突；
- 选择题（`single`/`multiple`/`boolean`）答案与选项 ID 精确匹配，否则导入脚本会中止；
- AI 推导参考答案已标记 `"answer": {"origin": "ai"}`；
- 缺条件/残缺题已标记 `"quality": {"quarantined": true}`（默认跳过；仅需仅供查阅时才加 `--include-quarantined`）。

### 1.2 执行原子导入
```sh
source .venv/bin/activate
# 新增独立学科
python3 scripts/import_course_pack.py tmp/<pack-id>-source --id <pack-id> --symbol <短符号>

# 扩展已有科目（作为新教材并入 calculus / linear / chemistry 等，支持 /科目/教材/章节/题目 切换）
python3 scripts/import_course_pack.py tmp/<pack-id>-source --id <pack-id> --symbol <短符号> \
  --extends <subject-id> --textbook-id <tb-id> --textbook-name "<教材名>" [--school <school>] [--default-textbook-name "<默认教材名>"]
```
脚本会先在临时目录生成并通过 `validate_pack` 校验所有题号、章节引用与图片 SHA-256，全部通过后才原子替换 `data/packs/<pack-id>/`。检查终端输出的统计 JSON：`sourceTotal`、`included`、`skippedQuarantined`、`assets`。

- **扩展已有科目说明**：`--textbook-id` 不可为 `default`；导入脚本会自动为章节 ID 加 `<tb-id>-` 前缀防冲突，并保持题目 `source.format: "pack"`（数学主库 `dist/data/bank.json` 与证据映射零改动）。
- **默认教材名称**：构建期 `compose_bank()` 会自动为原科目补全默认教材条目：`calculus` / `linear` → `NEUMath`（`school: "neu"`）、`chemistry` → `普通化学原理`，其余科目（如 `lab-safety`、`regional-intercultural`）→ `默认`。
- **四级路由与组题拆分**：刷题页 `#/practice/:subjectId/:textbookId/:chapterId/:questionId` 为纯树形浏览（仅多教材科目显示教材切换条）；跨章节/跨教材自由组题位于独立模块 `#/compose`（支持按教材独立全选，并可开启限时与禁用 AI 辅助；禁用后仍保留 AI 批改）。

### 1.3 验证课程包测试
```sh
python3 -m unittest discover -s tests -p "test_course_packs.py"
node --test tests/course-pack.test.mjs tests/textbook-routing.test.mjs tests/backup-codec.test.mjs
```

> [!NOTE]
> 新增或更新课程包会改变站点题库的 `revision`（`pdf-<16位hex>`）。`zhixing.progress-backup.v1` 轻量进度备份与云同步现已支持在同为 `pdf-*` 的托管题库间**前向兼容恢复**——只要不删除已有 `questionId` 且备份引用的题目在当前题库中全部存在即可直接恢复。

## 2. 数学主库红线与补充路径选择

- **严禁直接修改 `dist/data/bank.json` 塞入非数学科目或异教材新题**；`scripts/index_pdf_bank.py` 在 `contentMode == "native"` 下会自动拒绝覆盖。
- 若只需为现有数学主库补解析、清晰公式、小节知识卡或复核证据（不改 `bank.revision`），使用 [knowact-ingest-overlays](../knowact-ingest-overlays/SKILL.md)。
- 若需为已有学科（如 `calculus`、`linear`、`chemistry`）新增**另一本教材**，优先使用 `--extends <subject-id> --textbook-id <tb-id>` 生成多教材扩展包；若是全新的独立课程（如 `probability`），则建独立课程包。仅当确需改写原 17 章 PDF/HTML 统一库时，再按 [docs/题库转写说明.md](../../../docs/题库转写说明.md) 恢复历史归档走 `experiments/pdf-documents/` 管线。

## 3. 收口与发布

1. 确认 `data/packs/<pack-id>/pack.json` 与 `assets/`（或编辑层 `.json` + `dist/*.mjs`）完整无误。
2. 更新 `docs/COURSE_PACKS.md` 顶部课程包表格、`README.md`、`README.en.md` 与 `docs/REVIEW.md`。
3. 回到 [knowact-content-router](../knowact-content-router/SKILL.md) 第 3 节执行 `check:bank`、`typecheck`、全量单测、`build:split`、`verify:split` 与 R2 同步。
