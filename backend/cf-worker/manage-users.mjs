#!/usr/bin/env node
/**
 * Admin CLI for KnowAct Academy Cloudflare D1 + R2 sync backend.
 *
 * Generates 43-char URL-safe bearer tokens locally and stores ONLY SHA-256 hashes in D1.
 *
 * Usage:
 *   node manage-users.mjs create <name> [--remote|--local] [--db <name>]
 *   node manage-users.mjs revoke <name> [--remote|--local] [--db <name>] [--bucket <name>]
 *   node manage-users.mjs list          [--remote|--local] [--db <name>]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workerDir = path.dirname(fileURLToPath(import.meta.url));

function readWranglerDefaults() {
  const defaults = { db: 'zhixing-progress', bucket: '' };
  const tomlPath = path.join(workerDir, 'wrangler.toml');
  if (!fs.existsSync(tomlPath)) return defaults;
  try {
    const text = fs.readFileSync(tomlPath, 'utf8');
    const dbMatch = text.match(/^\s*database_name\s*=\s*"([^"]+)"/m);
    if (dbMatch?.[1]) defaults.db = dbMatch[1];
    const bucketMatch = text.match(/^\s*bucket_name\s*=\s*"([^"]+)"/m);
    if (bucketMatch?.[1]) defaults.bucket = bucketMatch[1];
  } catch {
    /* fall back to defaults */
  }
  return defaults;
}

function parseArgs(argv) {
  const args = [...argv];
  const cmd = args.shift();
  const defaults = readWranglerDefaults();
  const opts = {
    cmd,
    name: '',
    remote: true,
    db: defaults.db,
    bucket: defaults.bucket,
  };

  while (args.length) {
    const token = args.shift();
    if (token === '--remote') opts.remote = true;
    else if (token === '--local') opts.remote = false;
    else if (token === '--db' && args.length) opts.db = args.shift();
    else if (token === '--bucket' && args.length) opts.bucket = args.shift();
    else if (!token.startsWith('-') && !opts.name) opts.name = token;
    else {
      console.error(`未知参数：${token}`);
      process.exit(2);
    }
  }
  return opts;
}

function sqlLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function runWranglerD1(db, sql, remote) {
  const mode = remote ? '--remote' : '--local';
  const result = spawnSync('wrangler', ['d1', 'execute', db, mode, '--json', '--command', sql], {
    cwd: workerDir,
    encoding: 'utf8',
  });
  if (result.error) {
    console.error(`执行 wrangler 失败：${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout || 'wrangler d1 execute 失败');
    process.exit(result.status ?? 1);
  }
  try {
    return JSON.parse(result.stdout);
  } catch {
    return result.stdout;
  }
}

function deleteR2Objects(bucket, keys, remote) {
  if (!bucket || !keys.length) return;
  const mode = remote ? '--remote' : '--local';
  for (const key of keys) {
    const res = spawnSync('wrangler', ['r2', 'object', 'delete', `${bucket}/${key}`, mode], {
      cwd: workerDir,
      encoding: 'utf8',
    });
    if (res.status !== 0) {
      console.warn(`警告：清理 R2 对象 ${key} 失败：${(res.stderr || '').trim()}`);
    }
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.cmd || !['create', 'revoke', 'list'].includes(opts.cmd)) {
    console.log(`知行Hub Cloudflare D1 同步用户管理工具

用法：
  node manage-users.mjs create <用户名> [--remote|--local] [--db <数据库名>]
  node manage-users.mjs revoke <用户名> [--remote|--local] [--db <数据库名>] [--bucket <R2桶名>]
  node manage-users.mjs list            [--remote|--local] [--db <数据库名>]`);
    process.exit(opts.cmd ? 2 : 0);
  }

  if (opts.cmd === 'create') {
    const name = opts.name.trim();
    if (!name || name.length > 100) {
      console.error('用户名称长度必须为 1–100 字符');
      process.exit(2);
    }
    const token = crypto.randomBytes(32).toString('base64url'); // 43 chars, matches [A-Za-z0-9_-]{43}
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const now = Date.now();
    const sql = `INSERT INTO learners (token_hash, name, created_at) VALUES (${sqlLiteral(hash)}, ${sqlLiteral(name)}, ${now});`;
    runWranglerD1(opts.db, sql, opts.remote);
    console.log(`已创建学习者：${name}`);
    console.log(`同步密钥（仅显示一次，请妥善保存）：\n${token}`);
    return;
  }

  if (opts.cmd === 'revoke') {
    const name = opts.name.trim();
    if (!name) {
      console.error('请提供要撤销的用户名');
      process.exit(2);
    }
    const lookupSql = `SELECT token_hash FROM learners WHERE name = ${sqlLiteral(name)};`;
    const lookup = runWranglerD1(opts.db, lookupSql, opts.remote);
    const rows = Array.isArray(lookup) ? lookup[0]?.results ?? [] : [];
    if (!rows.length) {
      console.log(`未找到用户：${name}`);
      return;
    }
    const tokenHash = rows[0].token_hash;
    let r2Keys = [];
    if (opts.bucket) {
      const keysSql = `SELECT r2_key FROM snapshots WHERE token_hash = ${sqlLiteral(tokenHash)} UNION ALL SELECT r2_key FROM history WHERE token_hash = ${sqlLiteral(tokenHash)};`;
      const keysRes = runWranglerD1(opts.db, keysSql, opts.remote);
      const keyRows = Array.isArray(keysRes) ? keysRes[0]?.results ?? [] : [];
      r2Keys = keyRows.map(r => r.r2_key).filter(Boolean);
    }

    const delSql = `PRAGMA foreign_keys = ON; DELETE FROM learners WHERE token_hash = ${sqlLiteral(tokenHash)};`;
    runWranglerD1(opts.db, delSql, opts.remote);
    if (opts.bucket && r2Keys.length) {
      deleteR2Objects(opts.bucket, r2Keys, opts.remote);
      console.log(`已清理 ${r2Keys.length} 个 R2 快照对象`);
    }
    console.log(`已撤销用户「${name}」及其 D1 同步记录`);
    return;
  }

  if (opts.cmd === 'list') {
    const sql = `
      SELECT l.name, COALESCE(s.version, 0) AS version, COALESCE(s.size_bytes, 0) AS size_bytes, s.updated_at
      FROM learners l
      LEFT JOIN snapshots s ON s.token_hash = l.token_hash
      ORDER BY l.created_at ASC, l.name ASC;
    `;
    const res = runWranglerD1(opts.db, sql, opts.remote);
    const rows = Array.isArray(res) ? res[0]?.results ?? [] : [];
    if (!rows.length) {
      console.log('当前暂无已注册学习者');
      return;
    }
    console.table(
      rows.map(r => ({
        name: r.name,
        version: r.version,
        sizeKB: (Number(r.size_bytes || 0) / 1024).toFixed(1),
        updatedAt: r.updated_at ? new Date(Number(r.updated_at)).toISOString() : '-',
      })),
    );
  }
}

main();
