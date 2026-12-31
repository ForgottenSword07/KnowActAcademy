# 知行Hub 迁移复审

> **记录口径**：本文件仅记录**里程碑级变更**（跨模块新特性、架构/存储/同步变更、课程包导入、数据口径变化及验证基线）。日常缺陷修复、文案与单 commit UI 微调请直接查阅 `git log`。
> 2026-11-17 及以前的旧版前端历史记录已归档至 [archive/REVIEW-legacy-2026.md](archive/REVIEW-legacy-2026.md)。

## 2026-12-31 PWA 安装为 App 与原生安装提示

- **PWA 与独立窗口**：新增 `dist/manifest.webmanifest`（`display: standalone`、相对 `start_url`/`scope`/`id: "./"` 兼容根路径与子路径）、192/512/maskable 图标及 `index.html` 的 iOS/Android standalone 元数据；`server.py`、`dist/_headers` 与 Vite 开发服务器补齐 `manifest.webmanifest` 的 MIME。
- **轻量 Service Worker 与离线兼容**：`src/infra/pwa.ts` 启动时注册无版本参数的轻量 `sw.js` 以满足可安装性且不预下载离线清单；进入离线题库时 `src/infra/offline-client.ts` 检测并升级为版本化离线 Worker，`dist/sw.js` 兼容两种模式，`zhixing.offline.v1` 协议不变。
- **安装页面与提示**：新增 `#/install`（`src/features/install/`）提供运行模式检测、一键安装、按设备手动步骤与「为何仍可能看到浏览器导航栏」说明；学习概览仅在 `beforeinstallprompt` 可用（Chromium 系可拉起浏览器原生安装对话框）且未安装/未关闭提示时显示与 AI 提示同款的可选安装卡片，iOS Safari 等不兼容平台不主动提示；关闭状态按路径存于 `localStorage['zhixing-install-prompt-dismissed:<path>']`。
- **文档与验证**：同步 `README.md`、`README.en.md`、`AGENTS.md`、本文件与 `docs/FRONTEND_ARCHITECTURE.md`（顺带刷新过期的功能页数量 `15 → 19`、`_site` 文件数/体积 `120/10.65 MiB → 124/10.25 MiB` 与测试基线 `255→259`、`70→71`）；`npm run typecheck`、`npm test` **259 / 259**、`npm run test:python` **71 / 71**、`npm run build:pages`、`npm run build:split && npm run verify:split` 通过，并完成无头 Chromium 的根路径/子路径安装提示与离线 Worker 升级验证。

## 2026-12-31 品牌更新：知行Hub

- 项目品牌由「知行学习」统一更新为「知行Hub」：页面标题、加载文案、导航栏、AI 系统提示词、关于页、404 页、同步后端与文档同步更名（历史归档与旧交付记录保留原名）。
- 标签页图标、Apple Touch Icon 与品牌 PNG 更换为与页内一致的仅单字「知」样式：圆角主色方块 + on-primary 粗体「知」，明暗主题分别使用对应 MD3 令牌色。
- 桌面 Navigation Rail 展开标题与移动端 Navigation Drawer 标题下新增品牌小标题「知是行之始，行是知之成」。

## 2026-12-31 高等数学新增教材「同济第八版·上册」扩展包

- **新教材扩展包（`data/packs/calculus-tongji8/`）**：将同济大学数学科学学院《高等数学》第八版上册与《高等数学习题全解指导（配第八版）上册》两份扫描件逐页整理为 `tmp/tongji8-source/`，以 `--extends calculus --textbook-id tongji8 --textbook-name "高等数学（同济第八版·上册）"` 导入为 `calculus` 科目的新教材。共 **888 道解答题**：教材例题 **310 道**（含教材解答）与各节习题、总习题 **578 道**（含官方习题全解），覆盖第 1—7 章、46 节与 7 个总习题（53 个节级知识节点），含 **71 张**教材/习题解答插图；答案均为官方来源（`answerOrigin: official`），原书印刷笔误已在解析/NOTE 或 `pack.json` notes 中说明。
- **验证脚本适配**：`scripts/verify_site.py` 放宽基础科目清单校验，允许扩展课程包为 `calculus` 等主库科目追加教材/章节/题量，同时继续校验科目 ID/名称与合并后的精确计数。
- **数据口径**：数学主库保持 8,425 条不变；课程包并入 2,475 题（普通化学 302 + 普通化学·101计划 97 + 区域国别 119 + 实验室安全 1069 + 同济高数 888），合并后站点题目索引 **10,900** 条，课程包插图共 **97 张**（新增 71 张）；站点 `_site/` 120 文件 / 10.65 MiB，外部资产 `assets/` 3,003 文件 / 909.89 MiB。同步更新 `README.md`、`README.en.md`、`AGENTS.md`、`docs/COURSE_PACKS.md`、`docs/FRONTEND_ARCHITECTURE.md` 与 `tests/test_course_packs.py`。
- **验证**：`npm run check:bank`、`npm run typecheck`、`npm test` **255 / 255**（含全部课程包 KaTeX 严格校验）、`npm run test:python` **70 / 70**、`npm run build:split` 与 `npm run verify:split` 全部通过（10,900 题，课程包插图 97 张）。

## 2026-12-31 普通化学新增教材「普通化学·101计划」扩展包

- **新教材扩展包（`data/packs/chemistry-gc101/`）**：将 `tmp/general-chemistry-source/` 的 97 道半成品习题（杨娟主编，高等教育出版社，2025，“101计划”核心教材，第 2—7 章课后习题）适配为 `tmp/chemistry-gc101-source/`：按新书 6 章重建 22 个知识节点并重映射全部 `kp_ids`（第 2 章原子结构、第 3 章分子结构与晶体结构、第 4 章物质状态、第 5 章化学热力学、第 6 章化学平衡、第 7 章化学动力学），再以 `--extends chemistry --textbook-id gc101 --textbook-name "普通化学·101计划"` 导入为 `chemistry` 科目的新教材（章节 ID 前缀 `gc101-`，与默认教材「普通化学原理」按教材独立切换）。97 题均为解答题，原书未附参考答案，参考答案与解析统一标注 `answerOrigin: ai`；含习题 3.4、5.2 两张教材插图。
- **数据口径**：数学主库保持 8,425 条不变；普通化学科目两本教材共 399 题（《普通化学原理》302 + 《普通化学·101计划》97）；合并后站点题目索引 8,425 + 302 + 97 + 119 + 1069 = **10,012** 条（课程包插图共 26 张）。同步更新 `README.md`、`README.en.md`、`AGENTS.md`、`docs/COURSE_PACKS.md`、`docs/FRONTEND_ARCHITECTURE.md` 与 `tests/test_course_packs.py`；一并刷新了 `AGENTS.md` / `docs/FRONTEND_ARCHITECTURE.md` 中过期的 `_site` / `assets` 文件数、体积及验证基线。
- **验证**：`npm run check:bank`、`npm run typecheck`、`npm test` **255 / 255**（含课程包 KaTeX 严格校验）、`npm run test:python` **70 / 70**、`npm run build:split` 与 `npm run verify:split` 全部通过（10,012 题，课程包插图 26 张）。

