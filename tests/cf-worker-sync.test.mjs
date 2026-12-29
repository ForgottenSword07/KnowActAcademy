import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import {
  createProgressHandler,
  parseAllowedOrigins,
  sha256Hex,
  MAX_BODY_BYTES,
} from '../backend/cf-worker/src/worker.mjs';
import { createSyncClient } from '../dist/sync.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const schemaSql = fs.readFileSync(path.join(root, 'backend/cf-worker/schema.sql'), 'utf8');

function createMockD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(schemaSql);

  function makeStmt(sql, params = []) {
    return {
      sql,
      params,
      bind(...nextParams) {
        return makeStmt(sql, nextParams);
      },
      async first() {
        const row = sqlite.prepare(sql).get(...params);
        return row ?? null;
      },
      async all() {
        const results = sqlite.prepare(sql).all(...params);
        return { success: true, results, meta: { changes: 0 } };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        if (/\bRETURNING\b/i.test(sql)) {
          const results = stmt.all(...params);
          return { success: true, results, meta: { changes: results.length } };
        }
        const info = stmt.run(...params);
        return { success: true, results: [], meta: { changes: Number(info.changes ?? 0) } };
      },
    };
  }

  return {
    sqlite,
    prepare(sql) {
      return makeStmt(sql);
    },
    async batch(statements) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const out = [];
        for (const s of statements) {
          const stmt = sqlite.prepare(s.sql);
          if (/\bRETURNING\b/i.test(s.sql)) {
            const results = stmt.all(...s.params);
            out.push({ success: true, results, meta: { changes: results.length } });
          } else {
            const info = stmt.run(...s.params);
            out.push({ success: true, results: [], meta: { changes: Number(info.changes ?? 0) } });
          }
        }
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

function createMockR2() {
  const objects = new Map();
  return {
    objects,
    async put(key, value) {
      const text = typeof value === 'string' ? value : new TextDecoder().decode(value);
      objects.set(key, text);
    },
    async get(key) {
      if (!objects.has(key)) return null;
      const text = objects.get(key);
      return {
        async text() {
          return text;
        },
      };
    },
    async delete(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) objects.delete(k);
    },
  };
}

async function createEnv(origins = 'https://study.example.com', extra = {}) {
  const DB = createMockD1();
  const PROGRESS_BUCKET = createMockR2();
  const tokenA = crypto.randomBytes(32).toString('base64url');
  const tokenB = crypto.randomBytes(32).toString('base64url');
  const hashA = await sha256Hex(tokenA);
  const hashB = await sha256Hex(tokenB);
  DB.sqlite
    .prepare('INSERT INTO learners (token_hash, name, created_at) VALUES (?, ?, ?)')
    .run(hashA, 'learner-one', Date.now());
  DB.sqlite
    .prepare('INSERT INTO learners (token_hash, name, created_at) VALUES (?, ?, ?)')
    .run(hashB, 'learner-two', Date.now());

  const pending = [];
  const ctx = {
    waitUntil(p) {
      pending.push(Promise.resolve(p));
    },
    async flush() {
      await Promise.all(pending.splice(0));
    },
  };

  return {
    env: { DB, PROGRESS_BUCKET, ZHIXING_ORIGINS: origins, ...extra },
    tokenA,
    tokenB,
    hashA,
    hashB,
    ctx,
  };
}

function samplePayload(overrides = {}) {
  return {
    format: 'zhixing.progress.v1',
    bankRevision: 'pdf-abcd1234',
    state: {
      attempts: [],
      favorites: [],
      mistakes: {},
      exams: [],
      theme: 'system',
      knowledgeRead: [],
      knowledgeFavorites: [],
      ...overrides,
    },
  };
}

