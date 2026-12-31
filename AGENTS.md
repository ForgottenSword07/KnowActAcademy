# AGENTS.md

Master guide for AI agents working on **知行Hub** (`ForgottenSword07/KnowActAcademy`, forked from `PilotMiku/KnowActAcademy`).

## 1. Git Commit & Push Cadence

> [!IMPORTANT]
> **Commit at the end of every turn that modifies files. Push only when the user explicitly asks — and every push is a full `npm run deploy -- --push`.**

### 1.1 Commit rules

A **part** is a feature area / module (e.g. the CET page, the chemistry course pack, the GPA calculator, a doc sync), not an individual file.

1. **Per-turn commit**: At the end of every turn that changes tracked files, create a commit. If a single turn touches several parts, put them all in **one** commit.
2. **Fold consecutive same-part edits**: If the next file-modifying turn changes the **same part** as the previous turn's commit, fold the new changes into that commit (`git commit --amend`, rewriting the message to describe the combined scope) instead of creating a new commit — unless that commit is sealed (see 1.2). Folding may chain across any number of consecutive turns (A → A → A → one commit). Turns that modify no files (questions, discussion, read-only investigation) do not break the chain.
3. **User-requested commit**: When the user explicitly asks to commit, commit immediately. That commit is **sealed**.
4. **Part completed and moved on**: A part counts as completed once, judging from context, the conversation (for now) stops modifying it — i.e. the next file-modifying turn works on a different part. At that point the part's last commit is **sealed**. If the conversation later returns to that part, create a **new** commit; never amend or squash back into the sealed one.

### 1.2 Sealed commits

A commit is sealed — never amend, squash, fixup, or rebase into it — once any of the following holds:

- it was created at the user's explicit request (1.1.3);
- its part was completed and the conversation moved to another part (1.1.4);
- it has been pushed to any remote;
- it was created in a previous conversation/session.

### 1.3 Push & R2 sync

- **Never push (`git push`) unless the user explicitly asks.**
- When the user asks to push, always run the full unified deploy: `npm run deploy -- --push` (typecheck + `build:split` + `verify:split` + incremental R2 sync to `r2:assets-study/` + `git push`), so R2 assets are synced before the Pages deployment is triggered. Commit any pending work first; after pushing, all pushed commits are sealed.

### 1.4 Hygiene

- Stage only files you changed (`git add <paths>`); never sweep in, revert, or overwrite unrelated user changes already in the working tree.
- Never commit untracked scratch/build outputs (`tmp/`, `_site/`, `.vite-dist/`, `.build/`, `.cache/`, `artifacts/`, `assets/`).

## 2. Project Overview & Frontend / Hosting Status

知行Hub is a static, browser-first study app (Calculus, Linear Algebra, General Chemistry, CET-4/6, past finals, GPA calculator, offline downloads, optional sync backend).

The new Preact + TypeScript + Tailwind CSS v4 + Vite (MD3 tokens) frontend under `src/` is now the primary frontend. Legacy UI files without `src/` or unit-test references (56 files in `dist/`) and `.github/workflows/pages.yml` have been removed; only the `@legacy/*.mjs` modules still imported by `src/` (24 transitive files), unit tests (33 files), 3 Python-generated modules, and shared `dist/sw.js` remain.

- **Main site (`_site/`)**: ~10.25 MiB (124 files), pure Vite frontend shell + `linear-engine/` + `vendor/` + `sw.js` + PWA `manifest.webmanifest`/icons, built in ~0.5s with zero Python dependencies via `npm run build:pages` for Cloudflare Pages Git auto-deployment.
- **PWA / 安装为 App**: `dist/manifest.webmanifest` (`display: standalone`、相对 `start_url`/`scope` 兼容子路径) + `index.html` standalone 元数据提供可安装性；启动时 `src/infra/pwa.ts` 注册轻量 `sw.js`，进入离线题库时升级为版本化离线 Worker。`#/install` 提供安装页面与手动步骤，学习概览仅在浏览器通过 `beforeinstallprompt` 提供原生安装弹窗时才显示可选安装提示。
- **External assets (`assets/` → `r2:assets-study/`)**: ~909.89 MiB (3,003 files across all 14 expandable data/media paths: `cet-content/`, `final-exam-source/`, `cet-papers/`, `knowledge-source/`, `data/`, `question-content/`, `figure-index/`, `figure-packs/`, `question-figures/`, `question-images/`, `course-pack-assets/`, `final-exams/`, `cet-notes/`, `offline-manifest.json`), served via `assetsBase` in `dist/config.json` (`https://assets-study.forgottensword.top`).
- **Offline manifest (`zhixing.offline.v1`)**: `dist/sw.js` and `src/infra/offline-client.ts` fetch shell files from same-origin and chapter/data assets from `assetsBase` (with automatic same-origin fallback when `assetsBase` is empty).
- **Git repository footprint**: heavy raw assets (`dist/cet-*`, `dist/question-figures/`, `dist/data/`, `dist/final-exams/`, `question-bank/`, `question-bank-markdown/`) are untracked via `.gitignore` (kept locally on disk for local data builds/tests), keeping Git tracked size at ~33.5 MiB.