## 2026-12-31 全章随机改为无限练习

- **无限随机会话（`src/domain/practice.ts`、`src/shared/QuestionSessionView.tsx`）**：非单一小节且未分批的随机练习（刷题页整章随机与组题全量随机）按无限练习处理——不保留「上一题」按钮与键盘 `←`，无固定总数/完成态；当前题池耗尽后由 `nextInfiniteRandomCycle` 重新洗牌进入下一轮并避免连续重复，题池仅 1 题时给出提示。
- **累计统计与结束本轮**：无限模式维护独立的答对/答错累计（重复抽到同一题不会覆盖计数）与答错题回顾；跳过不计入对错、不写错题本或作答统计；页头新增「结束本轮」查看已答/答对/答错/正确率摘要，可继续或重练本轮。小节随机与自定义组题有限分批仍保持有限会话与进度/未答显示。
- **文档与验证**：同步 `README.md`、`README.en.md`、`docs/FRONTEND_ARCHITECTURE.md`；`npm run typecheck`、`npm test` **255 / 255** 与 `npm run build:pages` 通过。

## 2026-12-31 组题模块独立会话与刷题公共组件抽离

- **组题独立作答（`src/features/compose/ComposePage.tsx`、`ComposeSessionView.tsx`、`src/domain/practice.ts`）**：从自定义组题启动后不再跳转 `/practice`，仍在 `#/compose` 路由内作答（`?session=1` 为可恢复顺序会话，`?session=random` 为临时随机会话）；顺序会话独立持久化到新增的 `state.composeSession`（备份校验与存储同步兼容），随机会话仅保存在组题页内存；退出/完成后按 `session.scope` 还原组题配置 Hash。删除跨模块的 `practice-launch` 启动交接与 `ephemeral-session`，`PracticePage` 移除组题来源分支。
- **公共答题组件抽离（`src/shared/`、`src/features/practice/`）**：将 `QuestionSessionView`（原 `PracticeSessionView`，支持自定义标题与返回文案）、`AiAssistantPanel`、`HandwritingPad`、`RichHtml`、`SafeAiText` 迁至中立的 `src/shared/`，刷题、组题、真题、错题、AI 出题统一引用；`PracticeSettingsControls` 位于 `src/design-system/`。
- **验证**：`npm run typecheck`、`npm test` **255 / 255**、`npm run build:pages` 通过；浏览器实测组题顺序/随机会话均停留在 `#/compose`，退出还原配置、刷新恢复顺序会话、随机会话刷新后临时结束。

## 2026-12-31 移除独立模拟考试模块，组题与真题互动答题加入限时及 AI 禁用开关

将模拟考试的限时自测能力收拢到自定义组题与历年真题互动答题，减少一级入口与重复答题/判卷实现：

- **移除模拟考试模块**：删除 `src/features/exams/`、`src/domain/exam.ts`、`src/infra/ai-exam-grader.ts` 及专属测试（`tests/exams.test.mjs`、`tests/exam-chapters-browser.mjs`），从 `src/registry/index.ts` 移除注册，概览快捷入口替换为「自定义组题」。**保留** `state.exams`、IndexedDB `exam:*` 键、`dist/core.mjs` 备份校验与 `sync.ts` 字段以兼容旧备份/快照；`#/exams` 与旧 `#/exam/<id>` 回落概览，数据页继续显示历史考试记录。
- **共享练习选项（`src/domain/practice-options.ts`、`src/features/practice/PracticeSettingsControls.tsx`）**：统一「限时」开关（1–240 分钟，默认 30）与「禁用 AI」开关控件，供组题与真题答题页复用。
- **自定义组题（`ComposePage.tsx`、`domain/practice.ts`、`PracticePage.tsx`、`PracticeSessionView.tsx`）**：配置区新增限时与禁用 AI 开关，分别写入 Hash 参数 `minutes` / `ai=off` 并保存在 `session.scope.timeLimitMinutes` / `aiDisabled`（返回组题页时还原）；限时会话按 `session.startedAt` 显示倒计时，到期自动结束本组并禁止补做/继续作答，重练本组或换一组后重新计时；禁用 AI 辅助时隐藏提示、解析、详解、举一反三与页面模型切换条，保留 AI 批改 / AI 等价复判，AI 面板以仅批改模式打开（不提供追问与展开详解）。
- **历年真题互动答题（`domain/final-exams.ts`、`FinalExamPracticeView.tsx`）**：答题页顶部提供相同的限时与禁用 AI 开关，设置随独立进度保存在本机 `zhixing.final-exams.progress.v1`（`timeLimitMinutes` / `timeStartedAt` / `aiDisabled`），限时到期自动结束本卷，禁用 AI 辅助时仅保留 AI 批改 / AI 等价复判；不写入主题库统计、错题本或云端同步。
- **文档与验证**：同步 `README.md`、`README.en.md`、`docs/FRONTEND_ARCHITECTURE.md`、`docs/CONTENT_EXPANSION.md`、`docs/QUESTION_DIFFICULTY.md` 与相关 `.agents/skills/`；`npm run typecheck`、`npm test` **255 / 255**、`npm run build:pages` 通过。

## 2026-12-30 刷题/组题导航精简、随机练习临时化与会话显示分层

统一整理新版刷题与组题模块的目录导航、随机练习会话存储与答题显示规则：

- **目录与筛选（`src/features/practice/PracticeHubView.tsx`、`src/design-system/components.tsx`）**：
  - 移除教材级快捷刷题按钮，教材目录改为无折叠的单列章节列表（题量、进度与 MD 箭头）。
  - 新增通用 MD `FilterChip`，替换科目、教材与小节的手写胶囊控件；小节改为章页内原地筛选（`?section=<id>`），支持「全部」、激活勾选、题量、禁用 0 题小节及 URL 往返，筛选与分页状态保留。
  - 「顺序/随机刷本章/本节」按钮作用域跟随激活小节；组题与 AI 出题入口携带当前小节。
