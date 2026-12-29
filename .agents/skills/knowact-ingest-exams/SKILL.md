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

## 1. 路径 A：历年期末真题（`#/final-exams`）

### 1.1 原件放置与命名规则
将原扫描 PDF 放入 `question-bank/期末考试/`，文件名必须严格匹配 `experiments/pdf-documents/publish_final_exams.py` 中的正则：

```text
东大(高数(上)|线代)<YYYY-YYYY>[春|秋|秋季]期末试卷[(A卷|B卷)][参考答案|答案|+答案|(含答案)][(A卷|B卷)].pdf
```

- 封面有学期/A·B 卷但文件名未标明：在 `publish_final_exams.py` 的 `COVER_LABELS` 补充。
- 题答合订卷且答案从第 N 页单独开始：在 `SEPARATE_KEYS` 登记起始页码。
- 首页需要去水印：在 `data/final-exam-marks/first-page.json` 按原件 `sha256[:16]` 配置坐标框。

### 1.2 校对稿与自编解答
- 逐页校对稿放 `experiments/pdf-documents/final-exam-reviewed/<paper-id>[-answers|-combined]-<页码>.md`（页码从 1 起算，必须覆盖每份 PDF 的每一页，否则校验报错）。
- 若无官方答案需附自编解答：放 `experiments/pdf-documents/final-exam-solutions/<paper-id>-<页码>.md`（页码须与 `paper` 逐页一致，且该卷不能同时存在 `answers`）。
- 插图裁切语法（独占一行）：`![图的说明](pdf:左,上,右,下)`（原 PDF point 坐标，原点左上角）。

### 1.3 发布与测试
```sh
source .venv/bin/activate
python3 experiments/pdf-documents/publish_final_exams.py
python3 -m unittest discover -s tests -p "test_final_exams.py"
npm run check:bank
```
脚本更新 `data/final-exam-sources.json`（进 Git）、`dist/data/final-exams.json` 与 `dist/final-exams/<id>.<rev>.json`（不进 Git，拆包同步 R2）。

### 1.4 扩展到新科目期末真题（高数/线代以外）
若要收录其他学科的期末整卷，需同步修改 3 处代码并补单测：
1. `scripts/final_exam_sources.py` 的 `PAPER_ID` 正则；
2. `experiments/pdf-documents/publish_final_exams.py` 的 `read_pdf()` 正则与科目映射；
3. `src/features/final-exams/FinalExamsPage.tsx` 的 `SUBJECT_LABELS`。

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