## 3. Repository Layout

| Path | Purpose |
| --- | --- |
| `dist/` | Shared static data, question bank assets, WASM linear engine, legacy frontend, and PWA manifest/icons |
| `src/` | New Preact + TS + Tailwind MD3 frontend (`registry/`, `shell/`, `design-system/`, `infra/`, `state/`, `domain/`, `features/`) |
| `data/` | Bank indexes, audits, formula overrides; `data/packs/*` holds imported course packs |
| `scripts/` | Build, static verification, question bank, and course pack scripts |
| `.agents/skills/` | Workspace AI skills (`knowact-content-router` + 5 source-type + 4 ingestion skills, plus third-party `material-3` MD3 reference; see `docs/CONTENT_EXPANSION.md`) |
| `tests/` | `*.test.mjs` (Node), `test_*.py` (Python), `*-browser.mjs` (Playwright) |
| `tools/la-dsl-web/` | Go → WebAssembly source for linear algebra random question generator |
| `backend/` | Optional self-hosted progress sync server |
| `docs/` | Detailed architecture, course pack, audit, and development log docs |
| `tmp/` | Temporary handoff files / import sources (gitignored, do not commit) |

## 4. Standard Commands

```sh
# Checks & unit tests
npm run check:bank
npm test
npm run test:python
npm run typecheck          # required when editing src/

# Build & verify
npm run dev:web            # Vite dev server
npm run build:pages        # pure Vite frontend shell → _site/ (~10 MiB, zero Python; Cloudflare Pages build command)
npm run build:next         # Vite frontend → .vite-dist/ → _site/ (monolithic local build)
npm run build:split        # Vite frontend → _site/ (~10 MiB) + all data/media → assets/ (~903 MiB)
npm run verify             # validate monolithic _site/
npm run verify:split       # validate _site/ + assets/ (full SHA-256 + < 25 MiB single-file check)
npm run dev                # serve _site/ at http://127.0.0.1:4188

# Sync external assets to Cloudflare R2 & unified deploy
rclone copy assets/ r2:assets-study/ --transfers 16 --checkers 32
npm run deploy                 # typecheck + build:split + verify:split + R2 incremental sync (add --push or --wrangler <project>)
npm run deploy:pages -- --push # typecheck + build:pages (~0.5s) + git push (triggers CF Pages auto-deploy)
npm run deploy:r2              # typecheck + build:split + verify:split + R2 sync only

# Browser tests (legacy suites only)
npx playwright install chromium webkit
npm run test:browser
```

Python virtualenv lives at `.venv/`. Prefer running Python tooling with the repo venv activated when dependencies are needed.

## 5. Compatibility Red Lines

Preserve these invariants so legacy and new frontends share user data safely:

1. **Storage DB name** (`src/infra/app-base.ts`): derive root path from `document.baseURI`, **never** `import.meta.url` (Vite chunking breaks IndexedDB isolation across root vs. subpath deployments).
2. **IndexedDB schema & backup formats**: preserve `kv` + append-only `attempt:*` / `exam:*` keys, optimistic `version` locking, `BroadcastChannel` conflict checks, SW protocol `zhixing.offline.v1`, and backup formats (`local-neumathe.backup.v1`, `zhixing.backup.v2`, `zhixing.progress-backup.v1`).
3. **Math core bank immutability**: do **not** modify `dist/data/bank.json` to add non-math subjects. Add them via course packs (`data/packs/<id>/pack.json`), which are merged at build time.
4. **Bank revision prefix**: keep `revision = 'pdf-' + sha256(...)[:16]` (the sync backend validates the `pdf-` hex format).
5. **Reusing legacy domain logic**: in `src/`, import shared grading/review/formatting logic via `@legacy/*.mjs` rather than re-implementing it.
6. **Multi-school GPA policies**: policy definitions live in `src/domain/gpa.ts` (`neu`, `jnu`); keep rounding and precision rules faithful to each school's official regulation.
7. **No exam papers in study materials (single home in exam modules)**: going forward, never store exam papers, mock/self-test papers, answer-key papers, or their original PDF archives in `#/knowledge` (`data/study-materials.json`). Always ingest them under the corresponding paper in the exam modules (`#/final-exams` via `question-bank/期末考试/` + `publish_final_exams.py` / `data/final-exam-papers/`, or `#/cet` for CET-4/6), and expose the original archive (e.g. `final-exam-source/<sha256[:16]>.pdf`) as a link inside that paper rather than as a separate study-material entry. Keep `#/knowledge` strictly for non-exam documents (handouts, summaries, formula sheets, guides, notes); split mixed batches before ingestion, and extend the exam pipeline if a paper (such as an undated past paper or self-test set) does not yet fit current naming/schema rules instead of falling back to `study-materials.json`.
8. **Unified multi-line math & display rendering**: Markdown + LaTeX compilation for study materials (`scripts/index_knowledge.py`), course packs (`scripts/import_course_pack.py`), and final-exam practice papers (`experiments/pdf-documents/publish_final_exams.py`) must go through the shared `scripts/rich_markdown.py` (never add ad-hoc per-line `$` splitters or pass uncompiled Markdown/LaTeX into `innerHTML`). Final-exam reviewed/solution Markdown (`final-exam-reviewed/*.md`, `final-exam-solutions/*.md`) supports both inline `$...$` and single-line/multi-line `$$...$$` display blocks (`'d'` token, validated with KaTeX `displayMode: true`). Math core bank display promotion, OCR operator normalization (`\mathrm{l}\mathrm{i}\mathrm{m}` / `\operatorname*{lim}` → `\lim`, `∑` → `\sum`), and automatic inline `\displaystyle` stacking for big operators (`\lim`, `\sum`, `\prod`, `\int`) live in `src/infra/math-display.ts` (`RichHtml.tsx`, `renderMathIn` `preProcess`, `SafeAiText.tsx`) rather than mutating `dist/data/bank.json`. Always pass `mathMode="option"` on choice options (prevents block promotion inside option buttons) and `compact: true` / `mathMode="compact"` on 2-line list excerpts and compact headers (keeps operator normalization without expanding row height inside `line-clamp-2`).

## 6. Adding a Feature Page (New Frontend)

