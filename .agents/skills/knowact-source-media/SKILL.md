---
name: knowact-source-media
description: >-
  Preprocess audio and video sources for KnowAct Academy, including CET-4/6
  listening recordings (MP3/M4A), lecture recordings, and subtitled media.
  Handles audio format validation, ffmpeg transcoding/cleanup, waveform
  generation (scripts/cet_waveforms.py), set-number naming alignment, and
  transcript extraction into study materials or listening sets.
---

# 音视频与听力媒体源预处理（Audio / Video → 音频资产或文字中间态）

适用于含音频或视频的原始学习素材：英语四六级/语言类听力 `.mp3`/`.m4a`、课程录音、教学录屏或带字幕视频。

## 1. 判定目标形态与处理路线

| 媒体源场景 | 处理方式 | 目标入库 Skill |
| --- | --- | --- |
| **四六级听力录音**（`.mp3`/`.m4a`） | 校验完整性与码率、规范命名与套次匹配、去重落盘并生成 96 点波形 | [knowact-ingest-exams](../knowact-ingest-exams/SKILL.md) |
| **课程录屏 / 讲座音视频（转为阅读资料）** | 提取已有字幕（`.srt`/`.vtt`）或本地语音转写为纯文本，再交文本清洗整理为 `.md` 讲义 | [knowact-source-plaintext](../knowact-source-plaintext/SKILL.md) → [knowact-ingest-materials](../knowact-ingest-materials/SKILL.md) |
| **带板书/PPT 画面的教学视频（提取例题）** | 关键帧抽图 + 字幕对齐 → 板书公式走 OCR，整理为课程包题目与插图 | [knowact-source-ocr](../knowact-source-ocr/SKILL.md) → [knowact-ingest-questions](../knowact-ingest-questions/SKILL.md) |

## 2. 听力音频标准检查与处理（CET 场景）

1. **格式与可播放性检查**（使用 `ffprobe` / `ffmpeg`）：
   - 确认音轨无截断、无静音空文件，扩展名为 `.mp3` 或 `.m4a`（`scripts/verify_site.py` 强制断言 `cet-content/` 与 `cet-papers/` 下仅允许 `.json`、`.mp3`、`.m4a`）。
   - 若原件为 `.wav`/`.flac`/`.ogg`/`.aac`，用 `ffmpeg` 转码为单声道或立体声 MP3（如 64–128 kbps）以控制 R2 与移动端离线流量：
     ```sh
     ffmpeg -i input.wav -vn -ac 1 -ar 44100 -b:a 96k output.mp3
     ```
2. **目录与套次命名对齐**：
   - 放入 `四六级原始资料/<四级真题|六级真题>/<YYYY.MM>/听力音频/`；
   - 文件名需含 `第1套` / `第2套` / `第3套`（或 `第一/二/三套`），以便 `scripts/build_cet_listening_sets.py` 的 `audio_for()` 精确匹配对应试卷；若某场次只有 1 个音频，会自动匹配第 1 套。
   - 注意 `scripts/import_cet.py` 会显式跳过归档的 `2023.06` / `2023.12` 四级 `.mp3` 录音，扩展新场次时确认不误命中过滤规则。
3. **重生成音频波形**：
   音频入 `dist/cet-content/` 或 `dist/cet-papers/` 后，运行：
   ```sh
   python3 scripts/cet_waveforms.py
   ```
   依赖本机 `ffmpeg`（可通过环境变量 `FFMPEG` 指定路径），输出 `dist/data/cet-waveforms.json`。

## 3. 课程音视频 → 字幕 / 讲义草稿

1. **优先提取内嵌或伴随字幕**（`.srt` / `.vtt`），去除时间戳与口头禅，合并为语义段落；
2. 若无字幕，使用本地转写工具（如 whisper.cpp）导出草稿至 `tmp/`，随后必须对照专业术语与公式人工核对；
3. 原大体积视频文件**绝不**放入 `question-bank/` 或 `dist/`（避免超过 Cloudflare Pages 25 MiB 限制或无谓膨胀 R2 体积），仅保留整理后的 `.md` 讲义、关键示意图或轻量音频。

## 4. 交接前自检

- [ ] 音频文件可在本地正常解码且大小非 0，扩展名为 `.mp3` 或 `.m4a`。
- [ ] `cet-waveforms.json` 已重新生成且包含新增音频路径。
- [ ] 大体积视频原件仅留存在 `tmp/` 或外部存储，未污染仓库与 `question-bank/`。
