<div align="center">

<img src="dist/assets/brand/icon-light.png" width="76" alt="知行Hub图标">

# 知行Hub

**行是知之始，知是行之成。**

高等数学 · 线性代数 · 普通化学 · 区域国别与跨文化沟通 · 英语四六级

[开始使用](#从哪里开始) · [本地运行](#本地运行) · [原项目线上版](https://pilotmiku.github.io/KnowActAcademy/#/) · [English](README.en.md)

</div>

知行Hub 是一个打开浏览器就能用的学习网站。本仓库基于 [PilotMiku/KnowActAcademy](https://github.com/PilotMiku/KnowActAcademy) 二次开发，在保留原有题库与学习功能的基础上，新增了**普通化学**与**区域国别与跨文化沟通**课程包、**高等数学·同济第八版上册**扩展教材、**多校 GPA 规则切换**（东北大学 / 暨南大学），并提供基于 Preact + TypeScript + Tailwind CSS + Vite 的新版界面预览。

平时可以跟着课程按小节练题，考前可以先做测评，再集中练习薄弱题型。学习记录默认保存在当前浏览器：顺序练习可继续上次题组，随机练习为临时会话不保存恢复点；刷题页「随机刷本章」为无限练习（不保留上一题、跳过不计入对错、题池用完后自动重新洗牌，可在页头结束本轮查看摘要）；跨章节自由组合题池请使用**自定义组题**（`#/compose`），可按需开启限时与禁用 AI 辅助（仍保留 AI 批改）。

[![知行Hub 概览，包含今日练习目标、高等数学、线性代数和英语四六级入口](docs/images/preview.png)](https://pilotmiku.github.io/KnowActAcademy/#/)

## 从哪里开始

| 我想做什么 | 入口与用法 |
| --- | --- |
| 跟上今天的课 | 在**题库练习**（`#/practice`）按科目、教材、章节目录进入，点击小节胶囊筛选题目并开始顺序或随机练习，也可按题型、状态和关键词筛选。 |
| 换一组数字再练线代 | 打开**线代随机练习**（`#/linear-practice`），从 7 章、70 种题型中选取练习范围，逐空查看判分和解析。 |
| 练普通化学 | 在**题库练习**选择「普通化学」（`#/practice?subject=chemistry`），按教材与章节练习 399 道解答题（《普通化学原理》302 道 + 《普通化学·101计划》97 道），对照参考推导自评。 |
| 练同济高等数学（第八版·上册） | 在**题库练习**选择「高等数学」（`#/practice?subject=calculus`），切换教材到「高等数学（同济第八版·上册）」，按 7 章练习 888 道教材例题与习题/总习题（310 道例题 + 578 道习题/总习题），对照官方教材/习题全解自评。 |
| 练区域国别与跨文化沟通 | 在**题库练习**选择「区域国别与跨文化沟通」（`#/practice?subject=regional-intercultural`），按 Unit 1、2、3、5、6、9 练习 119 道判断题、选择题与 Blind Box 案例分析。 |
| 练实验室安全与环保 | 在**题库练习**选择「实验室安全与环保」（`#/practice?subject=lab-safety`），按 6 章练习 1069 道实验室安全题（41 道课件课堂题 + 1028 道暨南大学实验室安全管控平台题库）。 |
| 找出考试前最需要补的内容 | 在**备考模式**（`#/prepare`）选章测评，再到**复习日历**（`#/calendar`）设置考试日期和每天可用的时间。 |
| 重练做错的题 | 到**错题本**（`#/review`）按章节或错因筛选，也可以打开**间隔复习**（`#/spaced`）查看到期题目。 |
| 考前练一套卷 | 在**历年期末真题**（`#/final-exams`）切换高校（已内置**东北大学** 41 套试卷，并预留**暨南大学**专区）按学年浏览并在线作答，可在答题页开启限时与禁用 AI 辅助（保留 AI 批改）；也可用**自定义组题**（`#/compose`）跨章节随机组卷。 |
| 练听力、读真题 | 到**英语四六级**（`#/cet`）选择四级或六级，查看历年真题、听力和笔记。 |
| 查公式、看例题 | 在**学习资料**（`#/knowledge`）查找小节知识卡，或阅读习概、编程等课程资料。 |
| 计算学期绩点 | 在**GPA 计算器**（`#/gpa`）输入成绩与学分计算加权平均绩点。新版界面支持切换**东北大学**与**暨南大学**绩点规则。 |
| AI 提示、评判、解析与出题（可选） | 在侧栏系统分组的**AI设置**（`#/ai-settings`）配置自带 API Key（OpenAI 兼容或 Gemini）后，可在刷题页与错题页使用流式提示、批改、解析与举一反三，并在工具分组的**AI 出题**（`#/ai-practice`）按章节/知识卡/资料出题（支持未作答查看解析与单题临时 JSON 导入/导出，不污染主题库）。 |
| 把知行Hub当作 App 使用（可选） | 在侧栏系统分组的**安装为 App**（`#/install`）查看当前设备安装步骤；支持时可直接一键安装。安装后从主屏幕或桌面图标启动可隐藏浏览器导航栏，与网页版共享学习记录；学习概览仅在浏览器支持原生安装提示时显示可关闭的提示。 |

## 第一次练题

打开高等数学「1.1 函数」，点击「顺序练习」即可开始。电脑上用 <kbd>A</kbd> 到 <kbd>D</kbd> 选答案，按 <kbd>Enter</kbd> 确认，用左右方向键切题。手机上可以左右滑动切题。

<details>
<summary>查看答题界面</summary>

![高等数学章节练习，左侧为题干、选项和笔记，右侧为题目导航](docs/images/practice.png)

</details>

**猜对了怎么办？** 在备考模式里，答题时标记「拿不准」，答对后系统会优先抽测这道题。如果看过解析才发现自己不会做，点击「其实不会做」即可把它加入错题本。之后独立答对一次，就能重新标记为已掌握。[了解掌握与抽测规则](docs/PREPARATION_LEARNING.md)

<details>
<summary>线代随机填空怎么填？</summary>

选择一章或全部章节，点击「随机出题」。所选范围内每种题型各生成一道。每空填写一个数，支持整数、分数（如 `-3/2`）和小数（如 `0.25`）。点击「提交答案」查看逐空判分，或点击「查看答案和解析」。重新出题会替换当前题组。

第三章的极大线性无关组题，建议按题面顺序交替填写系数和下标。例如 `α₄ = 2α₁ − α₃` 的五个空依次填 `4、2、1、-1、3`。也可以将系数和下标分组填写，或省略无关组末尾与被表示向量下标之间的补零。

</details>

## 离线使用与备份

- **准备离线练习**　联网时打开**离线题库**（`#/offline`），按章或小节下载题目正文和公式图片。
- **换设备或清理浏览器**　请先到**数据与备份**（`#/data`）导出完整备份，保留进度、笔记、个人纠错和历史考试记录。轻量进度备份需要配合同版本内置题库使用。
- **跨设备同步**　如需自行托管同步服务，请参阅[后端部署说明](backend/README.md)。

## 题库与校对

数学固定题库覆盖 **17 章、182 个小节**。下表按题号统计，内容相似的题目可能分别保留。线代随机生成题和 **41 套东北大学期末真题**单独统计。

| 科目 | 题目记录 | 可评分 | 仅供查阅 |
| --- | ---: | ---: | ---: |
| 高等数学 | 6,985 | 6,943 | 42 |
| 线性代数 | 1,440 | 1,437 | 3 |
| **数学合计** | **8,425** | **8,380** | **45** |

仅供查阅的 45 条记录存在内容缺损或答案待核实的情况，不计入评分、掌握度和复习计划。全库已做一致性扫描，仍有部分公式转写待校对，多数答案尚未独立复算。

**普通化学**以课程包形式单独收录，支持「普通化学原理」与「普通化学·101计划」两本教材切换：默认教材从 328 条源记录中复核整理出 **302 道解答题**（隔离 26 条），覆盖 **13 章、41 个知识节点**；新教材《普通化学·101计划》（杨娟主编，高等教育出版社，2025）收录第 2—7 章课后习题 **97 道**，覆盖 **6 章、22 个知识节点**，含 2 张教材插图。两本教材的参考答案均为 AI 推导，页面会明确标注，请对照教材核实。

**高等数学（同济第八版·上册）**以课程包形式作为高等数学科目的新教材扩展，收录第 1—7 章教材例题 **310 道**、各节习题与总习题 **578 道**，共 **888 道解答题**，覆盖 **7 章、53 个节级知识节点**，含 **71 张**教材/习题解答插图。例题解答取自教材，习题答案与完整解答取自《高等数学习题全解指导（配第八版）上册》，均为官方来源；在高等数学科目内与默认教材「NEUMath」按教材独立切换。

**区域国别与跨文化沟通**以课程包形式收录：基于 Unit 1、2、3、5、6、9 课程答案键整理 **119 道题**（判断题 23、选择题 60、Blind Box 案例分析 36），覆盖 6 个 Unit、24 个知识节点。按需求仅录入判断题、选择题与案例分析；部分缺失的题干/选项依据答案键解释整理还原。

**实验室安全与环保**以课程包形式收录：包含《实验室安全与环保》课件课堂练习、投票与主观题 **41 道**（含 15 张课件插图，参考答案为 AI 参考推导并标注），以及暨南大学实验室安全管控平台（silab.jnu.edu.cn）通识安全、电气安全、消防安全三个分类的去重题目 **1028 道**（判断 664、单选 314、多选 90 为合并后总题型；答案来自平台题库接口）。全部题目按 6 章、19 个知识节点归类，共 **1069 道题**。加上五个课程包后，站点共收录 **10,900 道题**。

发现问题时，可以在**题目质量与纠错**（`#/quality`）查看核对情况。向项目反馈时，请附上题号、具体疑点和推导或原卷截图，方便复核。

[分章题量](docs/QUESTION_COUNTS.md) · [难度评级](docs/QUESTION_DIFFICULTY.md) · [逐题扫描报告](docs/QUESTION_AUDIT.md) · [独立复算报告](docs/INDEPENDENT_RECOMPUTE.md) · [公式与重复题复核](docs/TRANSCRIPTION_DUPLICATES.md)

## 本地运行

推荐使用与 CI 一致的 Python 3.12 和 Node.js 22。在 macOS 或 Linux 终端中运行以下命令。

```sh
git clone https://github.com/ForgottenSword07/KnowActAcademy.git
cd KnowActAcademy
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm ci
npm run build
npm run dev
```

打开 [http://127.0.0.1:4188](http://127.0.0.1:4188)。本地服务器读取 `_site/` 中的静态文件，修改源码后请重新运行 `npm run build` 并刷新页面。常规构建无需 OCR 模型或历史数学原件。

<details>
<summary>预览新版界面（开发中）</summary>

新版界面基于 Preact、TypeScript、Tailwind CSS v4 和 Vite，采用 Material Design 3 设计令牌重构，源码位于 `src/`，已迁移 19 个功能页（含支持东北大学 / 暨南大学切换的 GPA 计算器和安装为 App 页面）。默认构建 `npm run build` 仍使用旧版界面。

```sh
npm run build        # 先生成题库等静态数据
npm run dev:web      # 启动 Vite 开发服务器（支持热更新）
npm run build:next   # 用新版界面构建 _site/，随后可运行 npm run dev 与 npm run verify
```

备考模式、复习日历、题目质量等页面尚未迁移到新版界面。架构、兼容约束和迁移进度见[前端架构与维护指南](docs/FRONTEND_ARCHITECTURE.md)。

</details>

<details>
<summary>运行检查与浏览器测试</summary>

```sh
npm run check:bank
npm test
npm run test:python
npm run typecheck
npm run build
npm run verify
npx playwright install chromium webkit
npm run test:browser
```

单独检查移动端切题、滑动和视口变化时，可运行 `npm run test:browser -- mobile-navigation-browser`。测试报告和截图保存在 `artifacts/`。

[GitHub Actions](.github/workflows/pages.yml) 会检查提交到主分支的拉取请求。主分支通过检查后自动部署到 GitHub Pages。

</details>

<details>
<summary>维护题库与线代出题引擎</summary>

- 运行 `python3 scripts/count_questions.py --check` 核对题量，运行 `python3 scripts/question_difficulty.py` 更新难度初评。
- 修改 `data/readable-formulas.json` 后运行 `python3 scripts/readable_formulas.py`。原件与转写流程见[题库转写说明](docs/题库转写说明.md)和[原件归档登记](data/archived-math-sources.json)。
- 导入或更新课程包：`python3 scripts/import_course_pack.py <源目录> --id chemistry --symbol C`，格式与合并规则见[课程包导入与维护](docs/COURSE_PACKS.md)。
- 线代随机练习按需加载仓库内的 WebAssembly。升级 [NEUMathe la-dsl](https://github.com/neumathe/la-dsl/tree/2024e000c37941aeb08973da42d5629d42865cf6) 时，先更新 [Go 依赖](tools/la-dsl-web/go.mod)和校验文件，再使用 Go 1.25.8 重建并验证。

```sh
sh scripts/build_la_dsl.sh
npm run build
npx playwright install chromium
npm run test:browser -- linear-practice-browser
```

[文档索引](docs/README.md) · [开发与实现记录](docs/REVIEW.md) · [Markdown 题库](question-bank-markdown/) · [逐题 Markdown 下载](question-bank-markdown/逐题Markdown.zip)

</details>

## 致谢与许可

- 本项目基于 [PilotMiku/KnowActAcademy](https://github.com/PilotMiku/KnowActAcademy) 开发，由衷感谢原作者 **PilotMiku** 构建并开源了原项目（KnowActAcademy）的核心架构、题库整理管线与完整学习体验。
- 原项目受 `neumath` 启发，数学题库主要来自 `neu 小站版`。
- 部分题库来源：[DDNdles/USTC-Question-Bank](https://github.com/DDNdles/USTC-Question-Bank)。
- 压感手写板笔迹渲染采用 [steveruizok/perfect-freehand](https://github.com/steveruizok/perfect-freehand)（MIT License，Copyright (c) 2021 Stephen Ruiz Ltd）。
- 运行时前端架构与基础组件感谢 [Preact](https://github.com/preactjs/preact)（MIT）、[`@material/material-color-utilities`](https://github.com/material-foundation/material-color-utilities) 与 [Material Symbols](https://github.com/google/material-design-icons)（Apache-2.0）、[Tailwind CSS](https://github.com/tailwindlabs/tailwindcss)（MIT）、[KaTeX](https://github.com/KaTeX/KaTeX)（MIT）及 [Go](https://go.dev/) WebAssembly 运行时（BSD-3-Clause）。完整版权声明与许可全文见 [THIRD-PARTY-LICENSES.txt](dist/THIRD-PARTY-LICENSES.txt)。
- AI 设置页面的供应商注册与配置交互参考了 [chatboxai/chatbox](https://github.com/chatboxai/chatbox)（Chatbox AI / Bin-Huang，原项目采用 GPL-3.0 许可；本项目为独立实现）。
- 本项目沿用原项目的 [MIT 许可](LICENSE)（`Copyright (c) 2026 PilotMiku` 原始作品；`Copyright (c) 2026 ForgottenSword07` 衍生修改），线代出题引擎保留 [la-dsl 的 MIT 许可](dist/linear-engine/LICENSE-la-dsl.txt)。
