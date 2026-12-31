# 前端架构与维护指南

> 更新：2026-12-31
> 来源：前端重构与 Cloudflare Pages / R2 迁出记录，已按仓库现状逐项核对。

知行Hub现已以 **Preact + TypeScript + Tailwind CSS v4 + Vite（MD3 设计令牌）** 为主前端，并移除了 `.github/workflows/pages.yml` 与 `dist/` 下 56 个纯旧版 UI/入口文件：

| 维度 | 说明 |
| --- | --- |
| 主前端源码 | `src/`、根目录 `index.html` |
| 主站构建（Pages 自动部署） | `npm run build:pages`（~0.5s、零 Python，`_site/` 仅 `123` 文件 / `10.24 MiB`；`build:split` 含 `build-manifest.json` 共 `124` 文件 / `10.25 MiB`） |
| 完整数据拆包与校验 | `npm run build:split` / `npm run verify:split`（`_site/` 轻壳 + `assets/` 全量数据） |
| 外部数据与重资产（R2） | `assets/` → `r2:assets-study/`（共 `3,003` 文件 / `909.89 MiB`，覆盖全部 14 类可扩展数据与媒体路径） |
| 运行时配置与离线协议 | `dist/config.json` 中 `assetsBase`（`https://assets-study.forgottensword.top`）；`dist/sw.js` 支持同源壳 + R2 数据混合离线缓存；`dist/manifest.webmanifest` + `src/infra/pwa.ts` 提供 PWA 安装为 App（`#/install`） |
| Git 跟踪体积 | 重资产已移出 Git 跟踪并写入 `.gitignore`（保留本地磁盘文件），Git 跟踪体积约 `33.5 MiB` |
| 保留的旧模块 | `src/` 传递依赖的 24 个 `@legacy/*.mjs`、单测引用的 33 个 `.mjs`、3 个 Python 生成模块及 `dist/sw.js` |

## 1. 构建流程

```mermaid
flowchart LR
  src["src/ + index.html"] -->|"vite build"| vdist[".vite-dist/"]
  dist["dist/（题库数据、资产、旧版前端）"] --> bs["scripts/build_static.py"]
  packs["data/packs/*（课程包）"] --> bs
  vdist -->|"--web-dist .vite-dist"| bs
  bs --> site["_site/"]
  site --> verify["scripts/verify_site.py"]
  site --> server["server.py :4188"]
```

- `npm run build`：把 `dist/` 整体复制到 `.build/`，合并课程包、生成离线清单后原子替换 `_site/`。
- `npm run build:next` = `vite build && python3 scripts/build_static.py --web-dist .vite-dist`：
  - `vite.config.ts` 设置 `base: './'`、`publicDir: false`，输出到 `.vite-dist/`，JS/CSS 放在 `web-assets/`，避免与 `dist/assets/` 冲突。
  - `build_static.py --web-dist` 会删除 `dist/` 根目录下的 `.html/.css/.mjs/.js`（`sw.js` 除外），再复制 Vite 产物，并在 `build-manifest.json` 写入 `frontend: "vite"` 与 `webFiles`。
  - `scripts/offline_manifest.py` 把 `web-assets/` 纳入离线 `shell`，并收录根目录 `manifest.webmanifest`。
  - PWA 清单 `dist/manifest.webmanifest` 与图标 `dist/assets/brand/pwa-*.png` 随 `build_static.py` / `assemble_pages.mjs` 一并输出；`vite.config.ts` 在开发服务器中转发清单并设置 `application/manifest+json`，`server.py` 同样映射 `.webmanifest` MIME。
- `npm run verify`：在 `frontend: "vite"` 模式下跳过 `dist/` 根目录前端文件的字节比对，但校验 `webFiles` 全部存在，并断言 `_site/` 中没有 `app.mjs`、`styles.css`、`glass-renderer.mjs`、`navigation-glass.*` 等旧前端文件。
- 两种构建都写同一个 `_site/`，`npm run dev`（`server.py`）展示的是**最后一次构建**的那一套。

### 开发服务器

```sh
npm run dev:web      # Vite 开发服务器，热更新
npm run typecheck    # tsc --noEmit
npm run build:web    # 只构建 .vite-dist/
```

`vite.config.ts` 中的 `serveExistingStaticData` 插件会把 `data/`、`question-content/`、`figure-packs/`、`linear-engine/` 等静态资源请求转发到 `_site/`（优先）或 `dist/`。因此第一次使用 `dev:web` 前请先运行一次 `npm run build`，否则课程包合并后的题库与插图不可用。