- **路由与随机会话（`src/domain/practice.ts`、`src/features/practice/ephemeral-session.ts`、`src/features/practice/PracticePage.tsx`、`src/features/compose/ComposePage.tsx`）**：
  - 旧小节直达路径归一化为「父章 + `sectionId`」；`parsePracticeRoute` 新增 `randomSessionRequested` 与 `isRandomPracticeSession`。
  - 随机练习改为临时会话 `#/practice?session=random`，通过一次性内存交接启动，不写入 `state.practice`，不产生恢复点/备份/同步记录，也不覆盖已有顺序存档；答题记录与统计仍正常写入。
- **作答显示规则（`src/features/practice/PracticeSessionView.tsx`）**：
  - 单题直达只加载该题，隐藏上/下题、题号、进度与对/错/未答全部计数，禁用键盘切题；面包屑显示题目来源。
  - 进度条按当前题号位置更新（切题/跳题/跳过未答题均生效），不再只随提交答案变化。
  - 按层级控制统计：小节刷保留对/错/未答及进度（小节随机刷显示进度但隐藏题号导航）；章节刷隐藏未答数（随机模式隐藏进度与题号栏）；单题隐藏整个统计/进度栏。
- **文档与验证**：同步 `README.md`、`README.en.md` 与 `docs/FRONTEND_ARCHITECTURE.md`；`npm run typecheck`、`npm test` **258 / 258**、`npm run build:pages` 通过。

## 2026-12-30 习题多教材扩展管线、四级路由与进度恢复前向兼容

在不改动 `dist/data/bank.json` 且不破坏数学证据映射（`dist/question-evidence.mjs`）的前提下，统一打通数学与化学（及未来任意学科）的多教材扩展与 `/科目/教材/章节/题目` 四级交互路径：

- **构建期扩展包与默认教材命名（`scripts/course_packs.py`、`scripts/import_course_pack.py`、`scripts/pack_questions.py`）**：
  - 支持 `extendsSubjectId` + `textbook`（CLI：`--extends`、`--textbook-id`、`--textbook-name`、`--school`、`--default-textbook-name`），自动为扩展包章节 ID 加 `<textbook-id>-` 前缀防冲突，保留题目 `source.format: "pack"`，`compose_bank()` 深拷贝科目避免修改 `base_bank`。
  - 自动补齐默认教材名称：`calculus` / `linear` → `NEUMath`（`school: "neu"`）、`chemistry` → `普通化学原理`，`lab-safety` / `regional-intercultural` 及其余科目 → `默认`。
  - `pack_questions.py` catalog 精简字段补传 `textbookId`。
- **模型透传与进度恢复前向兼容（`dist/core.mjs`、`dist/preferences.mjs`）**：
  - `normalizeBank` 透传 `subject.textbooks` 及章节/题目 `textbookId`；`normalizeStudySettings` 透传 `textbooks` 偏好映射（为空时省略以保持既有严格断言兼容）。
  - 放宽 `validateBackup` 对 `zhixing.progress-backup.v1` 的 `bankRevision` 严格相等锁：同为 `pdf-*` 托管题库扩展后，只要备份引用的全部 `questionId` 在当前题库中存在即可恢复。
- **四级路由与 UI（`src/domain/bank.ts`、`src/domain/practice.ts`、`src/features/practice/`、`src/features/compose/`、`dashboard/`、`exams/`）**：
  - 新增 `resolveSubjectTextbooks`、`hasMultipleTextbooks`、`resolveActiveTextbookId`、`chaptersForTextbook`、`questionTextbookId` 与 `topLevelChapters(subject, textbookId?)`；`parsePracticeRoute` / `buildPracticePath` 支持 `#/practice/:subjectId/:textbookId/:chapterId/:questionId`，完全兼容 `?subject=&chapter=`、`?session=1` 与 `?ids=...`。
  - 新增 `PracticeBreadcrumb`（四级面包屑始终展示当前教材名）；教材切换条仅在多教材科目显现（单教材科目无感直通）；支持单章下钻与单题直达 URL（切题同步更新 Hash）；同步适配学习概览与模拟考试页。
  - **拆分「自定义组题」独立一级模块（`#/compose`）**：抽离共享 `QuestionPreviewDialog.tsx`，新增 `src/features/compose/`（独立懒加载 chunk 21.53 kB / gzip 7.08 kB）与 `toggleTextbookChapters`、`buildComposeHash`、`scope.origin`，支持全选本科目全部教材及按教材独立全选（互不干扰）、题型/状态/关键词筛选；题池由所选章节与筛选条件决定，不展示题池预览也不提供单题手工控制；`PracticeHubView.tsx` 精简为纯四级目录浏览与顺序/随机刷本教材/本章（1,453 行 → ~660 行，`PracticePage` chunk 57.75 kB → 45.56 kB）；学习概览「随机抽题」入口改指 `#/compose`。
- **文档与技能同步**：更新 `docs/COURSE_PACKS.md`、`docs/CONTENT_EXPANSION.md` 及 `.agents/skills/knowact-ingest-questions/`、`knowact-content-router/`。
- **验证**：`npm run typecheck` 通过、`npm test` **257 / 257**（含 `tests/textbook-routing.test.mjs` 的四级路由、默认教材回落与跨教材独立勾选/组池用例）、`.venv/bin/python -m unittest discover -s tests -p "test_*.py"` **70 / 70**、`vite build` + `build_static.py --split-assets assets` + `verify_site.py --assets-root assets` 静态校验通过（9,915 道题：主库 8,425 + 课程包 1,490）。

## 2026-12-30 全项目多行/块级公式支持与渲染管线统一

在保持 `dist/data/bank.json` 与 `bank.revision` 严格不可变的前提下，分 5 个阶段完成全站多行/块级公式（`$$...$$`、`\[...\]`）架构统一与体验升级：

