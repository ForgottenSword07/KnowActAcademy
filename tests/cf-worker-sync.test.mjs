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
  INK_FORMAT,
  MAX_BODY_BYTES,
  MAX_INK_BYTES,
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
  const metadata = new Map();
  return {
    objects,
    async put(key, value, opts = {}) {
      const text = typeof value === 'string' ? value : new TextDecoder().decode(value);
      objects.set(key, text);
      metadata.set(key, {
        customMetadata: opts?.customMetadata ?? {},
        size: Buffer.byteLength(text, 'utf8'),
        uploaded: new Date(),
      });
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
    async list({ prefix = '', limit = 1000 } = {}) {
      const matched = [];
      for (const [key, text] of objects.entries()) {
        if (!key.startsWith(prefix)) continue;
        const meta = metadata.get(key) ?? { customMetadata: {}, size: Buffer.byteLength(text, 'utf8'), uploaded: new Date() };
        matched.push({
          key,
          size: meta.size,
          uploaded: meta.uploaded,
          customMetadata: meta.customMetadata,
        });
        if (matched.length >= limit) break;
      }
      return { objects: matched, truncated: false };
    },
    async delete(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) {
        objects.delete(k);
        metadata.delete(k);
      }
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
        'Access-Control-Request-Method': 'PATCH',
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

test('Ink sync (/v1/ink): capabilities, PUT/GET/LIST/DELETE, user isolation and validation', async () => {
  const handler = createProgressHandler();
  const { env, tokenA, tokenB, ctx } = await createEnv('https://study.example.com');
  const origin = 'https://study.example.com';

  // Progress capabilities advertise inkSync: true
  const progRes = await handler(
    new Request('https://sync.example.com/v1/progress', {
      headers: { Origin: origin, Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  const progData = await progRes.json();
  assert.equal(progData.capabilities.inkSync, true);
  assert.equal(progData.capabilities.maxInkBytes, MAX_INK_BYTES);

  // CORS preflight allows DELETE on /v1/ink/:id
  const preflight = await handler(
    new Request('https://sync.example.com/v1/ink/019165-ex-2.1', {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'DELETE',
        'Access-Control-Request-Headers': 'Authorization',
      },
    }),
    env,
    ctx,
  );
  assert.equal(preflight.status, 200);
  assert.match(preflight.headers.get('access-control-allow-methods') || '', /DELETE/);

  // Reject path traversal / invalid question IDs
  const badIdRes = await handler(
    new Request('https://sync.example.com/v1/ink/..%2Fsecret', {
      method: 'GET',
      headers: { Origin: origin, Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  assert.equal(badIdRes.status, 400);

  // 404 before upload
  const missingRes = await handler(
    new Request('https://sync.example.com/v1/ink/019165-ex-2.1', {
      method: 'GET',
      headers: { Origin: origin, Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  assert.equal(missingRes.status, 404);

  // Upload valid ink for learner A
  const inkDoc = {
    format: INK_FORMAT,
    questionId: '019165-ex-2.1',
    width: 720,
    height: 300,
    updatedAt: 1735465200000,
    strokes: [
      {
        size: 4.5,
        hasPressure: true,
        points: [
          [10, 20, 0.45],
          [18.5, 24.2, 0.62],
        ],
      },
    ],
  };

  const putRes = await handler(
    new Request('https://sync.example.com/v1/ink/019165-ex-2.1', {
      method: 'PUT',
      headers: {
        Origin: origin,
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(inkDoc),
    }),
    env,
    ctx,
  );
  assert.equal(putRes.status, 200);
  const putJson = await putRes.json();
  assert.equal(putJson.ok, true);
  assert.equal(putJson.questionId, '019165-ex-2.1');
  assert.equal(putJson.updatedAt, inkDoc.updatedAt);

  // Learner A reads back exact document
  const getA = await handler(
    new Request('https://sync.example.com/v1/ink/019165-ex-2.1', {
      headers: { Origin: origin, Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  assert.equal(getA.status, 200);
  assert.deepEqual(await getA.json(), inkDoc);

  // Learner B is isolated and sees 404 & empty list
  const getB = await handler(
    new Request('https://sync.example.com/v1/ink/019165-ex-2.1', {
      headers: { Origin: origin, Authorization: `Bearer ${tokenB}` },
    }),
    env,
    ctx,
  );
  assert.equal(getB.status, 404);

  const listB = await handler(
    new Request('https://sync.example.com/v1/ink', {
      headers: { Origin: origin, Authorization: `Bearer ${tokenB}` },
    }),
    env,
    ctx,
  );
  assert.deepEqual((await listB.json()).items, []);

  // Learner A list returns summary with strokeCount & updatedAt
  const listA = await handler(
    new Request('https://sync.example.com/v1/ink', {
      headers: { Origin: origin, Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  assert.equal(listA.status, 200);
  const listAData = await listA.json();
  assert.equal(listAData.items.length, 1);
  assert.equal(listAData.items[0].questionId, '019165-ex-2.1');
  assert.equal(listAData.items[0].updatedAt, inkDoc.updatedAt);
  assert.equal(listAData.items[0].strokeCount, 1);

  // Reject mismatched questionId inside body
  const mismatchRes = await handler(
    new Request('https://sync.example.com/v1/ink/other-q', {
      method: 'PUT',
      headers: {
        Origin: origin,
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(inkDoc),
    }),
    env,
    ctx,
  );
  assert.equal(mismatchRes.status, 400);

  // Delete removes ink cleanly
  const delRes = await handler(
    new Request('https://sync.example.com/v1/ink/019165-ex-2.1', {
      method: 'DELETE',
      headers: { Origin: origin, Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  assert.equal(delRes.status, 200);

  const afterDel = await handler(
    new Request('https://sync.example.com/v1/ink/019165-ex-2.1', {
      headers: { Origin: origin, Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  assert.equal(afterDel.status, 404);
});

test('CF Worker & dist/sync.mjs: DELETE /v1/progress clears snapshot, history, and R2 objects with CAS', async () => {
  const handler = createProgressHandler();
  const { env, tokenA, tokenB, ctx } = await createEnv('https://study.example.com');

  const fetcher = (url, init = {}) => {
    const headers = new Headers(init.headers || {});
    headers.set('Origin', 'https://study.example.com');
    return handler(new Request(url, { ...init, headers }), env, ctx);
  };

  const clientA = createSyncClient(fetcher);
  const clientB = createSyncClient(fetcher);
  await clientA.connect('https://sync.example.com', tokenA);
  await clientB.connect('https://sync.example.com', tokenB);
  assert.equal(clientA.clearSupported, true);

  await clientA.upload(samplePayload({ favorites: ['q-1'] }));
  await clientA.upload(samplePayload({ favorites: ['q-2'] }));
  await clientB.upload(samplePayload({ favorites: ['q-b'] }));
  await ctx.flush();
  // User A has 1 snapshot + 1 history = 2 R2 objects; User B has 1 snapshot = 1 R2 object
  assert.equal(env.PROGRESS_BUCKET.objects.size, 3);

  // Stale If-Match returns 409 and does not delete anything
  const staleDel = await handler(
    new Request('https://sync.example.com/v1/progress', {
      method: 'DELETE',
      headers: {
        Origin: 'https://study.example.com',
        Authorization: `Bearer ${tokenA}`,
        'If-Match': '1',
      },
    }),
    env,
    ctx,
  );
  assert.equal(staleDel.status, 409);
  assert.equal(env.PROGRESS_BUCKET.objects.size, 3);

  // Missing If-Match returns 428
  const missingMatchDel = await handler(
    new Request('https://sync.example.com/v1/progress', {
      method: 'DELETE',
      headers: {
        Origin: 'https://study.example.com',
        Authorization: `Bearer ${tokenA}`,
      },
    }),
    env,
    ctx,
  );
  assert.equal(missingMatchDel.status, 428);

  // Valid clear via sync client resets version to 0, removes A's snapshot + history + R2 objects + ink, preserves B
  const inkDocA = {
    format: 'zhixing.ink.v1',
    questionId: 'q-ink-a',
    width: 720,
    height: 300,
    updatedAt: 1700000001000,
    strokes: [{ points: [[1, 2, 0.5]], size: 2.5, hasPressure: false }],
  };
  const inkDocB = { ...inkDocA, questionId: 'q-ink-b' };
  const putInkA = await handler(
    new Request('https://sync.example.com/v1/ink/q-ink-a', {
      method: 'PUT',
      headers: { Origin: 'https://study.example.com', Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(inkDocA),
    }),
    env,
    ctx,
  );
  assert.equal(putInkA.status, 200);
  const putInkB = await handler(
    new Request('https://sync.example.com/v1/ink/q-ink-b', {
      method: 'PUT',
      headers: { Origin: 'https://study.example.com', Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(inkDocB),
    }),
    env,
    ctx,
  );
  assert.equal(putInkB.status, 200);
  assert.equal(env.PROGRESS_BUCKET.objects.size, 5);

  const cleared = await clientA.clear();
  await ctx.flush();
  assert.equal(cleared.version, 0);
  assert.equal(cleared.clearedInk, 1);
  assert.equal(clientA.version, 0);
  // Only User B's 1 snapshot + 1 ink remain
  assert.equal(env.PROGRESS_BUCKET.objects.size, 2);

  const inkListA = await handler(
    new Request('https://sync.example.com/v1/ink', {
      headers: { Origin: 'https://study.example.com', Authorization: `Bearer ${tokenA}` },
    }),
    env,
    ctx,
  );
  assert.equal((await inkListA.json()).items.length, 0);

  // Bulk DELETE /v1/ink clears B's ink without touching B's progress snapshot
  const bulkDelB = await handler(
    new Request('https://sync.example.com/v1/ink', {
      method: 'DELETE',
      headers: { Origin: 'https://study.example.com', Authorization: `Bearer ${tokenB}` },
    }),
    env,
    ctx,
  );
  assert.equal(bulkDelB.status, 200);
  assert.equal((await bulkDelB.json()).deleted, 1);
  assert.equal(env.PROGRESS_BUCKET.objects.size, 1);

  const afterRead = await clientA.read();
  assert.equal(afterRead.version, 0);
  assert.equal(afterRead.payload, null);

  // Token remains valid for subsequent uploads after clearing
  const reuploaded = await clientA.upload(samplePayload({ favorites: ['q-fresh'] }));
  assert.equal(reuploaded.version, 1);

  // User B data remains untouched
  const bRead = await clientB.read();
  assert.equal(bRead.version, 1);
  assert.deepEqual(bRead.payload.state.favorites, ['q-b']);
});