## 2. 目录结构（`src/`）

| 目录 | 职责 |
| --- | --- |
| `main.tsx` | 入口：加载偏好、存储、题库目录，调用 `initPwa()`（监听安装事件并注册轻量 Service Worker），挂载 `AppShell` |
| `registry/` | `types.ts` 定义 `FeatureModule`；`index.ts` 是**唯一**的功能注册表 |
| `shell/` | `AppShell`（MD3 自适应导航：Compact `< 768px` 底栏 + Modal `NavigationDrawer`、Medium `768–1023px` 88px Navigation Rail + Modal `NavigationDrawer`、Expanded `≥ 1024px` 可展开 Navigation Rail + 顶栏）、`NavigationDrawer`（左侧滑出抽屉，支持左滑关闭与分组徽标）、`SearchDialog`（`⌘K`）、`ThemeMenu`（跟随系统 / 浅色 / 深色）、`router.ts`（Hash 路由） |
| `design-system/` | `Icon.tsx`（Material Icons）与 `components.tsx`（`Button`、`IconButton`、`Card`、`Chip`、`FilterChip`、`SegmentedButton`、`Tabs`、`Select` / `SearchableSelect`、`LinearProgress`、`CircularProgress`、`PageHeader`、`Dialog`、`Collapse`、`Disclosure`）；全站下拉选择统一采用页内 Portal 定位的 MD3 `Select`，不使用原生 `<select>` |
| `styles/tokens.css` | MD3 Light/Dark 颜色角色、形状、阴影、完整动效曲线/时长令牌（`standard` / `emphasized` / `decelerate` / `accelerate` / `spring` 及 `short-1`..`long-2`），经 `@theme inline` 映射为 Tailwind 工具类；全部动效（含 `dialog::backdrop`）严格遵守 `prefers-reduced-motion` 与 `:root[data-motion="reduced"]` |
| `infra/` | 与旧版兼容的基础设施（见第 4 节） |
| `state/store.ts` | 全局状态（题库、学习记录、徽标计数） |
| `domain/` | 纯逻辑：`bank.ts`（题库查询）、`gpa.ts` |
| `features/<id>/` | 每个功能一个目录：`manifest.tsx` + `XxxPage.tsx`，页面懒加载 |

路径别名：`@/` → `src/`，`@legacy/` → `dist/`。新版前端通过 `@legacy/core.mjs`、`@legacy/cet-format.mjs` 等直接复用旧版业务逻辑，保证判分、间隔复习、组卷等算法与旧版一致。

## 3. 新增一个功能页

1. 新建 `src/features/<id>/<Name>Page.tsx`，默认导出组件，接收 `FeaturePageProps`（`path`、`query`、`navigate`）。
2. 新建 `src/features/<id>/manifest.tsx`：

   ```ts
   import type { FeatureModule } from '@/registry/types';

   export const fooFeature: FeatureModule = {
     id: 'foo',
     route: '/foo',              // Hash 路由，子路径 /foo/xxx 自动匹配
     title: '功能名称',
     nav: { group: 'study', icon: 'book' },   // 省略 nav 则不进导航
     requiresBank: true,          // 需要题库目录时设为 true
     load: () => import('./FooPage'),
   };
   ```

3. 在 `src/registry/index.ts` 的 `FEATURES` 数组中加入一行。侧栏、应用面板、路由和全局搜索会自动更新。
4. 需要出现在移动底栏时设置 `nav.mobileTab`（`dashboard` / `practice` / `knowledge` / `account`，每个槽位只能有一个功能）。
5. 图标名必须在 `registry/types.ts` 的 `IconName` 联合类型和 `design-system/Icon.tsx` 中同时存在。
6. 运行 `npm run typecheck && npm run build:next && npm run verify`。

## 4. 兼容性红线

以下约束保证新旧前端可以读取同一份用户数据，修改时必须保持：