- **统一富文本 Markdown + 多行公式编译器（`scripts/rich_markdown.py`）**：抽离共用编译器并接入 `scripts/index_knowledge.py`（`renderer: 3`）、`scripts/import_course_pack.py` 与 `experiments/pdf-documents/publish_final_exams.py` 互动真题卷编译。先屏蔽代码块再保护块级与行内定界符，多行 `$$...$$` / `\[...\]` 不插入 `<br>`、不误触列表/表格/斜体，自动转义 `<`/`&`；修复 `data/final-exam-papers/*.json` 发布输出中的 19 处未转义 `<`，并修正 `question-bank/实验室安全与环保/整理版/第五章_玻璃仪器与机械设备安全.md` 中 2 处 `\text{MPa·m}^3` 为 `\text{MPa}\cdot\text{m}^3`。
- **期末真题原卷 Schema 与发布管线升级**：`scripts/final_exam_sources.py` 新增显式块级公式 token `'d'`；`experiments/pdf-documents/check_latex.cjs` 在保持数组入参向后兼容的基础上新增 `{ inline, display }` 双向校验；`publish_final_exams.py` 支持多行 `$$...$$` 围栏块、按 `displayMode` 校验全部 49 套真题（286 页、6,558 条原卷公式及 8 套互动卷 184 题）；`src/features/final-exams/FinalExamsPage.tsx` 显式渲染 `'d'` 为可横向滚动的 `.math-block`。
- **数学核心主库 8,425 题零破坏块级提升与大算符堆叠**：新增 `src/infra/math-display.ts` 并接入 `src/features/practice/RichHtml.tsx`、`src/infra/resources.ts`（`renderMathIn` `preProcess`）与 `src/features/practice/SafeAiText.tsx`——在不改动 `dist/data/bank.json` 的情况下：
  - 将独占段落复杂公式（Tier 1）及解析句界处的 `aligned`/`align*`/`gathered`/`cases`/长推导（Tier 2）自动提升为 `displayMode: true`（实测覆盖 **1,400 道题、1,698 个公式块**：题干 281 处、解析 1,417 处）；
  - 归一化 OCR 算符（`1,109` 处 `\mathrm{l}\mathrm{i}\mathrm{m}`、`1,502` 处 `\operatorname*{lim}` → `\lim`，`1,461` 处裸 `∑` → `\sum`），并对非 `compact` 模式的行内大算符公式（`\lim`/`\sum`/`\prod`/`\int`，覆盖 `bank.json` **4,539 处**）前置 `\displaystyle` 实现上下标垂直堆叠；
  - 选项与手写板标题显式传入 `mathMode="option"` / `"compact"`，列表 2 行摘要传入 `compact: true` 并配合 `.rich-excerpt` 保持紧凑不裁切。
- **全站严格 KaTeX 校验**：升级 `tests/native-bank.test.mjs`、`tests/supplemental-analysis.test.mjs`、`tests/section-knowledge.test.mjs` 与 `tests/test_final_exams.py`，新增 `tests/test_rich_markdown.py`、`tests/math-display.test.mjs` 与 `tests/math-corpus.test.mjs`，覆盖数学主库、课程包、学习资料、期末真题原卷与互动卷（含增强后 >50,000 条公式零报错及 `<munder>`/`<munderover>` 堆叠断言）。
- 验证：`npm run typecheck`、`scripts/check_bank.py`、`npm test`（250 项）、`npm run test:python`（68 项）、`npm run build:pages`、`build_static.py --split-assets assets` 与 `verify_site.py --assets-root assets` 全部通过。

## 2026-12-30 实验室安全与环保课程包扩充：silab 平台题库

将暨南大学实验室安全管控平台（silab.jnu.edu.cn）新增题库并入 `lab-safety` 课程包：

- **入库范围**：平台原始拉取 1140 题，分类内去重后 1134 题；按规范化题干/选项/答案合并跨分类完全重复 106 题后，新增 1028 题（另有 16 组“同题干但选项/题型不同”的变体题保持独立）。合并后课程包共 **1069 题**（判断 664、单选 314、多选 90、主观 1），按现有课程包 5 章 + 新增第 6 章（实验室生物安全基础）归为 6 章、19 个知识节点。
- **分类与模型对比**：30 题分层抽样中，常规模型与 `google/gemini-decision-2` 在 25 道无歧义题均 25/25 一致，全量 30 题分别为 28/30、29/30，分歧集中在跨主题边界题；`gemini-decision-2` 置信度更有区分度且成本更低，因此采用“`gemini-decision-2` 全量初筛 + 置信度 <0.7 的 154 题常规模型复核”的混合流程（一致 107、分歧 47，最终采用复核结果并保留原始预测）。
- **口径与文档**：silab 题目答案来自平台接口 `rightAnswer`（`answerOrigin: official`），无逐题解析；原分类、未合并序号、questionId 与知识分类页面保留在 `source` 字段。数学主库保持 8,425 条不变；合并后站点题目索引 8,425 + 302 + 119 + 1069 = **9,915** 条。同步更新 README（中英文）、`docs/COURSE_PACKS.md`、`docs/FRONTEND_ARCHITECTURE.md`、`AGENTS.md`；原始拉取与按章归类证据保留在 `tmp/silab-source/organized/chapters/`。
- 验证：`npm run check:bank`、`npm run typecheck`、`npm test`（242 项）、`npm run test:python`（61 项）、`npm run build:split`、`npm run verify:split` 全部通过。

## 2026-12-30 课程包：实验室安全与环保

基于 `tmp/实验室安全与环保.pdf` 课件中的课堂练习、投票题与主观题新增课程包 `lab-safety`：

- **入库范围**：整理 41 题（单选 25、多选 15、主观解答 1），覆盖第 1—5 章（实验室安全概述、火灾预防与逃生、危险化学品、化学实验室安全用电、玻璃仪器与机械设备安全），共 13 个知识节点；课件中重复幻灯片出现的题目已合并去重。
- **图片题与答案口径**：实验操作识别、危险化学品警示标志与触电类型等题目裁切课件原图作为题干/选项插图（15 张）；课件无逐题官方答案，参考答案与解析依据课件正文整理并由 AI 推导，统一标注 `answerOrigin: ai`（界面显示 AI 参考推导）。
- **数据口径**：数学主库保持 8,425 条不变；合并后站点题目索引 8,425 + 302 + 119 + 41 = **8,887** 条。同步更新 README（中英文）、`docs/COURSE_PACKS.md`、`docs/FRONTEND_ARCHITECTURE.md` 与 `AGENTS.md`；课程包资产测试改为按全部课程包资产汇总校验。
- 验证：`npm run check:bank`、`npm run typecheck`、`npm test`（242 项）、`npm run test:python`（61 项）、`npm run build:split`、`npm run verify:split` 全部通过。

## 2026-12-30 课程包：区域国别与跨文化沟通

基于 `tmp/区域国别与跨文化沟通/` 下 6 份 Unit Answer keys（Unit 1、2、3、5、6、9）新增课程包 `regional-intercultural`：

