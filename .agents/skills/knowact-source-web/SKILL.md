---
name: knowact-source-web
description: >-
  Discover, fetch, download, and preprocess content directly from the web for
  KnowAct Academy—including search-driven acquisition of public past papers,
  answer keys, syllabi, open documentation, GitHub repositories, direct PDF/MP3
  links, and post-exam answer summary pages. Handles static vs. browser
  fetching, source cross-verification, provenance pinning (commit SHA / URL /
  fetch date), hotlink image localization, HTML to clean Markdown/LaTeX
  conversion, and lightweight external-link supplements (e.g.
  dist/cet6-supplements.mjs). Use when content needs to be fetched or sourced
  directly from the web rather than provided as local files.
---

# 从 Web 直接获取与预处理（检索 / 抓取 / 下载 → 本地中间态或外链补充）

适用于**没有现成离线文件、需要直接从互联网检索并获取**的来源：公开真题/试卷下载页、官方大纲与课程讲义、开源学习仓库（如 GitHub）、公开网页题库、音频/PDF 直链，或考后答案汇总页。

## 1. 获取方式选路（先判断如何把内容拿到 `tmp/`）

| Web 来源类型 | 推荐获取方式 | 后续策略 |
| --- | --- | --- |
| **只有主题/考次、没有现成 URL**（如“找 2025.06 四级真题与官方答案”） | 用联网搜索定位权威/高信誉公开来源（官方公告、知名教育站点、开源 GitHub 仓库），优先选有明确出处且可多源互校的页面 | 进入下方对应抓取路径；考后/非官方答案须交叉核对 |
| **静态 HTML 页面 / 公开 API / PDF·MP3·JSON 直链** | 下载或读取至 `tmp/web-fetch/`（记录 HTTP 状态、原始 URL、获取日期与 SHA-256），确认非错误页/404 HTML 伪装文件 | 按下方第 3 节清洗或交对应 `knowact-source-*` Skill |
| **JS 渲染页面 / 单页应用 / 需翻页展开的公开网页** | 使用浏览器工具打开并提取渲染后的完整内容与真实资源链接，保存快照至 `tmp/web-fetch/` | 同上 |
| **GitHub 等开源仓库** | 浅克隆或按固定 commit SHA 拉取到 `tmp/`，记录仓库 URL + commit SHA + 开源协议 | 按格式交 [knowact-source-plaintext](../knowact-source-plaintext/SKILL.md) 或 [knowact-source-adapt](../knowact-source-adapt/SKILL.md) |
| **受限页面（登录墙 / 付费墙 / 验证码 / 反爬网关）** | **立即停止抓取，禁止绕过** | 向用户报告具体受阻 URL，请用户自行下载/导出到本地后改走其他源 Skill |

> 下载任何 PDF / 图片 / 音频后先校验文件魔数与体积（防止把 404/跳转 HTML 错误页当成真实资源入库）。

## 2. 「本地化归档」vs「外链补充」决策

| 来源性质 | 推荐策略 | 后续衔接 |
| --- | --- | --- |
| **有明确开源许可或校内自建的在线讲义/文档** | 抓取或克隆到 `tmp/`，剥离导航栏/广告，转为干净 `.md`，图片本地化（若为资料且含多图则导出 `.pdf`），记录固定 URL/commit | [knowact-source-plaintext](../knowact-source-plaintext/SKILL.md) 或 [knowact-source-adapt](../knowact-source-adapt/SKILL.md) |
| **公开/开源在线题库或结构化真题（JSON/HTML/Markdown）** | 固定来源 URL/commit SHA，下载全部题图到 `tmp/<id>-source/assets/`，清洗 HTML/公式后映射为课程包或 `data/final-exam-papers/<paper-id>.json` | [knowact-source-adapt](../knowact-source-adapt/SKILL.md) → [knowact-ingest-questions](../knowact-ingest-questions/SKILL.md) / [knowact-ingest-exams](../knowact-ingest-exams/SKILL.md) |
| **扫描版 PDF / 图片型网页 / 听力 MP3 直链** | 落地到 `tmp/web-fetch/` 后校验完整性与分辨率，再按媒体类型分流 | PDF/图片 → [knowact-source-ocr](../knowact-source-ocr/SKILL.md)；音频 → [knowact-source-media](../knowact-source-media/SKILL.md) |
| **考后临时回忆 / 外部机构解析页**（无完整原卷 PDF 或不宜全文复制） | 不复制全文，仅提取场次信息、外链与经多源核验的对答案键，走轻量化补充模块（如 `dist/cet6-supplements.mjs`） | [knowact-ingest-exams](../knowact-ingest-exams/SKILL.md) |

## 3. 网页清洗、来源核验与本地化规则

1. **固定来源版本与出处**：
   - GitHub 来源尽量记录固定 commit URL（类似 `scripts/import_cet.py` 的 `REVISION` 或 `scripts/source_archives.py` 的固定提交链接），避免上游改路径后失效；
   - 在课程包 `source.url` / `source.rights` 或资料顶部注明原始来源 URL、协议与获取日期。
2. **禁止保留第三方图床热链（防盗链 / 离线失效）**：
   - 试题插图必须下载到 `tmp/<pack-id>-source/assets/` 并通过 `figures[]` 挂载（导入后进入 `course-pack-assets/<id>/` 并自动纳入离线清单）；
   - 学习资料中的 `.md` 若包含大量网页图片，鉴于 `index_knowledge.py` 当前不随 MD 复制外部本地图片，优先在本地排版后导出为 `.pdf` 入库，确保离线与 R2 访问稳定。
3. **HTML → Markdown + LaTeX 净化**：
   - 剥离 `<script>`、`<style>`、导航栏、评论区与追踪参数；
   - 还原 MathJax/KaTeX 渲染后的 DOM 回原始 LaTeX 源码（优先提取 `<annotation encoding="application/x-tex">` 或原始脚本节点，避免拿到支离破碎的纯文本公式）；
   - 将 HTML 实体与 `<sup>`/`<sub>` 规范为 LaTeX 或标准 Markdown。
4. **多源核验与合规底线**：
   - 涉及考试答案、公式定理或关键数据时，**尽量用 ≥ 2 个独立来源交叉核对**；仅单一非官方回忆来源时必须在说明或 `answerOrigin` 中显式标注（如「非官方参考答案」/「AI 核对」），存在分歧且无法独立复算的题目须标记隔离，不得硬凑为已核实标准答案。
   - 严禁绕过登录墙、付费墙、反爬挑战或 CAPTCHA 抓取受限内容。

## 4. 交接前自检

- [ ] 已确认抓取产物非 404/错误 HTML 页，PDF/图片/音频文件头与体积正常。
- [ ] 无残留第三方图片外链（试题插图均已落盘至 `tmp/<id>-source/assets/`）。
- [ ] 已保留来源 URL / commit SHA / 获取日期与版权/非官方口径说明。
- [ ] 抓取的原始 HTML、克隆仓库与临时下载文件仅存放于 `tmp/`，未污染仓库工作区。