| 约束 | 位置 | 说明 |
| --- | --- | --- |
| 存储库名 | `src/infra/app-base.ts` | `storageName = 'zhixing-study:' + 根路径`。根路径用 `document.baseURI` 计算，**不能**改用 `import.meta.url`（Vite 分包后会指向 `/web-assets/`，导致根路径与 `/test-repo/` 子路径下的 IndexedDB 名变化，用户进度“消失”） |
| 存储结构 | `src/infra/storage.ts` | `kv` + 追加写入的 `attempt:*` / `exam:*` 键、`version` 乐观锁、`BroadcastChannel` 多标签页冲突检测 |
| 题目正文 | `src/infra/question-content.ts`、`src/infra/math-display.ts` | 分包按需加载、`materializeBank`、公式图深色反色（`data-invert-dark="true"`）、`prepareRichHtml`（避免多余的 `/api/question-*` 请求）、块级公式提升与算符归一化（`promoteDisplayMathHtml` / `enhanceMathExpression` + `renderMathIn` `preProcess` + `mathMode` / `compact` 守卫） |
| 离线协议 | `src/infra/offline-client.ts`、`scripts/offline_manifest.py` | Service Worker 消息协议 `zhixing.offline.v1`；`offline-manifest.json` 章节项附带 `textbookId` / `textbookName`，`OfflinePage` 按「一级科目 Tabs + 二级教材 Tabs」分组并支持按下载状态筛选、章节搜索与整本教材一键离线（同时兼容未包含 `textbookId` 的旧清单，回退使用 `bank` 元数据补齐） |
| PWA 安装为 App | `src/infra/pwa.ts`、`src/infra/offline-client.ts`、`dist/manifest.webmanifest`、`index.html`、`dist/sw.js` | 清单 `display: standalone`、`start_url`/`scope`/`id` 均为 `./`（兼容根路径与 `/repo/` 子路径），不固定浅色 `theme_color`/`background_color`（避免 Android WebAPK 用浅色背景覆盖系统深色导航栏），`color_scheme_dark` 提供深色回退；`index.html` 使用 `viewport-fit=cover`、浅/深色双 `meta[name=theme-color]`（脚本动态同步全部标签到当前主题 surface）与 `color-scheme`，让 Android 系统导航栏/状态栏跟随深色模式；入口启动时注册不带 `version` 的轻量 `sw.js`（提供 fetch 处理、不预下载离线清单），进入离线题库时升级为版本化离线 Worker；`beforeinstallprompt` 仅在浏览器提供原生安装对话框时显示学习概览提示，`appinstalled` / `display-mode: standalone` 隐藏提示；关闭状态存于 `localStorage['zhixing-install-prompt-dismissed:<path>']` |
| 备份格式 | 数据与备份页 | 可导入 `local-neumathe.backup.v1`、`zhixing.backup.v2`、`zhixing.progress-backup.v1` |
| GPA | `src/domain/gpa.ts` | 东北大学 5 分制，`localStorage['zhixing.gpa.v1']` |
| 偏好 | `src/infra/preferences.ts` | 主题、字号、行距、减弱动效、每日目标 |

## 5. 已迁移的功能（19 个）

`dashboard`（学习概览）、`practice`（刷题练习）、`compose`（自定义组题）、`spaced`（间隔复习）、`knowledge`（学习资料）、`review`（错题回顾）、`favorites`（我的收藏）、`final-exams`（历年真题）、`linear-practice`（线代随机练习，Go WASM Worker `linear-engine/worker.mjs`）、`cet`（英语四六级，复用 `formatCetPage`，独立懒加载 `cet-reader.css`）、`stats`（学习统计）、`gpa`（GPA 计算器）、`ai-practice`（AI 出题）、`offline`（离线题库）、`data`（数据与备份）、`ai-settings`（AI 设置）、`preferences`（偏好设置）、`install`（安装为 App）、`about`（关于）。模拟考试独立模块已移除，其历史记录仍保留在 `state.exams` 以兼容备份与同步。

## 5.1 安装为 App（PWA）

