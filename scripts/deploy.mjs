#!/usr/bin/env node
/**
 * Unified local build + R2 asset sync + Cloudflare Pages deploy script.
 *
 * Local builds are zero-cost, so this script runs typecheck + full split build
 * + SHA-256 verification locally before syncing incremental changes to R2 and
 * optionally deploying `_site/` via Wrangler or triggering Git auto-deploy.
 *
 * Usage:
 *   node scripts/deploy.mjs [options]
 *
 * Options:
 *   --pages-only           Only run typecheck + `build:pages` (~0.5s shell), skip Python split & R2 sync
 *   --r2-only              Run full split build + verify + R2 sync, skip Pages deploy/push
 *   --with-tests           Also run Node (`npm test`) and Python (`test_*.py`) unit tests
 *   --push                 Run `git push` at the end to trigger Cloudflare Pages Git auto-deploy
 *   --wrangler [project]   Direct-upload `_site/` via `npx wrangler pages deploy` (or env CF_PAGES_PROJECT)
 *   --branch <name>        Branch name for wrangler deploy (default: main)
 *   --r2-target <remote>   rclone remote target (default: r2:assets-study/)
 *   --dry-run              Preview commands without uploading to R2, deploying, or pushing
 *   -h, --help             Show this help
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const venvPython = path.join(root, '.venv', 'bin', 'python');
const pythonBin = fs.existsSync(venvPython) ? venvPython : (process.env.PYTHON || 'python3');

const args = process.argv.slice(2);
const opts = {
  pagesOnly: false,
  r2Only: false,
  withTests: false,
  push: false,
  wranglerProject: process.env.CF_PAGES_PROJECT || '',
  useWrangler: false,
  branch: 'main',
  r2Target: process.env.R2_TARGET || 'r2:assets-study/',
  dryRun: false,
  help: false,
};

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--pages-only') opts.pagesOnly = true;
  else if (arg === '--r2-only') opts.r2Only = true;
  else if (arg === '--with-tests') opts.withTests = true;
  else if (arg === '--push') opts.push = true;
  else if (arg === '--dry-run') opts.dryRun = true;
  else if (arg === '-h' || arg === '--help') opts.help = true;
  else if (arg === '--wrangler') {
    opts.useWrangler = true;
    if (args[i + 1] && !args[i + 1].startsWith('-')) {
      opts.wranglerProject = args[++i];
    }
  } else if (arg === '--branch' && args[i + 1]) {
    opts.branch = args[++i];
  } else if (arg === '--r2-target' && args[i + 1]) {
    opts.r2Target = args[++i];
  } else {
    console.error(`未知参数：${arg}（使用 --help 查看用法）`);
    process.exit(2);
  }
}

if (opts.help) {
  console.log(`知行Hub一体化构建与发布脚本

用法：
  npm run deploy -- [选项]
  npm run deploy:pages -- [--push | --wrangler <项目名>]
  npm run deploy:r2

选项：
  --pages-only           仅执行 typecheck + build:pages（~0.5s 纯前端壳，跳过拆包与 R2 同步）
  --r2-only              执行全量拆包 + 校验 + R2 增量同步，不触发 Pages 部署
  --with-tests           额外运行 Node 与 Python 单元测试
  --push                 末尾执行 git push，触发 Cloudflare Pages Git 自动部署
  --wrangler [项目名]    用 npx wrangler pages deploy _site 直传 Pages（也可设 CF_PAGES_PROJECT）
  --branch <分支>        Wrangler 部署分支名（默认 main）
  --r2-target <目标>     rclone 目标路径（默认 r2:assets-study/）
  --dry-run              仅预览远程同步/发布命令，不实际上传或推送
  -h, --help             显示帮助

示例：
  # 1. 只改了前端代码 → 本地校验 + 构建轻壳 + 推送触发 CF Pages 自动部署
  npm run deploy:pages -- --push

  # 2. 更新了题库/课程包/四六级 → 全量拆包 + SHA-256 校验 + R2 增量同步 + 推送
  npm run deploy -- --with-tests --push

  # 3. 本地构建后直接 Wrangler 直传（不走 Git 自动部署）
  npm run deploy -- --wrangler knowact-academy`);
  process.exit(0);
}

if (opts.pagesOnly && opts.r2Only) {
  console.error('--pages-only 与 --r2-only 不能同时使用');
  process.exit(2);
}

if (opts.useWrangler && !opts.wranglerProject) {
  console.error('使用 --wrangler 时请提供 Pages 项目名，例如：--wrangler knowact-academy（或设置环境变量 CF_PAGES_PROJECT）');
  process.exit(2);
}

function run(cmd, cmdArgs, { remote = false } = {}) {
  const pretty = [cmd, ...cmdArgs].join(' ');
  if (remote && opts.dryRun) {
    console.log(`[dry-run] ${pretty}`);
    return;
  }
  console.log(`\n==> ${pretty}`);
  const result = spawnSync(cmd, cmdArgs, { cwd: root, stdio: 'inherit' });
  if (result.error) {
    console.error(`命令执行失败：${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const started = Date.now();

// 1. Typecheck
run('npm', ['run', 'typecheck']);

// 2. Optional unit tests
if (opts.withTests) {
  run('npm', ['test']);
  run(pythonBin, ['-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_*.py']);
}

// 3. Local zero-cost build & verification
if (opts.pagesOnly) {
  run('npm', ['run', 'build:pages']);
} else {
  run('npm', ['run', 'build:web']);
  run(pythonBin, ['scripts/build_static.py', '--web-dist', '.vite-dist', '--split-assets', 'assets']);
  run(pythonBin, ['scripts/verify_site.py', '--assets-root', 'assets']);
  // 4. Incremental R2 sync (unchanged files are skipped automatically by rclone)
  run(
    'rclone',
    ['copy', 'assets/', opts.r2Target, '--transfers', '16', '--checkers', '32', '--stats-one-line'],
    { remote: true },
  );
}

// 5. Pages publish (unless --r2-only)
if (!opts.r2Only) {
  if (opts.useWrangler) {
    run(
      'npx',
      ['wrangler', 'pages', 'deploy', '_site', `--project-name=${opts.wranglerProject}`, `--branch=${opts.branch}`],
      { remote: true },
    );
  } else if (opts.push) {
    const dirty = spawnSync('git', ['status', '--porcelain', '--untracked-files=no'], {
      cwd: root,
      encoding: 'utf8',
    });
    if (dirty.stdout && dirty.stdout.trim()) {
      console.error('\n检测到未提交的已跟踪文件改动，请先 git commit 后再执行 --push：\n' + dirty.stdout.trim());
      process.exit(1);
    }
    run('git', ['push'], { remote: true });
  } else {
    console.log('\n本地构建与校验已完成（未指定 --push 或 --wrangler，未触发线上 Pages 发布）。');
    console.log('如需发布 Pages：');
    console.log('  - Git 自动部署：git push（或加 --push）');
    console.log('  - Wrangler 直传：npm run deploy -- --wrangler <项目名>');
  }
}

const elapsed = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\n✓ 全部流程完成（耗时 ${elapsed}s）`);