- **入库范围**：仅录入判断题（23）、选择题（60）与 Blind Box 案例分析（36），共 **119 题**；Discussion Questions、Translation、Toolkit Reflection、Writing Task 等开放任务不入库。覆盖 6 个 Unit、24 个知识节点，无插图。
- **答案键适配**：原文件为答案键而非完整试卷；缺失题干/选项的阅读与词汇选择题依据答案键中的答案、选项释义或解释整理还原，并在 `source.ref` 与 `pack.json` 的 `notes` 中注明；案例分析的背景、问题与参考答案保持源文件英文语言。Unit 1 Vocabulary、Unit 5/9 Text A Reading Comprehension 因信息不足未入库；Unit 5 Knowledge Check 仅可还原 3 题；Unit 9 Knowledge Check 由情境匹配改写为概念定义匹配。
- **数据口径**：数学主库保持 8,425 条不变；合并后站点题目索引 8,425 + 302 + 119 = **8,846** 条。同步更新 README（中英文）、`docs/COURSE_PACKS.md`、`docs/FRONTEND_ARCHITECTURE.md` 与 `AGENTS.md`。
- 验证：`npm run check:bank`、`npm run typecheck`、`npm run test:python`（61 项）、`npm test`（242 项）、`npm run build:split`、`npm run verify:split` 全部通过。

## 2026-12-29 AI 跨学科提示词微调、AI 出题与单题临时导入/导出

在现有 BYOK AI 助教基建上，完成跨学科提示词兼容微调与独立懒加载的 AI 出题模块（工具分组 `#/ai-practice`）：

- **跨学科提示词与出题 Schema**（`src/domain/ai-prompts.ts`、`src/domain/ai-question-codec.ts`）：
  - 微调 `BASE_SYSTEM_PROMPT`、`OCR_SYSTEM_PROMPT`、`hint`、`grade`、`explain`、`deepen` 去除仅限数学/化学的表述，适配理工、医学、经管、人文社科、语言、计算机等任意大学课程（含外语题干/选项与中文解析规则）。
  - 新增 `generate` 系统提示词与 `topic`（按章节/小节知识卡/学习资料/错题薄弱点）/ `variation`（原题举一反三）子补丁，JSON Schema 强制 `derivation` 位于 `answer` 与 `options` 之前（先验算后出题）。
  - 新增单题临时导入/导出格式 `zhixing.ai-question.v1`（≤ 128 KiB），严格拒绝数组、多题批量包与完整题库/备份文件，导出自动省略内部草稿 `derivation`。
- **共享安全渲染与独立临时练习区**（`SafeAiText.tsx`、`ai-generated-store.ts`、`src/features/ai-practice/`）：
  - 抽离 `SafeAiText` 与 `useKatexReady`，所有 AI 生成与导入内容零 `innerHTML` 渲染（仅 KaTeX `trust: false`）。
  - 新增独立 `localStorage` 隔离存储 `zhixing-ai-generated:<rootPath>`（上限 20 题），**绝不调用 `recordAttempt`、不修改主库/云同步/主备份**。
  - 复用刷题答题区并支持**四类题型未作答直接点击「查看答案与解析」**（展开参考答案、选项高亮、解析与可折叠 `derivation`），内置单题导出、复制 JSON、再出一道变式与嵌入 `AiAssistantPanel`（标注 `answerOrigin: 'ai'`）。
- **入口接入**：独立「AI 出题」（`#/ai-practice`）内置「AI 生成新题」与「临时导入单题」；刷题中心仅在 AI 就绪时显示 `AI 出题`；刷题作答反馈区、错题本与学习资料阅读器在 AI 就绪时分别提供「举一反三」与「按本节资料 AI 出题」。

验证：`npm run typecheck` 通过、`npm test` **222 / 222**（含新增 3 组跨学科出题与单题 codec 单测）、`npm run build:pages`（`AiPracticePage` 独立懒分包）、`npm run build:next && npm run verify`（8,727 题、40,879 张共享插图）及 Playwright 端到端实测全部通过。

## 2026-12-29 纯前端自带 Key（BYOK）AI 评判、错题解析与追问助教

在保持零重型运行时依赖、不改动主学习库/同步/备份格式的前提下，新增可选的纯前端直连 AI 助教能力（未配置或离线时设置页外完全隐藏，零额外 chunk 加载）：

- **核心基建与安全隔离**（`src/infra/ai-config.ts`、`src/infra/ai-client.ts`、`src/infra/ai-media.ts`、`src/domain/ai-prompts.ts`）：
  - **存储隔离**：AI 配置与 Key 独立存储于 `zhixing-ai:<appBaseURL().pathname>`，支持 `localStorage` 与「仅本次会话（`sessionStorage`）」切换及一键清除，严禁写入 `studySettings`、IndexedDB 学习库、云端同步或三种备份导出。
  - **双协议最小客户端 + SSE 流式输出**：零 SDK 封装 `openai-compatible`（含 `response_format` 400 自动降级）与 `gemini`（默认 `x-goog-api-key` 请求头，可选查询参数兼容 CORS）适配器，文本模式支持 SSE 流式输出、`AbortController` 取消与分类错误提示。
  - **四档视觉路由与硬门禁**：纯文本直走主模型；含题干/选项/解析插图或手写笔迹时，优先主模型 `vision` 多模态直通，其次走独立 `ocrModel` 两段式转写（内存缓存 + 折叠核对），两者皆无时硬拦截并引导前往偏好设置，严禁静默丢图；所有图片与手写草稿均经离屏 Canvas 铺白底裁边压缩（长边 ≤ 1280px、单次上限 6 张）。
  - **四大模式 + 统一多轮追问**：`hint`（L1/L2/L3 渐进提示，硬边界禁传答案/解析）、`grade`（`solution` 批改与 `fill` 等价复判 JSON 容错解析、联动原有自评落库）、`explain`（错题深度解析）、`deepen`（答对后严谨性核查 / 速解 / 变式与「拿不准」复盘），动态注入 `answerOrigin === 'ai'`（化学包）与 `analysisMissing` 补丁，追问保留首轮锚点 + 滑动窗口裁剪且默认不重发历史图片。
- **界面接入与 XSS 防护**（`src/features/ai-settings/`、`HandwritingPad.tsx`、`AiAssistantPanel.tsx`、`PracticePage.tsx`、`ReviewPage.tsx`）：
  - AI 配置独立为侧栏「系统」分组下的 `#/ai-settings`（「AI设置」，`AiSettingsPage.tsx`，偏好设置页保持纯粹），提供 Chatbox 风格供应商注册表（预置 OpenAI / Google Gemini + 自定义供应商与快捷模板）、模型能力标记、拉取模型列表、连接测试与 7 档思考强度配置（`default` / `off` / `minimal` / `low` / `medium` / `high` / `xhigh`，自动区分 Gemini 3/4 `thinkingLevel`、Gemini 2.5 `thinkingBudget` 与 OpenAI `reasoning_effort`，并支持 400 自动降级与思考 token 预算扩展）。
  - 刷题页按状态提供「给点提示」「AI 批改 / 等价复判」「AI 错题解析」「AI 详解 / 追问」入口，并在刷题页与 `AiAssistantPanel` 内均可实时切换模型与思考强度；错题页（`#/review`）支持点击「AI 解析」直接弹窗打开懒加载的 `AiAssistantPanel`；手写板抽离 `renderInkToDataUrl` 白底裁边导出。
  - AI 文本严禁写入 `innerHTML`，纯文本走 Preact 节点，公式片段仅经 `katex.renderToString(..., { trust: false })` 渲染。

