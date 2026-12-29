# 期末真题结构化互动答题卷 Schema 参考（`data/final-exam-papers/<paper-id>.json`）

由 `experiments/pdf-documents/publish_final_exams.py` 读取，并由 `scripts/final_exam_sources.py` 的 `validate_practice_questions()` 与 `check_transcriptions()` 强校验。

## 1. 文件命名与两种形态

- 路径：`data/final-exam-papers/<paper-id>.json`（**纳入 Git 跟踪**）。
- `<paper-id>` 必须与顶层 `id` 完全一致，且符合 `data/final-exam-schools.json` 规则：
  - `neu`（`legacyUnprefixedIds: true`）：允许无前缀（如 `calculus-2024-2025-a.json`）或带 `neu-` 前缀；
  - 其他学校（如 `jnu`）：**必须**带 `<school-id>-` 前缀（如 `jnu-calculus-2024-2025-fall.json`）。
- **混合卷**：`<paper-id>` 与 `question-bank/期末考试/` 既有原卷相同（且 `school` 一致）→ 发布时自动合并 `questions` 与原卷 `parts`，前端提供「互动答题 / 原卷阅读」切换；若填写了 `title` 会覆盖默认目录标题。
- **纯结构化卷**：无对应 PDF 原卷 → 发布时自动生成 `parts: {}` 与 `questionCount`，前端直接进入互动答题区。

## 2. 顶层结构示例

```json
{
  "format": "zhixing.final-exam-paper.v1",
  "id": "jnu-calculus-2024-2025-fall",
  "school": "jnu",
  "subject": "calculus",
  "year": "2024-2025",
  "term": "fall",
  "version": "",
  "title": "暨南大学 2024-2025 学年秋季高等数学（上）期末真题",
  "questions": [
    {
      "id": "q1",
      "section": "一、选择题",
      "number": 1,
      "score": 4,
      "type": "single",
      "difficulty": "easy",
      "stem": "极限 $\\lim_{x \\to 0} \\frac{\\sin 2x}{x}$ 等于：",
      "options": [
        { "id": "A", "text": "$0$" },
        { "id": "B", "text": "$1$" },
        { "id": "C", "text": "$2$" },
        { "id": "D", "text": "$\\infty$" }
      ],
      "answer": "C",
      "analysis": "由重要极限 $\\lim_{u \\to 0} \\frac{\\sin u}{u} = 1$，得原式 $= 2$。",
      "answerOrigin": "official",
      "answerVerified": true
    },
    {
      "id": "q2",
      "section": "二、填空题",
      "number": 2,
      "score": 4,
      "type": "fill",
      "stem": "函数 $y = e^{2x}$ 的导数 $y' =$ ______。",
      "answer": "2e^{2x}",
      "acceptedAnswers": ["2*e^(2x)", "2e^(2x)"],
      "analysis": "由复合函数求导法则得 $y' = 2e^{2x}$。"
    },
    {
      "id": "q3",
      "section": "三、解答题",
      "number": 3,
      "score": 12,
      "type": "solution",
      "stem": "求不定积分 $\\int x e^x\\,dx$。",
      "answer": "$(x - 1)e^x + C$",
      "analysis": "分部积分：$\\int x e^x\\,dx = x e^x - \\int e^x\\,dx = (x - 1)e^x + C$。",
      "answerOrigin": "ai"
    }
  ]
}
```

## 3. 字段强校验规则

| 字段 | 要求 |
| --- | --- |
| `format` | 必须为 `"zhixing.final-exam-paper.v1"` |
| `id` | 与文件名 stem 一致，符合学校前缀与 `<subject>-<YYYY-YYYY>[-(spring\|fall)][-(a\|b)]` |
| `school` / `subject` | 均须已在 `data/final-exam-schools.json` 登记 |
| `year` / `term` / `version` | `year` 为 `YYYY-YYYY`；`term` ∈ `{"", "spring", "fall"}`；`version` ∈ `{"", "A", "B"}` |
| `title` | 可选，非空字符串 |
| `questions` | 非空数组；每题 `id` 卷内唯一且禁用 `__proto__` / `constructor` / `prototype` |
| `questions[].type` | `single` / `multiple` / `boolean` / `fill` / `solution`（兼容常见中英文别名，推荐使用标准英文值） |
| `questions[].options` | `single`/`multiple`/`boolean` 至少 2 项且 ID 唯一、正文非空；`boolean` 省略时默认 `true`/`false` |
| `questions[].answer` | 客观题必须精确匹配选项 ID；`fill` 非空（支持 `acceptedAnswers: string[]`）；`solution` 与 `analysis` 不可同时为空（除非 `answerVerified: false`） |
| 可选元信息 | `section`（字符串）、`number`（字符串或数字，非布尔）、`score`（正数）、`difficulty`（`easy`/`medium`/`hard`）、`answerOrigin`（字符串，如 `"ai"`）、`answerVerified`（布尔） |

## 4. 前端状态与存储隔离

- 作答进度独立存于浏览器 `localStorage['zhixing.final-exams.progress.v1']`，不写入主题库统计、错题本、收藏与云端进度同步。
- 手写板草稿复用独立 IndexedDB `zhixing-ink`，键名按 `fe:<paper-id>:<question-id>` 隔离。