- **清单与元数据**：`dist/manifest.webmanifest` 使用 `display: standalone`、`start_url/scope/id: "./"`、192/512/maskable 图标与 `color_scheme_dark`（`#111318`），并省略固定的浅色 `theme_color`/`background_color`，让 Android 系统导航栏可跟随系统深/浅色，页面运行时主题由 `meta[name=theme-color]` 覆盖；保证站点在根路径与子路径部署时都能以独立窗口启动；`index.html` 增加 `manifest` 链接、`viewport-fit=cover`、浅/深双 `meta[name=theme-color]`（`media="(prefers-color-scheme: …)"`，首绘脚本与 `applyPreferences` 会同步更新全部标签为当前 surface 色）、`color-scheme` 与 `apple-mobile-web-app-capable` / `mobile-web-app-capable` 等 iOS/Android 元数据。
- **Service Worker 双层模式**：`src/infra/pwa.ts` 的 `initPwa()` 在启动时通过 `ensurePwaServiceWorker()` 注册无版本参数的轻量 `sw.js`（满足 PWA 可安装性且不下载 1.7 MB 离线清单）；打开离线题库时 `createOfflineManager().ensure()` 检测到未版本化 Worker 后，自动升级并激活带 `?version=<sha256>` 的离线 Worker，原有 `zhixing.offline.v1` 协议保持不变。
- **提示与页面**：学习概览仅在 `beforeinstallprompt` 可用（Chromium 系可拉起浏览器原生安装对话框）、未安装且未关闭提示时显示与 AI 提示同款的可选安装卡片，点击「立即安装」直接调用 `prompt()`；iOS Safari、桌面 Firefox 等无 `beforeinstallprompt` 的平台不主动提示，但侧栏「安装为 App」（`#/install`）仍提供运行模式检测、一键安装（可用时）、按设备手动步骤与「为何仍可能看到浏览器导航栏」说明。

## 6. 迁移缺口

旧版 `dist/app.mjs` 的路由表中以下页面在新版前端**尚无对应模块**。新版遇到未知路由会回落到学习概览，README 中指向这些页面的链接在切换前必须处理：

| 旧路由 | 名称 | README 是否链接 |
| --- | --- | --- |
| `#/welcome` | 起始页 | 否 |
| `#/prepare` | 备考模式（章测评、拿不准、两次掌握） | 是 |
| `#/calendar` | 考试复习日历 | 是 |
| `#/quality` | 题目质量与纠错（数学证据、难度校准） | 是 |
| `#/library` | 题库管理（导入自定义题库） | 否 |
| `#/reference` | 数学章节速查 | 否 |
| `#/account` | 我的（新版由 `preferences` + `data` 替代） | 否 |

此外，旧版的笔记 / 个人纠错 / 组卷模板 / 分层提示 / 学习面板等功能在新版练习页中尚未全部提供，切换前需逐项对照 [REVIEW.md](REVIEW.md) 中的功能记录。

## 7. 切换为默认前端的清单

1. 补齐第 6 节缺口，或在 README 中移除 / 改写对应链接（中英文 README 同步）。
2. 为新版界面补浏览器用例；`scripts/run_browser_tests.mjs` 当前固定运行 `liquid-glass-browser`、`glass-renderer-browser` 等旧版用例。
3. 修改 `.github/workflows/pages.yml`：构建步骤改为 `npm run build:next`（需在 Python 构建前执行 `vite build`）。
4. 把 `tests/*.test.mjs` 对 `dist/*.mjs` 的依赖迁出后，再删除旧版 `app.mjs`、10 层 CSS 和液态玻璃脚本。业务逻辑模块（如 `core.mjs`、`cet-format.mjs`）仍被新版通过 `@legacy` 引用，删除前先迁入 `src/domain/`。
5. 更新 `docs/images/` 中的截图。

## 8. 已知问题与优化建议

- **主包体积**：`index-*.js` 约 466 kB（gzip 约 133 kB），主要因为 `@legacy/core.mjs` 间接引入了 `question-difficulty.mjs`（约 337 kB 静态数据）。可改为按需加载 JSON。
- **线代解析**：`linear-practice` 解析文本中的 `**...**` 目前按原文显示，可渲染为 `<strong>`。
- **误删文件**：提交 `7e45301` 用 `git add -A` 时删除了根目录的 `未完成任务清单.md`（内容为 2026-12-13 已完成事项）。如需恢复：`git checkout 7e45301~1 -- 未完成任务清单.md`。

## 9. 验证基线（2026-12-31）

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查 | `npm run typecheck` | 通过 |
| Node 单元测试 | `npm test` | 260 / 260 |
| Python 单元测试 | `npm run test:python` | 71 / 71 |
| Vite 构建 | `npm run build:web` | 入口 CSS 85.29 kB（gzip 14.10 kB），19 个功能页均为独立 chunk（安装页 11.90 kB / gzip 4.11 kB） |
| 静态校验 | `npm run build:split && npm run verify:split` | 10,900 题（含课程包 399 + 119 + 1069 + 888 题）、40,879 张共享插图、97 张课程包插图、52 份知识资料、454 份四六级资料、35 个 Vite 前端文件 |
| 人工实测 | 桌面 1280×820、移动 390×844 | 19 个功能页、深色公式反色、主题菜单、应用面板、移动底栏，控制台 0 错误；无头 Chromium 验证根路径与 `/test-repo/` 子路径的 manifest、SW 注册、安装提示显隐与离线 Worker 升级 |