验证：`npm run typecheck` 通过、`npm test` **212 / 212**（含 12 组 `tests/ai.test.mjs` 单测，覆盖 `minimal`/`xhigh` 与 400 自动降级）、`npm run build:pages`（`_site/` 109 文件、10.14 MiB）、`npm run build:next && npm run verify`（8,727 题、40,879 张共享插图全量校验）及 Playwright 端到端浏览器实测（未配置零 UI/零 chunk 加载、独立 `#/ai-settings` 入口、刷题页与面板实时切换模型及 `xhigh`/`minimal` 思考强度、XSS 免疫与 KaTeX 渲染、SSE 流式提示/追问/评判/答对详解、纯文本模型含图硬拦截、OCR 两段式转写、错题页弹窗解析、会话存储隔离）全部通过。

## 2026-12-29 补充《题库与资料库扩充指南》与工作区内容扩充 Skills

梳理仓库全部内容管线与现有文档缺口，新增扩充文档并拆分为可复用的工作区技能组（`.agents/skills/`）：

- **新增 [CONTENT_EXPANSION.md](CONTENT_EXPANSION.md)**：补齐课程包（`meta.json` / `taxonomy.json` / `questions.jsonl` 完整字段与题型示例）、学习资料库（`question-bank/` + `data/study-materials.json` + `index_knowledge.py` 与 `.docx` 限制、习概配对规则、数学小节知识卡）、历年期末真题（命名正则、校对稿与插图坐标语法、扩展新科目所需修改的 3 处代码点）、英语四六级（`import_cet.py`、`cet_waveforms.py`、答案键与双栏 OCR、写译笔记锚点与 `cet6-supplements.mjs`）、数学主库红线与非破坏性编辑层，以及 Git 跟踪边界与 Cloudflare Pages / R2 拆包同步闭环。
- **新增 10 个工作区 Skills（`.agents/skills/knowact-*`）**：按「总路由 + 5 类源形态（`plaintext` / `ocr` / `adapt` / 补充 `media` 音视频听力 / 补充 `web` 网页与在线仓库）× 4 类目标内容形态（`materials` 资料 / `questions` 固定试题 / `exams` 整卷套题 / 补充 `overlays` 非破坏性增强层）」正交拆分，附课程包 Schema 参考文件 `knowact-ingest-questions/references/course-pack-schema.md`。
- **同步文档索引与课程包文档**：更新 [README.md](README.md) 文档地图与目录速览，并将 [COURSE_PACKS.md](COURSE_PACKS.md) 的构建与发布步骤更新为现行 `build:split` / `verify:split` / `npm run deploy`（R2 同步）流程。

验证：文档与技能校验通过（10 个 `SKILL.md` 的 YAML frontmatter 与相对链接全部有效），运行 `scripts/check_bank.py` 确认资料登记基线无异常。

## 2026-12-29 压感手写板与手写笔迹增量上云（`/v1/ink`）

为刷题页接入基于 `perfect-freehand` 的压感手写板，并将手写笔迹与主进度快照彻底解耦实现增量上云：

- **压感手写板与 MD3 交互**（`src/features/practice/HandwritingPad.tsx`、`PracticePage.tsx`、`Icon.tsx`、`types.ts`、`tokens.css`）：
  - 支持主观题「文字作答 / 手写板」切换及客观题可折叠「草稿纸」，独立懒加载分包；基于 `PointerEvent` + `getCoalescedEvents()` 支持触控笔真实压感与「仅触控笔」防误触、2× PNG 导出。
  - 工具栏采用内置 Material Symbols 图标与 MD3 悬浮胶囊（Floating Toolbar）：画布宽度 `>= 660px` 底部单条悬浮，`< 660px` 自动拆分为左右两侧竖向悬浮胶囊；全屏模式经 `createPortal` 挂载至 `document.body` 并顶部固定保留题干区；支持滚轮/双指平移、中键拖拽与 `Ctrl/⌘ + 滚轮` 缩放。
- **独立本地存储与云端增量同步**（`src/infra/ink-store.ts`、`src/infra/ink-sync.ts`、`src/infra/sync.ts`、`DataPage.tsx`、`backend/cf-worker/src/worker.mjs`）：
  - 本地使用独立 IndexedDB `zhixing-ink:<rootPath>`，不触碰主进度库与备份兼容格式。
  - Cloudflare Worker 新增 `/v1/ink` 与 `/v1/ink/:questionId`（GET/PUT/DELETE/OPTIONS，单题 `2 MiB` 上限），按 `ink/<token_hash>/<questionId>.json` 独立存入现有私有 R2 桶，零 D1 迁移；`GET /v1/progress` 通过 `capabilities.inkSync: true` 协商能力。
  - 手写板切题后台拉取较新云端笔迹、书写后防抖增量推送；数据与备份页新增「同步手写笔迹」一键双向合并（按 `updatedAt` 较新者胜出）。

验证：`npm test` **199 / 199**（含新增 `/v1/ink` 单测）、`npm run typecheck`、`npm run build:pages`（`_site/` 103 文件、10.04 MiB）与 Chrome DevTools MCP 桌面/移动端实测全部通过。

## 2026-12-29 云端进度同步后端（Cloudflare Workers + D1 + 私有 R2）与新版前端接入

基于方案 A（D1 存元数据与乐观锁 + 私有 R2 存快照正文）实现无服务器云端同步后端，并打通新版前端：

- **Cloudflare Worker 后端**（`backend/cf-worker/`）：
  - `src/worker.mjs`：与 `backend/app.py` / `dist/sync.mjs`（`zhixing.progress.v1`）保持 100% 协议兼容（`/v1/health`、`/v1/progress` GET/PUT/OPTIONS、严格 CORS 白名单、43 位 Bearer 密钥 SHA-256 鉴权、`If-Match` 原子 CAS、流式限额 gzip 解压、最近 10 版历史快照与旧/孤立 R2 对象异步回收）。
  - `schema.sql` 与 `wrangler.toml.example`：D1 `learners` / `snapshots` / `history` 建表脚本及绑定模板（`backend/cf-worker/wrangler.toml` 已加入 `.gitignore`）。
  - `manage-users.mjs` 与 `README.md`：本地 CLI 用户签发/列表/撤销（支持联动清理 R2 对象）及完整部署指南。