test('CF Worker: origin allowlist validation, health, CORS, and auth', async () => {
  for (const bad of ['*', 'https://a.example/sub', 'https://a.example/', 'http://a.example']) {
    assert.throws(() => parseAllowedOrigins(bad));
  }
  const ok = parseAllowedOrigins('https://study.example.com, http://127.0.0.1:4188');
  assert.equal(ok.size, 2);

  const handler = createProgressHandler();
  const { env, tokenA, ctx } = await createEnv();

  const health = await handler(new Request('https://sync.example.com/v1/health'), env, ctx);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, service: 'zhixing-progress' });

  const notFound = await handler(new Request('https://sync.example.com/v1/other'), env, ctx);
  assert.equal(notFound.status, 404);

  const badOrigin = await handler(
    new Request('https://sync.example.com/v1/progress', {
      headers: { Origin: 'https://evil.example', Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  assert.equal(badOrigin.status, 403);
  assert.equal(badOrigin.headers.get('access-control-allow-origin'), null);

  const preflight = await handler(
    new Request('https://sync.example.com/v1/progress', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://study.example.com',
        'Access-Control-Request-Method': 'PUT',
        'Access-Control-Request-Headers': 'authorization, content-type, if-match, content-encoding',
      },
    }),
    env,
    ctx,
  );
  assert.equal(preflight.status, 200);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://study.example.com');

  const badPreflight = await handler(
    new Request('https://sync.example.com/v1/progress', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://study.example.com',
        'Access-Control-Request-Method': 'DELETE',
      },
    }),
    env,
    ctx,
  );
  assert.equal(badPreflight.status, 403);

  const badAuth = await handler(
    new Request('https://sync.example.com/v1/progress', {
      headers: { Origin: 'https://study.example.com', Authorization: 'Bearer ' + 'a'.repeat(43) },
    }),
    env,
    ctx,
  );
  assert.equal(badAuth.status, 401);
});