---

## 刷题练习模块（`src/features/practice/`）

### 目录导航与题池入口

- 教材目录为**单列章节列表**（无折叠菜单），每行显示章名、题量、练习进度与 MD 导航箭头；教材级快捷刷题按钮已移除，刷题入口收拢到章节页与组题页。
- 章节页顶部通过 `FilterChip` 提供「全部」与各小节胶囊：点击仅切换当前小节筛选（`?section=<id>`），不跳转页面；页码重置、保留题型/状态/搜索筛选，刷新/分享/返回可恢复；0 题小节禁用；「顺序/随机刷」按钮作用域跟随当前激活小节（文案相应变为「本节」），组题与 AI 出题入口同样携带当前小节范围。
- 科目与教材切换采用横向可滚动的 MD3 `Tabs`（一级 `primary` Tab 切换科目，多教材科目下方嵌套二级 `secondary` Tab 切换教材，支持方向键/Home/End 键盘导航）；章节页内的小节筛选继续使用 `FilterChip`，以明确区分导航切域与列表筛选。
- 路由解析（`parsePracticeRoute` / `buildPracticePath`）将指向小节的旧路径归一化为「父章 + `sectionId`」；单题直达路径仍兼容旧格式。

### 会话生命周期与显示规则

- **随机会话临时化**：刷题模块随机会话使用 `#/practice?session=random`，仅保存在 `PracticePage` 内存中，不写入 `state.practice`，不产生可恢复存档、备份或同步记录，也不覆盖已有的顺序练习存档；刷新或离开后会话结束。答题记录、错题本与统计仍正常写入。
- **组题模块独立会话**：自定义组题启动后不再跳转 `/practice`，而是留在 `#/compose` 路由（`?session=1` / `?session=random`）：顺序会话独立保存在 `state.composeSession`，随机会话仅保存在 `ComposePage` 内存中；`ComposeSessionView` 复用抽离后的共享答题组件 `src/shared/QuestionSessionView.tsx`。退出或完成本组后按 `session.scope` 还原组题配置 Hash，刷新 `?session=1` 可继续作答。
- **跨模块共享组件**：答题会话、AI 助手面板、压感手写板、`RichHtml` 与 `SafeAiText` 统一位于 `src/shared/`，不再归属于刷题功能目录；限时与禁用 AI 控件位于 `src/design-system/PracticeSettingsControls.tsx`，供组题页、刷题页与真题答题页复用。
- **AI 助手面板收起与关闭**：练习、组题、真题与 AI 出题内嵌的 `AiAssistantPanel` 在有会话内容（含生成中、报错或模型能力提示）时可将面板收起为紧凑摘要条；没有内容时点击「收起」直接关闭面板并移除该题的活动记录。收起状态不跨题持久化，切题或再次触发后恢复展开；已清空对话或关闭的题目切回时不会自动弹出空面板。
- **单题直达**：点击题目「作答」创建仅含该题的临时会话，不显示上/下题按钮、题号与进度统计栏，也不显示对/错/未答数量；面包屑使用题目来源标签。键盘左右切题在该模式下禁用。
- **全章随机无限练习**：非单一小节且未分批（无 `session.batch`，覆盖刷题页整章随机与组题全量随机）的随机会话按无限练习处理：
  - 不保留「上一题」（隐藏按钮并禁用键盘 `←`），无固定总数、无完成态，顶部只保留答对/答错累计（题目位置推进与答对/答错均独立累计，不受重复抽题覆盖影响）。
  - 当前轮题目池用完后通过 `nextInfiniteRandomCycle` 重新洗牌进入下一轮，并避免与上一题连续重复；题池仅 1 题时提示无法继续。
  - 跳过（未提交直接「下一题」）不计入对错、不写错题本或作答统计，也不保留未答标记。
  - 页头提供「结束本轮」，显示本轮已答/答对/答错/正确率与答错题回顾，可「继续本轮」或「重练本轮」；答题记录仍按现有规则写入学习记录与错题本，随机会话本身继续临时保存。
  - 小节随机与自定义组题有限分批（`session.batch` 且仍有剩余题组）保持有限会话、进度条与未答数显示不变。