- **新版前端同步接入**：
  - `src/infra/app-base.ts` 新增 `getApiBase()` / `setApiBase()` 读取 `config.json` 的 `apiBase`。
  - 新增 `src/infra/sync.ts`，复用 `@legacy/sync.mjs` 与 `@legacy/restore-guard.mjs`，并经 `validateBackup` 校验清洗云端快照；仅记住服务器地址，不持久化同步密钥。
  - `src/features/data/DataPage.tsx` 新增「云端进度同步」卡片，支持连接、状态展示、上传、带二次确认的恢复、刷新与断开。

验证：`npm run typecheck`、198 项 Node 单元测试（含新增 `tests/cf-worker-sync.test.mjs` 4 项 Worker 与端到端测试）、57 项 Python 测试与 `npm run build:pages`（`_site/` 101 文件、10.00 MiB）全部通过。

## 2026-12-29 R2 资产解耦、迁移出 GitHub Pages 与旧前端清理

将重资产与主站彻底解耦，并完成 Cloudflare Pages + R2 部署准备：

- **外部资产域名支持**：在 `src/infra/app-base.ts` 新增 `setAssetsBase` / `getAssetsBase` / `resolveAssetURL` / `loadAppConfig`，支持 `config.json`（已配置 `https://assets-study.forgottensword.top`）与构建期 `VITE_ASSETS_BASE`，留空时自动回退同源 `./`。`src/state/store.ts`、`src/infra/knowledge.ts`、`src/infra/storage.ts`、`src/infra/question-content.ts`、`src/features/cet/CetPage.tsx` 均已切换为 `resolveAssetURL`。
- **拆包构建与校验**：`scripts/build_static.py` 新增 `--split-assets <dir>`，将 `cet-content/`、`final-exam-source/`、`cet-papers/`、`knowledge-source/`、`data/bank.json` 拆出并强制检查主站无超过 `25 MiB` 单文件；`scripts/verify_site.py` 新增 `--assets-root <dir>`（配合 `scripts/final_exam_sources.py` 的 `source_root`），拆分模式下仍执行全量 SHA-256 校验。`package.json` 新增 `build:split` / `verify:split`，根目录 `assets/` 已加入 `.gitignore` 并在 `scripts/catalog.py` 中忽略。
- **R2 上传与实测**：804 个文件（`640.086 MiB` / `671,179,132` 字节）已上传至 `r2:assets-study/`，`rclone size` 精确一致；主站 `_site/` 降至约 `102.1 MiB`（无超 `25 MiB` 文件）。线上实测 `GET /cet-content/catalog.json` 返回 `HTTP/2 200`，`GET /cet-papers/cet6/listening.mp3` 带 `Range: bytes=0-15` 返回 `HTTP/2 206`。
- **旧前端与 CI 清理**：移除 `.github/workflows/pages.yml`（迁移出 GitHub Pages）及 `dist/` 下 56 个纯旧版前端文件（3 个 HTML、11 个 CSS、42 个 `.mjs`），保留 `src/` 传递依赖的 24 个 `@legacy/*.mjs`、单测引用的 33 个 `.mjs`、3 个 Python 生成模块及 `dist/sw.js`。

- **全量数据资产迁出 R2 & Pages 轻壳构建**：进一步将 `data/`、`question-content/`、`figure-index/`、`figure-packs/`、`question-figures/`、`question-images/`、`course-pack-assets/`、`final-exams/`、`cet-notes/`、`offline-manifest.json` 全部并入 `EXTERNAL_ASSETS` 并上传至 `r2:assets-study/`（共 `2,655` 个对象、`732.178 MiB` / `767,744,639` 字节，`rclone size` 与 `verify_site.py --assets-root assets` 精确一致）。同步改造 `src/infra/app-base.ts`（`assetsBaseURL()`）、`assets.ts`、`storage.ts`、`knowledge.ts`、`question-content.ts`、`FinalExamsPage.tsx`、`offline-client.ts` 与 `dist/sw.js`（支持跨域 R2 离线缓存，保持 `zhixing.offline.v1` 兼容）。新增 `scripts/assemble_pages.mjs` 与 `npm run build:pages`，可在 ~0.5s、零 Python 依赖下产出 `_site/` 纯前端壳（`101` 文件、`9.99 MiB`），直接适配 Cloudflare Pages Git 自动部署。
- **Git 仓库瘦身（保留本地原始文件）**：通过 `git rm -r --cached` 将 `dist/cet-content/`、`dist/cet-papers/`、`dist/question-figures/`、`dist/data/`、`dist/final-exams/`、`question-bank/`、`question-bank-markdown/` 移出 Git 跟踪并加入 `.gitignore`，Git 跟踪体积从 `728.24 MiB` 降至 `29.55 MiB`（减少 96%），本地测试与拆包构建保持不变。

验证：`npm run typecheck`、Node 单元测试、57 项 Python 测试、`build:split`、`verify:split`、`build:pages` 及线上 R2 接口（`data/manifest.json`、`offline-manifest.json`、`cet-content/catalog.json`、`cet-papers/cet6/listening.mp3` `Range` `HTTP/2 206`）全部通过。提交：`a98ca97`、`0551771` 及本次迁出提交。

## 2026-12-28 前端模块化重构（预览）

新增 Preact + TypeScript + Tailwind CSS v4 + Vite 前端（`src/`），以 MD3 设计令牌替代旧版补丁 CSS 和 WebGL 液态玻璃，不做 UA 嗅探。15 个功能页以懒加载 `FeatureModule` 注册在 `src/registry/index.ts`：学习概览、刷题练习、间隔复习、模拟考试、学习资料、错题回顾、我的收藏、历年真题、线代随机练习、英语四六级、学习统计、GPA 计算器、离线题库、数据与备份、偏好设置。存储库名、IndexedDB 结构、离线协议与三种备份格式均与旧版兼容，判分和复习算法通过 `@legacy/*.mjs` 直接复用。

`npm run build:next` 先运行 `vite build`，再由 `build_static.py --web-dist .vite-dist` 用新版前端替换 `dist/` 根目录的旧前端文件；`verify_site.py` 校验 Vite 文件齐全且没有旧前端残留。默认构建与 GitHub Pages 部署仍使用旧版前端；备考模式、复习日历、题目质量、题库管理、章节速查尚未迁移。详见[前端架构与维护指南](FRONTEND_ARCHITECTURE.md)。

