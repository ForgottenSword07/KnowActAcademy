<div align="center">

<img src="dist/assets/brand/icon-light.png" width="76" alt="知行Hub icon">

# 知行Hub

**Doing is the beginning of knowing. Knowing completes doing.**

Calculus · Linear Algebra · General Chemistry · Regional Studies & Intercultural Communication · CET-4 & CET-6

[Getting Started](#getting-started) · [Run Locally](#run-locally) · [Upstream Live Site](https://pilotmiku.github.io/KnowActAcademy/#/) · [简体中文](README.md)

</div>

知行Hub is a browser-based study site. This repository is a fork of [PilotMiku/KnowActAcademy](https://github.com/PilotMiku/KnowActAcademy), keeping the original question bank and study features while adding **General Chemistry** and **Regional Studies & Intercultural Communication** course packs, a **Tongji 8th-edition Advanced Mathematics (Volume 1)** textbook extension, **multi-school GPA policy switching** (Northeastern University / Jinan University), and a preview **Preact + TypeScript + Tailwind CSS + Vite** interface.

You can practice section by section alongside your classes, or take a chapter diagnostic before exams and focus on weak areas. Progress is saved in your browser by default: sequential practice can resume from your last session, while random practice is ephemeral and keeps no resumable checkpoint. Chapter-wide random practice is an infinite session: there is no previous-question action, skipped questions do not count toward correct/wrong totals, the pool reshuffles automatically when exhausted, and you can end the round from the header to review a summary. Use **Custom Compose** (`#/compose`) to build a pool across chapters or textbooks, with optional time limits and AI-assistance disabling (AI grading remains available).

[![知行Hub overview showing daily practice goals and entries for Calculus, Linear Algebra, and CET-4/6](docs/images/preview.png)](https://pilotmiku.github.io/KnowActAcademy/#/)

## Getting Started

| What you want to do | Where to go |
| --- | --- |
| Keep up with today's class | Open **Question Bank** (`#/practice`), browse by subject, textbook, and chapter, use section filter chips to narrow the list, and start sequential or random practice with type, status, and keyword filters. |
| Practice linear algebra with fresh numbers | Open **Linear Algebra Practice** (`#/linear-practice`) across 7 chapters and 70 templates, with per-blank grading and solutions. |
| Practice general chemistry | In **Question Bank**, select **General Chemistry** (`#/practice?subject=chemistry`) for 399 written-response questions across two textbooks (*General Chemistry Principles*: 302; *General Chemistry · 101 Plan*: 97). |
| Practice Tongji Advanced Mathematics (8th ed., Vol. 1) | In **Question Bank**, select **Calculus** (`#/practice?subject=calculus`) and switch textbooks to *Advanced Mathematics (Tongji 8th ed., Volume 1)* for 888 worked examples and exercises/review problems across 7 chapters (310 examples + 578 exercises/review problems), with official textbook and solution-guide answers. |
| Practice regional studies & intercultural communication | In **Question Bank**, select **Regional Studies & Intercultural Communication** (`#/practice?subject=regional-intercultural`) for 119 true/false, multiple-choice, and Blind Box case-analysis questions across Units 1, 2, 3, 5, 6, and 9. |
| Practice lab safety & environmental protection | In **Question Bank**, select **Lab Safety & Environmental Protection** (`#/practice?subject=lab-safety`) for 1,069 lab-safety questions across 6 chapters (41 courseware quiz items plus 1,028 deduplicated items from the JNU Laboratory Safety Management platform). |
| Find what to review before an exam | Run a chapter diagnostic in **Exam Prep** (`#/prepare`), then set your exam date and daily time budget in **Review Calendar** (`#/calendar`). |
| Retry mistakes | Filter by chapter or mistake type in **Mistake Book** (`#/review`), or check due items in **Spaced Review** (`#/spaced`). |
| Take a full paper | Switch schools in **Past Finals** (`#/final-exams`, currently hosting 41 Northeastern University papers with a reserved Jinan University slot) to browse by year and answer interactively with optional time limits and AI-assistance disabling (AI grading remains available), or build a cross-chapter pool in **Custom Compose** (`#/compose`). |
| Practice listening and past CET papers | Open **CET-4 & CET-6** (`#/cet`) for past papers, audio, and notes. |
| Look up formulas and examples | Use **Study Materials** (`#/knowledge`) for section knowledge cards and other course notes. |
| Calculate semester GPA | Open **GPA Calculator** (`#/gpa`) and enter grades and credits. The new interface supports switching between **Northeastern University** and **Jinan University** policies. |
| Optional BYOK AI assistant & generation | Configure your own OpenAI-compatible or Gemini API key in **AI Settings** (`#/ai-settings` under System) for streaming hints, grading, explanations, and variation questions, and use **AI 出题** (`#/ai-practice` under Tools) for topic/material-based generation with unanswered reveal and isolated single-question JSON import/export. |
| Install as an app (optional) | Open **Install as App** (`#/install` under System) for device-specific steps, with one-tap install when supported. Launching from the home-screen/desktop icon hides browser navigation chrome and shares local progress with the web version; the dashboard only shows a dismissible prompt when the browser exposes the native install dialog. |

## First Practice Session

Open Calculus section "1.1 函数" and click sequential practice to begin. On desktop, use <kbd>A</kbd>–<kbd>D</kbd> to choose an option, <kbd>Enter</kbd> to confirm, and arrow keys to move between questions. On mobile, swipe left or right.

<details>
<summary>Preview the practice view</summary>

![Calculus chapter practice with question stem, options, and notes on the left and navigation on the right](docs/images/practice.png)

</details>

**What if you guessed right?** In Exam Prep mode, mark a question as "unsure" while answering; if you get it right, it will be prioritized for re-testing. If you realize after reading the solution that you didn't actually know it, click "Didn't actually know" to add it to your Mistake Book. Answer it correctly once on your own to mark it mastered again. [Mastery and re-test rules](docs/PREPARATION_LEARNING.md)

<details>
<summary>How to enter linear algebra fill-in answers</summary>

Pick one chapter or all seven and click generate. One question is generated per template in the selected scope. Enter one number per blank: integers, fractions (e.g. `-3/2`), and decimals (e.g. `0.25`) are supported. Submit for per-blank grading or reveal the solution. Regenerating replaces the current set.

For the maximal independent subset question in Chapter 3, enter coefficients and indices alternately in prompt order—for example, `α₄ = 2α₁ − α₃` becomes `4, 2, 1, -1, 3`. Grouped coefficients/indices and omitting padding between the basis end and dependent vector index are also accepted.

</details>

## Offline Use and Backups

- **Prepare for offline study**　While online, open **Offline Bank** (`#/offline`) to download question text and formula images by chapter or section.
- **Switching devices or clearing browser data**　Export a full backup in **Data & Backup** (`#/data`) to keep progress, notes, personal corrections, and historical exam records. Lightweight progress backups require the matching built-in question bank version.
- **Cross-device sync**　To self-host a sync server, see the [backend deployment guide](backend/README.md).

## Question Bank and Auditing

The fixed math bank covers **17 chapters and 182 sections**. Counts below are by question ID; similar questions may be kept separately. Generated linear algebra exercises and **41 Northeastern University past finals** are counted separately.

| Subject | Records | Gradable | Reference only |
| --- | ---: | ---: | ---: |
| Calculus | 6,985 | 6,943 | 42 |
| Linear Algebra | 1,440 | 1,437 | 3 |
| **Math Total** | **8,425** | **8,380** | **45** |

The 45 reference-only records have missing content or unverified answers and are excluded from grading, mastery, and review plans. The full bank has passed consistency scans; some formula transcriptions still await proofreading and most answers have not been independently recomputed.

**General Chemistry** is bundled separately as a course pack with switchable textbooks: the default *General Chemistry Principles* contains **302 written-response questions** reviewed from 328 source records (26 quarantined), covering **13 chapters and 41 knowledge nodes**; the new textbook *General Chemistry · 101 Plan* (edited by Yang Juan, Higher Education Press, 2025) adds **97 exercises** from Chapters 2–7, organized into **6 chapters and 22 knowledge nodes**, with 2 textbook figures. Reference answers for both are AI-derived and labeled in the UI—please verify them against your textbook.

**Advanced Mathematics (Tongji 8th ed., Volume 1)** is bundled as a new-textbook extension of Calculus: it contains **310 worked examples** and **578 exercises/review problems** from Chapters 1–7 for **888 written-response questions** in total, organized into **7 chapters and 53 section-level knowledge nodes**, with **71 figures** from the textbook and solution guide. Example solutions come from the textbook; exercise answers and full solutions come from the official *Complete Solutions Guide to Advanced Mathematics Exercises (8th ed., Volume 1)*, so all are official-source (`answerOrigin: official`). It switches independently from the default *NEUMath* textbook within the Calculus subject.

**Regional Studies & Intercultural Communication** is bundled as a course pack with **119 questions** (23 true/false, 60 multiple-choice, 36 Blind Box case-analysis) organized into 6 units and 24 knowledge nodes, based on the Unit 1, 2, 3, 5, 6, and 9 answer keys. Only true/false, multiple-choice, and case-analysis items were ingested; missing stems/options were reconstructed from the answer-key explanations where necessary.

**Lab Safety & Environmental Protection** is bundled as a course pack with **1,069 questions**: 41 items extracted from the courseware's in-class quizzes, polls, and subjective prompts (including 15 cropped courseware figures; AI-derived reference answers labeled in the UI), plus 1,028 deduplicated items from the JNU Laboratory Safety Management platform (silab.jnu.edu.cn) across its General, Electrical, and Fire Safety knowledge categories (answers taken from the platform's rightAnswer). All questions are organized into 6 chapters and 19 knowledge nodes. Including all five course packs, the site contains **10,900 questions** in total.

If you spot an issue, check **Question Quality** (`#/quality`). When reporting a problem, include the question ID, specific doubt, and your derivation or screenshot.

[Counts by chapter](docs/QUESTION_COUNTS.md) · [Difficulty ratings](docs/QUESTION_DIFFICULTY.md) · [Question audit](docs/QUESTION_AUDIT.md) · [Independent recompute](docs/INDEPENDENT_RECOMPUTE.md) · [Formula & duplicate review](docs/TRANSCRIPTION_DUPLICATES.md)

## Run Locally

Python 3.12 and Node.js 22 match the CI environment. On macOS or Linux:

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

Open [http://127.0.0.1:4188](http://127.0.0.1:4188). The local server serves static files from `_site/`; rebuild with `npm run build` and refresh after editing source files. Standard builds do not require OCR models or historical source PDFs.

<details>
<summary>Preview the new interface (in progress)</summary>

A new interface built with Preact, TypeScript, Tailwind CSS v4, and Vite using Material Design 3 design tokens lives in `src/`. It has migrated 19 feature pages (including the GPA calculator with Northeastern University / Jinan University policy switching). The default `npm run build` still uses the legacy interface.

```sh
npm run build        # generate static question bank data first
npm run dev:web      # Vite dev server with hot reload
npm run build:next   # build _site/ with the new interface, then run npm run dev / npm run verify
```

Exam Prep, Review Calendar, and Question Quality have not been migrated yet. See the [frontend architecture guide](docs/FRONTEND_ARCHITECTURE.md) (Chinese) for structure, compatibility rules, and migration status.

</details>

<details>
<summary>Run checks and browser tests</summary>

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

To check mobile navigation, swiping, and viewport changes only, run `npm run test:browser -- mobile-navigation-browser`. Reports and screenshots are saved under `artifacts/`.

[GitHub Actions](.github/workflows/pages.yml) checks pull requests targeting `main` and deploys to GitHub Pages after checks pass.

</details>

<details>
<summary>Maintain the question bank and linear algebra engine</summary>

- Run `python3 scripts/count_questions.py --check` to verify counts and `python3 scripts/question_difficulty.py` to refresh automatic difficulty estimates.
- After editing `data/readable-formulas.json`, run `python3 scripts/readable_formulas.py`. See [question transcription](docs/题库转写说明.md) and the [source archive registry](data/archived-math-sources.json).
- Import or update a course pack: `python3 scripts/import_course_pack.py <source-dir> --id chemistry --symbol C`. See the [course pack guide](docs/COURSE_PACKS.md) (Chinese).
- Linear algebra practice lazy-loads bundled WebAssembly. When upgrading [NEUMathe la-dsl](https://github.com/neumathe/la-dsl/tree/2024e000c37941aeb08973da42d5629d42865cf6), update [go.mod](tools/la-dsl-web/go.mod) and checksums first, then rebuild with Go 1.25.8 and verify:

```sh
sh scripts/build_la_dsl.sh
npm run build
npx playwright install chromium
npm run test:browser -- linear-practice-browser
```

[Documentation index](docs/README.md) · [Development log](docs/REVIEW.md) · [Markdown question bank](question-bank-markdown/) · [Download individual Markdown files](question-bank-markdown/逐题Markdown.zip)

</details>

## Acknowledgments and License

- This project is forked from [PilotMiku/KnowActAcademy](https://github.com/PilotMiku/KnowActAcademy). Special thanks to the original author **PilotMiku** for designing, building, and open-sourcing the core architecture, question bank pipeline, and study experience.
- The original project was inspired by `neumath`, and the math question bank mainly comes from the `neu 小站` edition.
- Partial question bank source: [DDNdles/USTC-Question-Bank](https://github.com/DDNdles/USTC-Question-Bank).
- Pressure-sensitive handwriting stroke rendering is powered by [steveruizok/perfect-freehand](https://github.com/steveruizok/perfect-freehand) (MIT License, Copyright (c) 2021 Stephen Ruiz Ltd).
- Bundled runtime architecture and UI libraries include [Preact](https://github.com/preactjs/preact) (MIT), [`@material/material-color-utilities`](https://github.com/material-foundation/material-color-utilities) and [Material Symbols](https://github.com/google/material-design-icons) (Apache-2.0), [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) (MIT), [KaTeX](https://github.com/KaTeX/KaTeX) (MIT), and the [Go](https://go.dev/) WebAssembly runtime (BSD-3-Clause). See [THIRD-PARTY-LICENSES.txt](dist/THIRD-PARTY-LICENSES.txt) for full copyright notices and license texts.
- The AI provider registry and configuration UX takes inspiration from [chatboxai/chatbox](https://github.com/chatboxai/chatbox) (Chatbox AI / Bin-Huang, upstream licensed under GPL-3.0; independently implemented here).
- This project continues under the [MIT License](LICENSE) (`Copyright (c) 2026 PilotMiku` for the original work; `Copyright (c) 2026 ForgottenSword07` for modifications and derivative works). The linear algebra generator retains the [la-dsl MIT license](dist/linear-engine/LICENSE-la-dsl.txt).