- **进度条**：按当前题目位置（`sessionIdx + 1`）推进，切题、跳题或跳过未答题时同步更新，不再只依赖已提交答案数；对/错/未答统计仍按实际提交结果计算。
- **按刷题层级显示统计**：
  - 小节刷（范围唯一目标为小节）：保留对/错/未答数与题号进度；小节随机刷也显示进度条，但仍隐藏题号导航栏。
  - 章节刷（章/多章/整本教材）：隐藏未答数，保留对/错数与数量统计；随机模式隐藏题号与进度条。例外：自定义组题在**随机且未选择全部题**（仍有剩余题组）时，始终保留进度条/题号位置与未答数（随机模式仍隐藏题号导航栏）。
  - 单题：不渲染整个统计/进度栏（题号、进度与全部对/错/未答计数均不显示）。

### 限时与 AI 禁用

- **自定义组题**：`#/compose` 配置区提供「限时」与「禁用 AI」开关，限时时长经 `minutes`、禁用 AI 经 `ai=off` 写入 Hash；启动会话后保存在 `session.scope.timeLimitMinutes` / `session.scope.aiDisabled`，退出会话时由组题模块还原配置 Hash。
- **练习会话（`QuestionSessionView`）**：限时会话按 `session.startedAt` 显示倒计时，到期自动结束本组并禁止继续作答/补做，重练或换组后重新计时；`aiDisabled` 会隐藏提示、AI 错题解析、AI 详解、举一反三与页面模型切换条，但保留「AI 批改」/「AI 等价复判」，AI 助手面板以 `gradeOnly` 模式按需加载（仅展示批改结果，不提供追问、展开详解等辅助入口）。
- **历年真题互动答题（`FinalExamPracticeView`）**：答题页顶部提供相同的限时与禁用 AI 开关，状态随独立进度存入 `zhixing.final-exams.progress.v1`（`timeLimitMinutes` / `timeStartedAt` / `aiDisabled`）；限时到期自动结束本卷，禁用 AI 辅助时同样仅保留 AI 批改。

---

## 手写板与笔迹拆分架构

答题会话（`src/shared/QuestionSessionView.tsx`）通过 `lazy()` 按需加载压感手写板组件 `src/shared/HandwritingPad.tsx`（基于 `perfect-freehand`）：

- **双层存储拆分**：
  - 本地笔迹存入独立 IndexedDB `zhixing-ink:<rootPath>`（`src/infra/ink-store.ts`），不改动 `zhixing-study:<rootPath>` 主库结构，也不写入 `zhixing.progress.v1` 快照或三种历史备份格式。
  - 云端同步由 `src/infra/ink-sync.ts` 复用当前内存同步会话（`src/infra/sync.ts` 的 `getInkSyncSession()`），仅在服务器声明 `capabilities.inkSync === true` 时启用，按题增量调用 `/v1/ink/:questionId`（`GET` / `PUT` / `DELETE`）及全量索引 `/v1/ink`；同步策略为本地优先 + 按每题 `updatedAt` 较新者胜出。
- **工具栏响应式拆分**：
  - 宽屏（画布容器宽度 `>= 660px`）：底部居中单条 MD3 悬浮胶囊工具栏（Floating Toolbar），采用内置 Material Symbols SVG 图标与 `IconButton`。
  - 窄屏/移动端（`< 660px`）：自动拆分为画布左右两侧对称竖向悬浮胶囊（左侧为画笔/橡皮/移动/笔宽循环/仅触控笔/全屏；右侧为放大/缩放复位/缩小/撤销/重做/清空/导出 PNG），内联画布自动保底高度 `296px` 避免裁切。
- **全屏与桌面端交互**：
  - 非全屏模式下，画布下方提供 MD3 拖拽控制柄（`role="separator"`），支持鼠标/触控/触控笔垂直拖动调整手写区高度（`180px`–`1200px`，窄屏双侧工具栏模式下保底 `296px`），双击恢复默认高度，支持 `ArrowUp` / `ArrowDown` 键盘微调，并持久化至 `localStorage`（`zhixing:handwriting-pad-height:v1`）。
  - 全屏按钮同步调用浏览器原生 Fullscreen API（`document.documentElement.requestFullscreen()`，兼容 `webkitRequestFullscreen`），避免 `createPortal` 重挂载导致全屏被取消并确保 Portaled Tooltip 可见；监听 `fullscreenchange` 与浏览器 `Esc` 同步退出状态，若浏览器拒绝或不支持则自动回退至页内 CSS 全屏遮罩。