提交 `7e45301` 误删根目录 `未完成任务清单.md`（2026-12-13 已完成事项），可用 `git checkout 7e45301~1 -- 未完成任务清单.md` 恢复。

验证：`npm run typecheck`、194 项 Node 单元测试、57 项 Python 测试、`build:next` 与静态校验通过（8,727 题、40,879 张共享插图、38 份知识资料、454 份四六级资料、20 个 Vite 文件）；桌面 1280×820 与移动 390×844 人工实测 15 个功能页，控制台无错误。现有 Playwright 用例只覆盖旧版界面。

## 2026-12-28 课程包：普通化学

新增课程包机制：`scripts/import_course_pack.py` 把外部练习库（`meta.json`、`taxonomy.json`、`questions.jsonl`、`assets/`）转为 `data/packs/<id>/pack.json`，校验通过才替换旧包；`scripts/course_packs.py` 在构建时合并进站点题库，生成新的 `pdf-` 版本号并保留主库 `sourceRevision`，插图发布到 `course-pack-assets/` 并纳入离线清单。

导入普通化学（课程代码 019165）：源记录 328 条，隔离 26 条，并入 302 道解答题，13 章 41 个知识节点、9 张插图。答案均为 AI 参考推导，界面明确标注。数学主库 8,425 条记录及其证据、难度和审计口径不变；合并后站点索引 8,727 条。选择题导入保留选项 ID 与判分值，无效答案会中止导入。详见[课程包导入与维护](COURSE_PACKS.md)。

## 2026-12-16 公式与重复题复核

对照原图转写泰勒公式应用补充第 4 题的题干、四个选项和解析，极限为 $1/2$，对应 C。历史筛查的 47 个候选均与本次复算结果一致。具体范围见[复算报告](INDEPENDENT_RECOMPUTE.md)。本次没有更改题库答案、评分资格或全站编辑证据状态。

当前 58 组相同题干中，29 组选项集合及参考内容相同，另外 29 组选项集合不同，保留逐组核对。原题、原图和各题的学习历史均保留。

## 2026-12-13 独立复算 47 题符号候选 + 转写靶心口径修正

在“不做全量复算、不改判”的既定边界内完成两项实质复核：**其一**，对符号筛查的 47 题 `matches-draft-answer` 做独立数值/解析复算——`scripts/independent_recompute.py` 从题干表达式独立求值、独立编译选项匹配，仅在最后一步对照筛查参考答案。结果 46 题一致、0 分歧、1 题（选项为图片、文本为空）转人工；未发现筛查参考答案有数学错误。报告见 [47 题独立复算报告](INDEPENDENT_RECOMPUTE.md)。**其二**，修正转写复核队列口径：旧版把“题干+答案字母相同”的合法同题误列为高优先级，现改为“题干相同但答案字母不同”的 43 组 / 88 题机器候选（权威人工靶心仍为 32 组 / 65 题），并注明字母差异可能来自选项重排或含图题，禁止按题干直接合并。

复算数据与复核清单均接入构建一致性校验；答案、评分资格、原题与原图一律未改，任何改动仍须人工确认后经 `question_reviews.py` 写入。验证：新增独立复算与转写口径单元测试通过、完整回归见本文件后续记录。

## 2026-12-13 P0 收口：练习口径、数学证据与难度校准

练习页保留“选择范围 / 确认并开始”两步向导。窄屏（≤900px）在第一步底部显示“下一步：确认范围并开始 ↓”，明确提示下方还有操作；桌面仍左右分栏。此前 2026-11-12 记录的“320×568 开始按钮首屏可用”已被本轮口径取代：窄屏下按钮位于第二步，浏览器用例改为验证向导结构完整、按钮可滚动进入视口，并检查提示只在堆叠布局出现。

题库质量页新增“数学证据覆盖”，由 `scripts/question_evidence.py` 从当前题库、编辑核对和补充解析生成 `dist/question-evidence.mjs`（约 9 KB，按题库顺序一题一码）。当前 8,425 题：独立复算 146、本站补充推导 57、未独立复算 8,177、原件缺陷 / 停用 30、仅历史核对 15。可按证据状态筛选并查看计数；证据状态不改变评分资格，符号筛查只作线索，不计入独立复算。构建时校验生成文件与题库版本一致。

质量页新增“难度初评校准（本机样本）”：按本机每题最近一次作答，把自动初评星级与正确率、中位用时对照，给出样本不足 / 偏少 / 可用和趋势观察。只展示，不改变练习排序、备考权重或难度筛选；换设备或换浏览器后需重新积累样本。

验证：163 项 JavaScript 单元测试、46 项 Python 测试、完整构建与静态资源校验通过；练习布局、题库质量、补充解析及完整浏览器回归通过（根路径和 `/test-repo/` 子路径，含真实后端同步）。报告：`artifacts/practice-layout-report.json`、`artifacts/question-audit-browser-report.json`。

## 2026-12-13 数学证据收口与转写复核队列

软件工坊三方复核确认：不执行 8,177 题全量自动复算，也不自动改答案、评分资格或原图。站点口径 8,177 = 旧审计 8,130 + 符号筛查 47；审计快照已按当前题库版本 `pdf-210ba6a0e9f763a0` 重生成，统一为 8,177 未独立复算，并明确记录符号筛查快照版本滞后、本轮跳过。

新增 `scripts/transcription_audit.py`，只生成复核队列，不改题库。已复核靶心为 32 组 / 65 题“同题干、答案内容不一致”；重复选项全量 87 条，其中未复算范围内 41 条，合并复核槽位 178。题干相同且答案内容一致的 70 题多为选项重排的合法同题多来源，只做抽查。自动队列保留图片 ID 去重，并新增 316 题文本片段重复、21 题双解析线索。

可读公式覆盖已量化：未复算题中 5,494 题仍含原图，2,683 题无图纯文本；已视觉核对的 363 条公式覆盖 675 题，且均为部分覆盖，4,819 题尚无可读转写。OCR evidence 与题库 figureId 无直接映射，不强行回填；后续只采用 `data/readable-formulas.json` 中已核对公式，原图保持只读。

构建新增审计快照与转写清单一致性校验；答案或评分资格改动仍只能经 `scripts/question_reviews.py`。本轮不改任何题目的参考答案或评分资格。验证：164 项 JavaScript 测试、46 项 Python 测试、完整构建、静态资源校验与完整浏览器回归全部通过。

---

更早的旧版前端迁移、体验优化与复审记录（2026-10-23 至 2026-11-17）见 [archive/REVIEW-legacy-2026.md](archive/REVIEW-legacy-2026.md)。