1. Create `src/features/<id>/<Name>Page.tsx` (default export accepting `FeaturePageProps`).
2. Create `src/features/<id>/manifest.tsx` defining a `FeatureModule`.
3. Register it in `src/registry/index.ts` (`FEATURES` array).
4. Keep icon names synced between `src/registry/types.ts` (`IconName`) and `src/design-system/Icon.tsx`.
5. Run `npm run typecheck && npm run build:next && npm run verify`.
6. Follow the MD3 UI & question card minimalism rules (`Tooltip` + inline Material Symbols, `InfoDialogButton`/`PageHeader.info`, debug-only `data-question-id`, short text labels on AI action buttons) documented in [docs/FRONTEND_ARCHITECTURE.md](docs/FRONTEND_ARCHITECTURE.md#md3-界面精简与题目卡设计规范).

Full details: [docs/FRONTEND_ARCHITECTURE.md](docs/FRONTEND_ARCHITECTURE.md).

## 7. Course Packs

- Import/update: `python3 scripts/import_course_pack.py <source-dir> --id <id> --symbol <sym>`
- Current packs: `chemistry` (302 written-response questions from 328 source records, 26 quarantined, 13 chapters, AI-derived answers labeled in UI), `chemistry-gc101` (new textbook extension of `chemistry` named `普通化学·101计划`, 97 exercises from Chapters 2–7 of Yang Juan's 2025 textbook, 6 chapters, 22 nodes, 2 figures, AI-derived answers labeled in UI), `calculus-tongji8` (new textbook extension of `calculus` named `高等数学（同济第八版·上册）`, 888 questions from the Tongji 8th edition Volume 1 textbook and official exercise solution guide: 310 worked examples + 578 exercises/review problems, 7 chapters, 53 section-level nodes, 71 figures, official textbook/guide answers), `regional-intercultural` (119 questions: 23 true/false, 60 multiple-choice, 36 case-analysis; 6 units, 24 nodes; based on Unit 1, 2, 3, 5, 6, 9 answer keys), and `lab-safety` (1069 questions: 41 courseware items with 15 figures and AI-derived answers, plus 1028 deduplicated silab platform items with official platform answers; 6 chapters, 19 nodes).
- Math core remains 8,425 records (8,380 gradable, 45 reference-only); combined site index is 10,900 (8,425 + 2,475 course-pack questions; 97 course-pack figures).
- Full details: [docs/COURSE_PACKS.md](docs/COURSE_PACKS.md).

## 8. Documentation Conventions

This section is the single source of truth for documentation upkeep; [docs/README.md](docs/README.md) only links here.

### 8.1 Docs follow code (same turn, same commit)

> [!IMPORTANT]
> **When a change alters behavior, interfaces, commands, data metrics, storage/protocol formats, or directory/naming conventions, update the authoritative docs in the same turn and include them in the same commit as the code.** A change is not complete while its docs describe the old behavior.

| When you change… | Update |
| --- | --- |
| Frontend architecture, routing, state, feature pages, MD3/UI rules, user-visible interaction or scoring rules in `src/` | [docs/FRONTEND_ARCHITECTURE.md](docs/FRONTEND_ARCHITECTURE.md) (+ [docs/PREPARATION_LEARNING.md](docs/PREPARATION_LEARNING.md) for prep-mode mastery/sampling rules) |
| Ingestion/build scripts (`import_course_pack.py`, `index_knowledge.py`, `publish_final_exams.py`, `import_cet.py`, `build_static.py`, `rich_markdown.py`): arguments, validation, directory/naming conventions | [docs/CONTENT_EXPANSION.md](docs/CONTENT_EXPANSION.md) + the matching `knowact-ingest-*` / `knowact-content-router` `SKILL.md` |
| Source-processing tooling and workflows (OCR / formula recognition / cropping, plaintext conversion, schema adaptation, audio/video transcoding and `scripts/cet_waveforms.py`, web fetching / provenance / localization) | the matching `knowact-source-*` `SKILL.md` (+ `references/`) and [docs/CONTENT_EXPANSION.md](docs/CONTENT_EXPANSION.md) |
| Course packs (added/updated/re-counted) | [docs/COURSE_PACKS.md](docs/COURSE_PACKS.md) table + §7 of this file + both READMEs |
| `package.json` scripts, `scripts/deploy.mjs`, build/verify/deploy flow, hosting or R2 layout | §2 and §4 of this file, [docs/FRONTEND_ARCHITECTURE.md](docs/FRONTEND_ARCHITECTURE.md) deployment section |
| Anything covered by §5 red lines (storage DB name, IndexedDB schema, backup formats, SW protocol, bank revision, GPA policies, exam/material placement, math rendering) | the corresponding §5 item of this file + its detailed doc |
| Sync backend API or behavior | [backend/README.md](backend/README.md) |
| Question/asset counts, site size, file counts, repository footprint | both READMEs, §2/§7 of this file; regenerate generated reports (e.g. `docs/QUESTION_COUNTS.md`) via their scripts, never by hand |
| Repository layout, new top-level dirs, skills added/removed | §3 of this file, [docs/README.md](docs/README.md) directory overview, [docs/CONTENT_EXPANSION.md §7](docs/CONTENT_EXPANSION.md) for skills |
| User-facing features or links | [README.md](README.md) and [README.en.md](README.en.md), kept in sync |

- Edit only the passages that became wrong; do not rewrite unrelated sections.
- If no row fits, update whichever doc currently describes the changed behavior (search `docs/`, `AGENTS.md`, READMEs, `.agents/skills/`). If none does and the change is non-trivial, add a short note to the closest doc.
- Pure refactors with no observable change, and pure bug fixes that restore already-documented behavior, need no doc update.
- **Stale docs found along the way**: if you notice an existing doc that is already stale (outdated sizes, counts, commands, skill lists, …), fix it in the same turn and the same commit, and **explicitly declare** each such fix both in the commit message and in your reply to the user.

### 8.2 General

- Keep [README.md](README.md) and [README.en.md](README.en.md) consistent; READMEs target learners, implementation details belong in `docs/`.
- Preserve acknowledgments to original author **PilotMiku** (`PilotMiku/KnowActAcademy`), `neumath`, `neu 小站`, and `la-dsl` MIT license.
- Append a dated entry at the top of [docs/REVIEW.md](docs/REVIEW.md) **only for milestone changes** (cross-module features, architecture/storage/sync changes, course-pack imports, or data-metric/policy shifts with verification baselines); leave routine fixes, copy tweaks, and single-commit UI adjustments to Git commit history.
- Handoff notes may live in `tmp/` temporarily; once handed off, merge long-lived content into `docs/` and delete the temporary files.
- See [docs/README.md](docs/README.md) for the full documentation index.
