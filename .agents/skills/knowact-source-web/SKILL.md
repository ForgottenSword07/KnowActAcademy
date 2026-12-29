---
name: knowact-source-web
description: >-
  Preprocess web pages, online documentation, GitHub repositories, and
  post-exam answer summary links for KnowAct Academy. Handles source
  provenance pinning (commit SHA / URL), hotlink image localization, HTML to
  clean Markdown/LaTeX conversion, and lightweight external-link supplements
  (e.g. dist/cet6-supplements.mjs). Use when content originates from URLs or
  online repositories rather than local files.
---

# 网页与在线仓库源预处理（Web / Repo → 本地快照或外链补充）

适用于来源是网页链接、开源学习仓库（如 GitHub）、在线课程讲义或考后答案汇总页的内容。

## 1. 先做「本地化归档」vs「外链补充」决策

| 来源性质 | 推荐策略 | 后续衔接 |
| --- | --- | --- |
| **有明确开源许可或校内自建的在线讲义/文档** | 抓取或克隆到 `tmp/`，剥离导航栏/广告，转为干净 `.md`，图片本地化（若为资料则视图片量转 `.pdf`），记录固定 URL/commit | [knowact-source-plaintext](../knowact-source-plaintext/SKILL.md) 或 [knowact-source-adapt](../knowact-source-adapt/SKILL.md) |
| **开源/公开在线题库（JSON/HTML/Markdown 仓库）** | 固定来源仓库 commit SHA（便于复核追溯），下载所有题图到 `tmp/<id>-source/assets/`，清洗 HTML/公式后映射为课程包 | [knowact-source-adapt](../knowact-source-adapt/SKILL.md) → [knowact-ingest-questions](../knowact-ingest-questions/SKILL.md) |
| **考后临时回忆 / 外部机构解析页**（无完整原卷 PDF 或不宜全文复制） | 不复制全文，仅提取场次信息、外链与经核验的对答案键，走轻量化补充模块（如 `dist/cet6-supplements.mjs`） | [knowact-ingest-exams](../knowact-ingest-exams/SKILL.md) |

## 2. 网页清洗与本地化规则

1. **固定来源版本与出处**：
   - GitHub 来源尽量记录固定 commit URL（类似 `scripts/import_cet.py` 的 `REVISION` 或 `scripts/source_archives.py` 的固定提交链接），避免上游改路径后失效；
   - 在课程包 `source.url` / `source.rights` 或资料顶部注明原始来源与核对日期。
2. **禁止保留第三方图床热链（防盗链 / 离线失效）**：
   - 试题插图必须下载到 `tmp/<pack-id>-source/assets/` 并通过 `figures[]` 挂载（导入后进入 `course-pack-assets/<id>/` 并自动纳入离线清单）；
   - 学习资料中的 `.md` 若包含大量网页图片，鉴于 `index_knowledge.py` 当前不随 MD 复制外部本地图片，优先在本地排版后导出为 `.pdf` 入库，确保离线与 R2 访问稳定。
3. **HTML → Markdown + LaTeX 净化**：
   - 剥离 `<script>`、`<style>`、导航栏、评论区与追踪参数；
   - 还原 MathJax/KaTeX 渲染后的 DOM 回原始 LaTeX 源码（优先提取 `<annotation encoding="application/x-tex">` 或原始脚本节点，避免拿到支离破碎的纯文本公式）；
   - 将 HTML 实体与 `<sup>`/`<sub>` 规范为 LaTeX 或标准 Markdown。
4. **合规与质量校验**：
   - 严禁绕过登录墙、付费墙或反爬/验证码抓取受限内容；遇到此类页面应中止并告知用户提供本地导出文件。
   - 外部考后非官方答案必须在说明中标注「非官方参考答案」，避免与正式官方答案混淆。

## 3. 交接前自检

- [ ] 无残留第三方图片外链（试题插图均已落盘至 `tmp/<id>-source/assets/`）。
- [ ] 已保留来源 URL / commit 与版权/口径说明。
- [ ] 抓取的原始 HTML/克隆仓库仅存放于 `tmp/`，未污染工作区。
