# 课程包源目录 Schema 参考（`scripts/import_course_pack.py`）

## 目录结构

```text
tmp/<pack-id>-source/
├── meta.json         # 课程元数据
├── taxonomy.json     # 章节与知识节点树（两级）
├── questions.jsonl   # UTF-8 JSON Lines，每行一道题
└── assets/           # figures[].path 引用的图片（按 basename 匹配）
```

## 1. `meta.json`

```json
{
  "code": "010203",
  "name": "大学物理",
  "description": "课程简述，展示于科目选择卡片。",
  "known_notes": [
    "来源与答案口径说明（会保留到 pack.json 的 notes 字段）。"
  ]
}
```

## 2. `taxonomy.json`

- `level: 1` 为顶层章；带 `chapter_ref` 时名称自动拼为 `"{chapter_ref} {name}"`。
- `level: 2`（或其他非 1 层级且有 `parent_id`）挂载到对应章的 `children`。

```json
{
  "nodes": [
    { "id": "phy.mechanics", "level": 1, "chapter_ref": "第1章", "name": "质点力学" },
    { "id": "phy.mechanics.kinematics", "level": 2, "parent_id": "phy.mechanics", "name": "运动学方程" }
  ]
}
```

## 3. `questions.jsonl` 题型对照与字段

| `type` | 转换后站点题型 | `options` | `answer.md` | 判分说明 |
| --- | --- | --- | --- | --- |
| `single` | `single` | 至少 2 项，唯一 `id` | 单个选项 ID（如 `"B"`） | 自动判分 |
| `multiple` | `multiple` | 至少 2 项，唯一 `id` | `'["A","C"]'` 或 `"A, C"` | 自动判分 |
| `boolean` | `boolean` | 可省略（默认 `true`/`false`） | `"true"` / `"false"` | 自动判分 |
| `fill` | `fill` | 无需 | 标准答案文本 | 自动判分，可附顶层 `acceptedAnswers: [...]` |
| `solve` / `proof` | `solution` | 无需 | Markdown + LaTeX 解答 | 展示参考解答后自评（支持手写板） |

### 完整单条记录示例（实际 `.jsonl` 中压缩为单行）

```json
{
  "id": "phy-01-0001",
  "type": "single",
  "stem": {
    "md": "一质点沿 $x$ 轴运动，$x = 2t^2 - 4t$，则 $t = 2\\,\\text{s}$ 时速度为：",
    "figures": [
      { "path": "assets/fig-01.png", "alt": "运动图", "caption": "图 1-1", "sha256": "<可选>" }
    ]
  },
  "options": [
    { "id": "A", "md": "$0\\,\\text{m/s}$" },
    { "id": "B", "md": "$4\\,\\text{m/s}$" },
    { "id": "C", "md": "$8\\,\\text{m/s}$" },
    { "id": "D", "md": "$-4\\,\\text{m/s}$" }
  ],
  "answer": { "md": "B", "origin": "official" },
  "solution": { "md": "由 $v = \\frac{dx}{dt} = 4t - 4$，代入 $t = 2$ 得 $4\\,\\text{m/s}$。" },
  "acceptedAnswers": [],
  "tags": {
    "kp_ids": ["phy.mechanics.kinematics"],
    "difficulty": 2,
    "keywords": ["速度", "求导"]
  },
  "quality": { "quarantined": false },
  "source": {
    "ref": "第1章 习题 1-1",
    "batch": "2026-12",
    "rights": "school-internal",
    "url": ""
  }
}
```

### 转换细节备忘
- `tags.difficulty`：`1–2` → `easy`，`3` → `medium`，`4–5` → `hard`。
- `tags.kp_ids`：取第一个在 `taxonomy.json` 中有效的 ID 作为 `chapterId`，否则回落到第一章。
- `answer.origin`：填写 `"ai"` 时，前端反馈会明确提示「AI 参考推导」。
- Markdown 渲染：统一由 `scripts/rich_markdown.py` 编译，支持段落、无序/有序列表、表格、围栏代码块、加粗/斜体/行内代码；单行或多行 `$$...$$` / `\[...\]` 与行内 `\(...\)` / `$...$` 原样保留给 KaTeX（公式内换行不会被 `<br>` 切碎）。
- `figures` 可挂在 `stem`、`options[i]`、`answer`、`solution` 任意部分，导入后自动复制到 `data/packs/<id>/assets/` 并生成 `<img src="./course-pack-assets/<id>/<file>">` 且写入离线清单。

## 4. 扩展已有科目（多教材扩展包）

导入已有科目（如 `calculus`、`linear`、`chemistry`）的新教材时，附加以下 CLI 参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `--extends <subject-id>` | 扩展时必填 | 目标已有科目 ID（如 `calculus`、`chemistry`），需满足 `[a-z0-9][a-z0-9-]*` |
| `--textbook-id <tb-id>` | 扩展时必填 | 新教材 slug，不可为 `default`；导入时自动给章节 ID 加 `<tb-id>-` 前缀防冲突 |
| `--textbook-name <name>` | 可选 | 教材展示名，默认取 `meta.json` 的 `name` |
| `--school <slug>` | 可选 | 关联学校 slug（如 `neu`、`jnu`），用于按 `studySettings.school` 自动匹配默认教材 |
| `--default-textbook-name <name>` | 可选 | 覆盖目标科目原默认教材（`id: "default"`）的展示名 |

生成后的 `pack.json` 额外包含：
- `extendsSubjectId`：等于目标科目 ID（且 `subject.id` 与题目 `subjectId` 均等于该值）；
- `textbook`：`{ "id", "name", "school"? }`；
- `defaultTextbookName`（可选）；
- 章节节点与每道题目均携带 `"textbookId": "<tb-id>"`，且题目保留 `"source": { "format": "pack", ... }`。

构建期 `compose_bank()` 校验：目标科目必须存在、教材 ID 不能重复、章节 ID 与题号不能冲突，且不得修改 `base_bank` 原对象。