---

## MD3 界面精简与题目卡设计规范

新版前端遵循 Material Design 3 信息层级与精简原则，统一约束页面副标题、题目卡、工具栏和辅助说明：

1. **信息分级处理**：
   - **直接移除**：与页面标题、`SegmentedButton` 计数、控件形态本身重复的副标题与显而易见的提示语（如 `ChoiceOptionList` 中默认关闭 `showHint`，不再重复显示「单选题 · 请选择 1 项」）。
   - **Material Symbols + MD3 Plain Tooltip**：高频、语义明确的操作与状态标签统一替换为**内联 Material Symbols Outlined SVG**（`viewBox="0 -960 960 960"`，100% 离线，零外部字体依赖），并配合 `Tooltip` / `IconButton` 呈现 Portal 定位 + 视口防溢出自动翻转与边界钳制的 MD3 Plain Tooltip（`inverse-surface` / `inverse-on-surface`、`4px` 圆角、悬停与键盘 `:focus-visible` 触发，自动兼容 `<dialog>` 顶层与全屏模式，不会被父容器 `overflow` 裁切或超出视口），同时保留 `aria-label` 与 `title`。
   - **MD3 Dialog 承接次要说明**：对低频但必要的规则、边界、快捷键、隐私与引擎说明，统一通过 `InfoDialogButton` 或 `PageHeader.info` 收拢进标准 MD3 `Dialog`（`28px` 圆角、`surface-container-high`），按需展开。
2. **图标与基础组件**：
   - 新增或修改图标时，必须同步更新 `src/registry/types.ts`（`IconName`）与 `src/design-system/Icon.tsx`。
   - 复用 `src/design-system/components.tsx` 中的 `Tooltip`、`IconButton`（支持 `variant`、`active`、`pressed`、`tooltipPlacement`）、`InfoDialogButton` 及 `PageHeader`（可选 `info`）。
   - 在列表卡片容器中使用 Tooltip 时避免外层 `overflow-hidden` 裁切（可改用 `overflow-visible` + 首尾圆角，并为首行设置 `tooltipPlacement="bottom"`）。
3. **题目编号仅作调试**：
   - 题目内部编号（`question.id`）不在题目卡、列表行或预览弹窗中直接展示，仅作为 DOM 属性 `data-question-id={id}` 挂载，便于 DevTools 排查与定位。
4. **AI 操作按钮保留简短说明**：
   - 涉及 AI 调用与变式生成的按钮（如「给点提示」「AI 批改」「AI 等价复判」「AI 错题解析」「AI 详解 / 追问」「举一反三」「AI 解析」「再出一道变式」）**保留「图标 + 2–4 字简短说明」**，避免纯图标造成误点或语义歧义。
   - 非 AI 的高频辅助操作（收藏、预览、练习/重做、标记掌握、文字/手写板切换、拿不准标记、导出/复制 JSON、仅触控笔、AI 参数栏「设置」入口）统一采用 `IconButton` + Tooltip；「草稿纸」开关保留 `draw` 图标 + 简短文字「草稿纸 / 收起草稿纸」及展开箭头，避免仅靠图标表义不清。
5. **表单与状态精简**：
   - 主观题作答区不再显示「作答区 / 解题思路草稿」标题行和重复的快捷键/记录规则提示（已移入页面 Info Dialog），仅在有输入时显示字数计数。
   - AI 快捷参数条省略「AI 参数 / 模型 / 思考强度」前缀文字；当前模型不支持思考强度时直接隐藏对应下拉框，不显示占位提示。
   - 破坏性操作（如清空本地/云端数据）的确认弹窗中仍必须保留完整警示信息。
  - 全屏通过 `createPortal(..., document.body)` 脱离页面 `.md-enter` 等层叠上下文，顶部固定保留可滚动题干区（`max-h-[26vh]`），下方铺满视口并锁定背景滚动。
  - 桌面端在 `<canvas>` 注册非 passive `wheel` 监听：滚轮/双指直接平移画布，`Shift + 滚轮` 横向滑动，`Ctrl/⌘ + 滚轮` 以光标为中心缩放，并支持鼠标中键拖拽平移。

### MD3 动效体系