test('CF Worker: CAS conflict handling, user isolation, history pruning, and orphan R2 cleanup', async () => {
  const handler = createProgressHandler();
  const { env, tokenA, tokenB, ctx } = await createEnv();

  // Initial empty state
  const initRes = await handler(
    new Request('https://sync.example.com/v1/progress', {
      headers: { Origin: 'https://study.example.com', Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  assert.equal(initRes.status, 200);
  const initData = await initRes.json();
  assert.equal(initData.version, 0);
  assert.equal(initData.payload, null);
  assert.equal(initData.capabilities.gzipUpload, true);

  // Concurrent writes at version 0: one succeeds, one gets 409 and cleans up its orphan R2 object
  const makePut = (token, version, body = JSON.stringify(samplePayload())) =>
    handler(
      new Request('https://sync.example.com/v1/progress', {
        method: 'PUT',
        headers: {
          Origin: 'https://study.example.com',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'If-Match': String(version),
        },
        body,
      }),
      env,
      ctx,
    );

  const [r1, r2] = await Promise.all([makePut(tokenA, 0), makePut(tokenA, 0)]);
  await ctx.flush();
  assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);
  assert.equal(env.PROGRESS_BUCKET.objects.size, 1);

  // User B remains isolated at version 0
  const userBRes = await handler(
    new Request('https://sync.example.com/v1/progress', {
      headers: { Origin: 'https://study.example.com', Authorization: `Bearer ${tokenB}` },
    }),
    env,
    ctx,
  );
  assert.equal((await userBRes.json()).version, 0);

  // Advance to version 13: history keeps last 10 versions, total R2 objects = 1 current + 10 history = 11
  for (let v = 1; v < 13; v++) {
    const res = await makePut(
      tokenA,
      v,
      JSON.stringify(samplePayload({ favorites: [`q-${v}`] })),
    );
    assert.equal(res.status, 200);
  }
  await ctx.flush();

  const histCount = env.DB.sqlite.prepare('SELECT count(*) AS c FROM history').get().c;
  assert.equal(histCount, 10);
  assert.equal(env.PROGRESS_BUCKET.objects.size, 11);

  const finalGet = await handler(
    new Request('https://sync.example.com/v1/progress', {
      headers: { Origin: 'https://study.example.com', Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  const finalData = await finalGet.json();
  assert.equal(finalData.version, 13);
  assert.deepEqual(finalData.payload.state.favorites, ['q-12']);
});

test('CF Worker: gzip upload roundtrip, bounded decompression, and validation errors', async () => {
  const handler = createProgressHandler();
  const { env, tokenA, ctx } = await createEnv('https://study.example.com', {
    MAX_PROGRESS_BYTES: String(256 * 1024),
  });

  // Missing If-Match -> 428
  const missingMatch = await handler(
    new Request('https://sync.example.com/v1/progress', {
      method: 'PUT',
      headers: {
        Origin: 'https://study.example.com',
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(samplePayload()),
    }),
    env,
    ctx,
  );
  assert.equal(missingMatch.status, 428);

  // Invalid content-type -> 415
  const badType = await handler(
    new Request('https://sync.example.com/v1/progress', {
      method: 'PUT',
      headers: {
        Origin: 'https://study.example.com',
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'text/plain',
        'If-Match': '0',
      },
      body: JSON.stringify(samplePayload()),
    }),
    env,
    ctx,
  );
  assert.equal(badType.status, 415);

  // Valid gzip upload
  const payload = samplePayload({
    attempts: Array.from({ length: 500 }, (_, i) => ({
      questionId: `q-${i}`,
      answer: 'A',
      correct: true,
    })),
  });
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(payload)));
  const gzRes = await handler(
    new Request('https://sync.example.com/v1/progress', {
      method: 'PUT',
      headers: {
        Origin: 'https://study.example.com',
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip',
        'If-Match': '0',
      },
      body: gz,
    }),
    env,
    ctx,
  );
  assert.equal(gzRes.status, 200);

  // Decompressed size exceeds MAX_PROGRESS_BYTES (256 KiB) -> 413
  const huge = samplePayload({
    attempts: Array.from({ length: 8000 }, (_, i) => ({
      questionId: `q-${i}`,
      answer: 'A',
      correct: true,
    })),
  });
  const hugeGz = zlib.gzipSync(Buffer.from(JSON.stringify(huge)));
  assert.ok(hugeGz.byteLength < MAX_BODY_BYTES);
  const tooBigRes = await handler(
    new Request('https://sync.example.com/v1/progress', {
      method: 'PUT',
      headers: {
        Origin: 'https://study.example.com',
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip',
        'If-Match': '1',
      },
      body: hugeGz,
    }),
    env,
    ctx,
  );
  assert.equal(tooBigRes.status, 413);

  // Corrupt gzip -> 400
  const corruptRes = await handler(
    new Request('https://sync.example.com/v1/progress', {
      method: 'PUT',
      headers: {
        Origin: 'https://study.example.com',
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip',
        'If-Match': '1',
      },
      body: Buffer.from('not-valid-gzip'),
    }),
    env,
    ctx,
  );
  assert.equal(corruptRes.status, 400);
});

test('End-to-end: dist/sync.mjs createSyncClient works seamlessly with CF Worker handler', async () => {
  const handler = createProgressHandler();
  const { env, tokenA, ctx } = await createEnv('https://study.example.com');

  const fetcher = (url, init = {}) => {
    const headers = new Headers(init.headers || {});
    headers.set('Origin', 'https://study.example.com');
    return handler(new Request(url, { ...init, headers }), env, ctx);
  };

  const client = createSyncClient(fetcher);
  const initial = await client.connect('https://sync.example.com', tokenA);
  assert.equal(initial.version, 0);
  assert.equal(client.connected, true);

  const payload = samplePayload({ favorites: ['q-42'] });
  const uploaded = await client.upload(payload);
  assert.equal(uploaded.version, 1);
  assert.equal(client.version, 1);

  const fetched = await client.read();
  assert.equal(fetched.version, 1);
  assert.deepEqual(fetched.payload, payload);

  client.disconnect();
  assert.equal(client.connected, false);
});