全站统一使用 `src/styles/tokens.css` 中的 MD3 动效令牌（`standard` / `emphasized` / `decelerate` / `accelerate` / `spring` 曲线与 `short-1`..`long-2` 时长），并在 `@media (prefers-reduced-motion: reduce)` 与 `:root[data-motion="reduced"]` 下自动关闭所有过渡与关键帧动画（含 `dialog::backdrop`）：

- **菜单与下拉选择（`Select` / `SearchableSelect` / `ThemeMenu`）**：沿锚点边缘（`bottom` / `top` / `bottom-end` / `top-end`）执行 `md-menu-panel` 缩放+位移入场与加速退场动画，退场完成后卸载 DOM；下拉箭头统一使用 `.md-chevron`。
- **弹窗与通知（`Dialog` / Snackbar / System Alerts）**：`<dialog class="md-dialog">` 及 `::backdrop` 均具备入场与退场动画（`data-closing` 延迟 `close()` 避免闪断）；Snackbar 独立外层居中容器，避免 `transform` 覆盖 `-translate-x-1/2` 导致水平跳动，并在消失前执行退场动画。
- **按钮组与标签栏（`SegmentedButton` / `Tabs`）**：采用共享绝对定位滑块（`.md-sliding-indicator`）配合 `useLayoutEffect` + `ResizeObserver`，在选中项变化时平滑滑动，在容器尺寸变化时即时对齐不抖动。
- **模块切换与加载（`main.tsx` / `AppShell`）**：路由切换统一包裹 `key={feature.id}` 的 MD3 Fade Through（`.md-route-enter`）并交叉淡入顶栏标题；懒加载模块时顶栏底部显示 MD3 不确定态 `LinearProgress`，加载占位、启动页与主要异步列表/预览区使用 `LinearProgress indeterminate` 或 `CircularProgress`。
- **自适应导航（Navigation Rail + Modal Navigation Drawer + Bottom Navigation Bar）**：
  - Compact（`< 768px`）：顶部 `menu` 入口唤起左侧滑出的 MD3 Modal `NavigationDrawer`（遮罩淡入淡出、抽屉强调曲线滑入/加速滑出、支持触控左滑关闭与分组 48px 触控项），底部保留 4 项 `NavigationBar`（`.md-nav-pill` 自中心横向展开）。
  - Medium（`768–1023px`）：隐藏底栏，左侧常驻 `88px` MD3 Navigation Rail（`56×32px` 激活胶囊 + 图标 + 下方短标签 + 角标徽章），点击顶栏菜单按钮可展开完整 `NavigationDrawer`。
  - Expanded（`≥ 1024px`）：现代可展开 MD3 Navigation Rail，支持在 `88px` Navigation Rail 与 `256px` 展开抽屉视图间通过 `menu` / `menuOpen` 平滑切换，隐藏导航滚动条占位以避免激活胶囊偏移。
- **选择控件（`ChoiceOptionList` / `FilterChip` / `ToggleSwitch`）**：单选圆点、复选/筛选勾选图标使用 `.md-check-pop` 弹性缩放入场；开关滑块采用 `--md-motion-spring` 弹簧曲线。
- **响应式布局适配**：`AppShell` 按 MD3 窗口尺寸分层（`px-4 md:px-6 lg:px-8`），配合 `viewport-fit=cover` 为顶栏预留 `env(safe-area-inset-top)`、为侧栏预留上下安全区，并为移动底栏与 Snackbar 预留 `env(safe-area-inset-bottom)` 安全区（深色模式下底色随 `bg-surface` / `bg-surface-container` 延伸至系统导航栏区域）；`Card` 与 `Dialog` 在小屏收窄内边距；`SegmentedButton` 换行时采用 `rounded-[22px] sm:rounded-full` 避免圆角裁切；`body` 启用 `overflow-x: clip` 防止横向滚动条且不影响 `position: sticky`，并在 `html` / `body` 全局设置 `overscroll-behavior-y: none`；独立安装模式（`display-mode: standalone/fullscreen/window-controls-overlay` 或 `html[data-standalone='1']`）进一步把文档根设为 `overflow: hidden`，改由 `#app` 内部滚动并设置 `overscroll-behavior-y: none`，配合 `main.tsx` 的顶部下拉 touch 守卫禁用原生下拉刷新（属于全局基础样式/入口，不放在安装为 App 模块）；统计 14 天柱图、AI 出题参数网格、面包屑及筛选输入框均针对窄屏做了弹性折行与防挤压处理。
