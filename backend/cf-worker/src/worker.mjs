/**
 * Cloudflare Worker progress sync backend (Scheme A: D1 metadata/CAS + private R2 payloads).
 *
 * Wire-compatible with `backend/app.py` and `dist/sync.mjs` (`zhixing.progress.v1`):
 *   - GET     /v1/health
 *   - GET     /v1/progress
 *   - PUT     /v1/progress        (If-Match CAS, optional Content-Encoding: gzip)
 *   - OPTIONS /v1/progress        (strict CORS allowlist)
 *   - GET     /v1/ink             (list cloud ink metadata per learner)
 *   - GET     /v1/ink/:questionId (fetch single question ink JSON)
 *   - PUT     /v1/ink/:questionId (upload single question ink JSON, <= 2 MiB)
 *   - DELETE  /v1/ink/:questionId (delete single question ink JSON)
 */

export const FORMAT = 'zhixing.progress.v1';
export const INK_FORMAT = 'zhixing.ink.v1';
export const MAX_BODY_BYTES = 10 * 1024 * 1024;
export const MAX_INK_BYTES = 2 * 1024 * 1024;
export const DEFAULT_MAX_PROGRESS_BYTES = 15 * 1024 * 1024;
export const HARD_MAX_PROGRESS_BYTES = 50 * 1024 * 1024;
export const HISTORY_LIMIT = 10;

const ALLOWED_PREFLIGHT_HEADERS = new Set([
  'authorization',
  'content-type',
  'if-match',
  'content-encoding',
]);

const TOKEN_HEADER_RE = /^Bearer ([A-Za-z0-9_-]{43})$/;
const VERSION_RE = /^(0|[1-9]\d{0,14})$/;
const BANK_REVISION_RE = /^pdf-[a-f0-9]+$/;
const INK_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;

const LOCAL_HTTP_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function parseAllowedOrigins(raw) {
  const list = Array.isArray(raw)
    ? raw
    : String(raw ?? '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

  const origins = new Set();
  for (const origin of list) {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error('允许来源须为 HTTPS 域名（本地调试可用 HTTP），不带路径或结尾斜线');
    }
    const normalized = `${parsed.protocol}//${parsed.host}`;
    const validScheme =
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' && LOCAL_HTTP_HOSTS.has(parsed.hostname));
    if (
      !validScheme ||
      !parsed.host ||
      origin !== normalized ||
      parsed.username ||
      parsed.password
    ) {
      throw new Error('允许来源须为 HTTPS 域名（本地调试可用 HTTP），不带路径或结尾斜线');
    }
    origins.add(origin);
  }
  return origins;
}

export function resolveMaxProgressBytes(raw) {
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed > 0) {
    return Math.min(parsed, HARD_MAX_PROGRESS_BYTES);
  }
  return DEFAULT_MAX_PROGRESS_BYTES;
}

export async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export function validPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  if (payload.format !== FORMAT) return false;
  if (!BANK_REVISION_RE.test(String(payload.bankRevision ?? ''))) return false;
  const state = payload.state;
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
  for (const key of ['attempts', 'favorites', 'exams', 'knowledgeRead', 'knowledgeFavorites']) {
    if (!Array.isArray(state[key])) return false;
  }
  if (!state.mistakes || typeof state.mistakes !== 'object' || Array.isArray(state.mistakes)) {
    return false;
  }
  return state.theme === 'light' || state.theme === 'dark' || state.theme === 'system';
}

export function validInkId(id) {
  return typeof id === 'string' && INK_ID_RE.test(id) && !id.includes('..');
}

export function validInkPayload(payload, expectedQuestionId) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  if (payload.format !== INK_FORMAT) return false;
  if (payload.questionId !== expectedQuestionId) return false;
  if (!Number.isFinite(payload.width) || payload.width <= 0 || payload.width > 20000) return false;
  if (!Number.isFinite(payload.height) || payload.height <= 0 || payload.height > 20000) return false;
  if (!Number.isSafeInteger(payload.updatedAt) || payload.updatedAt < 0) return false;
  if (!Array.isArray(payload.strokes) || payload.strokes.length > 5000) return false;
  for (const stroke of payload.strokes) {
    if (!stroke || typeof stroke !== 'object' || Array.isArray(stroke)) return false;
    if (!Number.isFinite(stroke.size) || stroke.size <= 0 || stroke.size > 100) return false;
    if (typeof stroke.hasPressure !== 'boolean') return false;
    if (!Array.isArray(stroke.points) || stroke.points.length > 50000) return false;
    for (const pt of stroke.points) {
      if (
        !Array.isArray(pt) ||
        pt.length !== 3 ||
        !Number.isFinite(pt[0]) ||
        !Number.isFinite(pt[1]) ||
        !Number.isFinite(pt[2])
      ) {
        return false;
      }
    }
  }
  return true;
}

function baseHeaders(origin, allowedOrigins) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  });
  if (origin && allowedOrigins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  }
  return headers;
}

function jsonResponse(status, value, headers) {
  return new Response(JSON.stringify(value), { status, headers });
}

class PayloadError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readStreamBounded(stream, maxBytes, tooLargeMessage) {
  if (!stream) return new Uint8Array(0);
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      total += chunk.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          /* ignore cancel errors */
        }
        throw new PayloadError(413, tooLargeMessage);
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function decompressGzipBounded(compressedBytes, maxBytes) {
  if (typeof DecompressionStream !== 'function') {
    throw new PayloadError(415, '服务器暂不支持 gzip 解压');
  }
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(compressedBytes);
      controller.close();
    },
  });
  let decompressedStream;
  try {
    decompressedStream = source.pipeThrough(new DecompressionStream('gzip'));
  } catch {
    throw new PayloadError(400, '学习数据格式错误');
  }
  try {
    return await readStreamBounded(
      decompressedStream,
      maxBytes,
      `解压后的学习数据超过 ${Math.round(maxBytes / (1024 * 1024))} MiB`,
    );
  } catch (err) {
    if (err instanceof PayloadError) throw err;
    throw new PayloadError(400, '学习数据格式错误');
  }
}

async function parseRequestPayload(request, maxProgressBytes) {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declared = Number(contentLengthHeader);
    if (!Number.isInteger(declared) || declared <= 0 || declared > MAX_BODY_BYTES) {
      throw new PayloadError(413, '学习数据大小须在 1 字节至 10 MiB 之间');
    }
  }

  const rawBody = await readStreamBounded(
    request.body,
    MAX_BODY_BYTES,
    '学习数据大小须在 1 字节至 10 MiB 之间',
  );
  if (rawBody.byteLength === 0) {
    throw new PayloadError(413, '学习数据大小须在 1 字节至 10 MiB 之间');
  }

  const encoding = (request.headers.get('content-encoding') || 'identity').trim().toLowerCase();
  let decodedBytes;
  if (encoding === 'gzip') {
    decodedBytes = await decompressGzipBounded(rawBody, maxProgressBytes);
  } else if (encoding === 'identity' || encoding === '') {
    if (rawBody.byteLength > maxProgressBytes) {
      throw new PayloadError(
        413,
        `学习数据超过 ${Math.round(maxProgressBytes / (1024 * 1024))} MiB`,
      );
    }
    decodedBytes = rawBody;
  } else {
    throw new PayloadError(415, '不支持的数据压缩格式');
  }

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(decodedBytes);
  } catch {
    throw new PayloadError(400, '学习数据格式错误');
  }

  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new PayloadError(400, '学习数据格式错误');
  }

  if (!validPayload(payload)) {
    throw new PayloadError(400, '学习数据格式错误');
  }

  return JSON.stringify(payload);
}

async function parseInkRequestPayload(request, expectedQuestionId) {
  const rawBody = await readStreamBounded(
    request.body,
    MAX_INK_BYTES,
    '单题手写笔迹超过 2 MiB 上限',
  );
  if (rawBody.byteLength === 0) {
    throw new PayloadError(400, '手写笔迹数据为空');
  }

  const encoding = (request.headers.get('content-encoding') || 'identity').trim().toLowerCase();
  let decodedBytes;
  if (encoding === 'gzip') {
    decodedBytes = await decompressGzipBounded(rawBody, MAX_INK_BYTES);
  } else if (encoding === 'identity' || encoding === '') {
    decodedBytes = rawBody;
  } else {
    throw new PayloadError(415, '不支持的数据压缩格式');
  }

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(decodedBytes);
  } catch {
    throw new PayloadError(400, '手写笔迹格式错误');
  }

  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new PayloadError(400, '手写笔迹格式错误');
  }

  if (!validInkPayload(payload, expectedQuestionId)) {
    throw new PayloadError(400, '手写笔迹格式错误');
  }

  const canonical = {
    format: INK_FORMAT,
    questionId: payload.questionId,
    width: payload.width,
    height: payload.height,
    updatedAt: payload.updatedAt,
    strokes: payload.strokes,
  };
  return { payload: canonical, encoded: JSON.stringify(canonical) };
}

function scheduleBackground(ctx, promise) {
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(promise.catch(() => {}));
  } else {
    promise.catch(() => {});
  }
}

async function deleteR2Keys(bucket, keys) {
  const list = keys.filter(Boolean);
  if (!list.length || typeof bucket.delete !== 'function') return;
  for (let i = 0; i < list.length; i += 1000) {
    const batch = list.slice(i, i + 1000);
    await bucket.delete(batch.length === 1 ? batch[0] : batch);
  }
}

async function deleteR2Prefix(bucket, prefix) {
  if (typeof bucket.list !== 'function') return 0;
  let totalDeleted = 0;
  let cursor;
  do {
    const listed = await bucket.list({ prefix, limit: 1000, cursor });
    const keys = (listed.objects ?? []).map(obj => obj.key).filter(Boolean);
    if (keys.length > 0) {
      await deleteR2Keys(bucket, keys);
      totalDeleted += keys.length;
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return totalDeleted;
}

export function createProgressHandler() {
  return async function handleRequest(request, env, ctx) {
    let allowedOrigins;
    try {
      allowedOrigins = parseAllowedOrigins(env?.ZHIXING_ORIGINS);
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    const maxProgressBytes = resolveMaxProgressBytes(env?.MAX_PROGRESS_BYTES);
    const origin = request.headers.get('origin') || '';
    const headers = baseHeaders(origin, allowedOrigins);

    if (origin && !allowedOrigins.has(origin)) {
      return jsonResponse(403, { error: '当前网站来源未获允许' }, headers);
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    const isInkList = path === '/v1/ink';
    const isInkItem = path.startsWith('/v1/ink/') && path.length > '/v1/ink/'.length;
    const isInkRoute = isInkList || isInkItem;

    if (path !== '/v1/health' && path !== '/v1/progress' && !isInkRoute) {
      return jsonResponse(404, { error: '接口不存在' }, headers);
    }

    if (method === 'OPTIONS') {
      const reqMethod = (request.headers.get('access-control-request-method') || '').toUpperCase();
      const reqHeaders = (request.headers.get('access-control-request-headers') || '')
        .split(',')
        .map(h => h.trim().toLowerCase())
        .filter(Boolean);
      const allowedMethods = ['GET', 'PUT', 'DELETE'];
      if (
        !origin ||
        !allowedMethods.includes(reqMethod) ||
        reqHeaders.some(h => !ALLOWED_PREFLIGHT_HEADERS.has(h))
      ) {
        return jsonResponse(403, { error: '跨域请求未获允许' }, headers);
      }
      headers.set('Access-Control-Allow-Methods', `${allowedMethods.join(', ')}, OPTIONS`);
      headers.set(
        'Access-Control-Allow-Headers',
        'Authorization, Content-Type, If-Match, Content-Encoding',
      );
      headers.set('Access-Control-Max-Age', '600');
      return jsonResponse(200, { ok: true }, headers);
    }

    if (path === '/v1/health') {
      if (method !== 'GET') {
        return jsonResponse(405, { error: '方法不支持' }, headers);
      }
      return jsonResponse(200, { ok: true, service: 'zhixing-progress' }, headers);
    }

    const auth = request.headers.get('authorization') || '';
    const tokenMatch = TOKEN_HEADER_RE.exec(auth);
    if (!tokenMatch) {
      return jsonResponse(401, { error: '同步密钥无效或已撤销' }, headers);
    }

    const db = env?.DB;
    const bucket = env?.PROGRESS_BUCKET;
    if (!db || !bucket) {
      return jsonResponse(503, { error: '存储暂不可用，请稍后重试' }, headers);
    }

    const tokenHash = await sha256Hex(tokenMatch[1]);

    try {
      const learner = await db
        .prepare('SELECT 1 AS ok FROM learners WHERE token_hash = ?')
        .bind(tokenHash)
        .first();
      if (!learner) {
        return jsonResponse(401, { error: '同步密钥无效或已撤销' }, headers);
      }

      if (isInkRoute) {
        const inkPrefix = `ink/${tokenHash}/`;
        if (isInkList) {
          if (method === 'DELETE') {
            const deleted = await deleteR2Prefix(bucket, inkPrefix);
            return jsonResponse(200, { ok: true, deleted }, headers);
          }
          if (method !== 'GET') {
            return jsonResponse(405, { error: '方法不支持' }, headers);
          }
          const items = [];
          let cursor;
          do {
            const listed = await bucket.list({
              prefix: inkPrefix,
              limit: 1000,
              cursor,
              include: ['customMetadata'],
            });
            for (const obj of listed.objects ?? []) {
              const suffix = obj.key.startsWith(inkPrefix) ? obj.key.slice(inkPrefix.length) : '';
              const inferredId = suffix.endsWith('.json') ? suffix.slice(0, -5) : suffix;
              const meta = obj.customMetadata ?? {};
              const questionId = meta.questionId || inferredId;
              if (!validInkId(questionId)) continue;
              const updatedAt = Number(meta.updatedAt) || (obj.uploaded ? new Date(obj.uploaded).getTime() : 0);
              const strokeCount = Number(meta.strokeCount) || 0;
              items.push({
                questionId,
                updatedAt,
                sizeBytes: Number(obj.size ?? 0),
                strokeCount,
              });
            }
            cursor = listed.truncated ? listed.cursor : undefined;
          } while (cursor && items.length < 5000);

          return jsonResponse(200, { format: INK_FORMAT, items }, headers);
        }

        let questionId;
        try {
          questionId = decodeURIComponent(path.slice('/v1/ink/'.length));
        } catch {
          return jsonResponse(400, { error: '题目 ID 无效' }, headers);
        }
        if (!validInkId(questionId)) {
          return jsonResponse(400, { error: '题目 ID 无效' }, headers);
        }

        const inkKey = `${inkPrefix}${questionId}.json`;

        if (method === 'GET') {
          const object = await bucket.get(inkKey);
          if (!object) {
            return jsonResponse(404, { error: '云端暂无该题笔迹' }, headers);
          }
          const rawJson = await object.text();
          return new Response(rawJson, { status: 200, headers });
        }

        if (method === 'DELETE') {
          await deleteR2Keys(bucket, [inkKey]);
          return jsonResponse(200, { ok: true, questionId }, headers);
        }

        if (method !== 'PUT') {
          return jsonResponse(405, { error: '方法不支持' }, headers);
        }

        const contentType = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (contentType !== 'application/json') {
          return jsonResponse(415, { error: '需要 JSON 数据' }, headers);
        }

        let parsedInk;
        try {
          parsedInk = await parseInkRequestPayload(request, questionId);
        } catch (err) {
          if (err instanceof PayloadError) {
            return jsonResponse(err.status, { error: err.message }, headers);
          }
          return jsonResponse(400, { error: '手写笔迹格式错误' }, headers);
        }

        const sizeBytes = new TextEncoder().encode(parsedInk.encoded).byteLength;
        await bucket.put(inkKey, parsedInk.encoded, {
          httpMetadata: { contentType: 'application/json; charset=utf-8' },
          customMetadata: {
            questionId,
            updatedAt: String(parsedInk.payload.updatedAt),
            strokeCount: String(parsedInk.payload.strokes.length),
          },
        });
        return jsonResponse(
          200,
          { ok: true, questionId, updatedAt: parsedInk.payload.updatedAt, sizeBytes },
          headers,
        );
      }

      if (method === 'GET') {
        const capabilities = {
          gzipUpload: typeof DecompressionStream === 'function',
          maxProgressBytes,
          clearProgress: true,
          inkSync: true,
          maxInkBytes: MAX_INK_BYTES,
        };
        const row = await db
          .prepare('SELECT version, r2_key, updated_at FROM snapshots WHERE token_hash = ?')
          .bind(tokenHash)
          .first();

        if (!row) {
          return jsonResponse(
            200,
            { version: 0, payload: null, updatedAt: null, capabilities },
            headers,
          );
        }

        const object = await bucket.get(row.r2_key);
        if (!object) {
          return jsonResponse(503, { error: '存储快照缺失，请稍后重试或联系管理员' }, headers);
        }

        // Fast-path: splice pre-validated canonical JSON directly without parse+stringify.
        const rawPayloadJson = await object.text();
        const body = `{"version":${Number(row.version)},"payload":${rawPayloadJson},"updatedAt":${Number(row.updated_at)},"capabilities":${JSON.stringify(capabilities)}}`;
        return new Response(body, { status: 200, headers });
      }

      if (method === 'DELETE') {
        const expectedHeader = request.headers.get('if-match') || '';
        if (!VERSION_RE.test(expectedHeader)) {
          return jsonResponse(428, { error: '缺少同步版本，请重新连接' }, headers);
        }
        const expected = Number(expectedHeader);
        const inkPrefix = `ink/${tokenHash}/`;
        if (expected === 0) {
          const existing = await db
            .prepare('SELECT version FROM snapshots WHERE token_hash = ?')
            .bind(tokenHash)
            .first();
          if (existing) {
            return jsonResponse(
              409,
              {
                error: '服务器已有更新，请重新连接后再确认清除',
                version: Number(existing.version),
              },
              headers,
            );
          }
          const clearedInk = await deleteR2Prefix(bucket, inkPrefix);
          return jsonResponse(200, { version: 0, cleared: true, clearedInk, updatedAt: null }, headers);
        }

        const batchRes = await db.batch([
          db
            .prepare('DELETE FROM snapshots WHERE token_hash = ? AND version = ? RETURNING r2_key')
            .bind(tokenHash, expected),
          db
            .prepare(
              'DELETE FROM history WHERE token_hash = ? AND NOT EXISTS (SELECT 1 FROM snapshots WHERE token_hash = ?) RETURNING r2_key',
            )
            .bind(tokenHash, tokenHash),
        ]);

        const deletedSnapshotKeys = Array.isArray(batchRes?.[0]?.results)
          ? batchRes[0].results.map(r => r.r2_key).filter(Boolean)
          : [];
        if (deletedSnapshotKeys.length === 0) {
          const latest = await db
            .prepare('SELECT version FROM snapshots WHERE token_hash = ?')
            .bind(tokenHash)
            .first();
          return jsonResponse(
            409,
            {
              error: '服务器已有更新，请重新连接后再确认清除',
              version: latest ? Number(latest.version) : 0,
            },
            headers,
          );
        }

        const deletedHistoryKeys = Array.isArray(batchRes?.[1]?.results)
          ? batchRes[1].results.map(r => r.r2_key).filter(Boolean)
          : [];
        const allDeletedKeys = [...deletedSnapshotKeys, ...deletedHistoryKeys];
        if (allDeletedKeys.length > 0) {
          scheduleBackground(ctx, deleteR2Keys(bucket, allDeletedKeys));
        }
        const clearedInk = await deleteR2Prefix(bucket, inkPrefix);
        return jsonResponse(200, { version: 0, cleared: true, clearedInk, updatedAt: null }, headers);
      }

      if (method !== 'PUT') {
        return jsonResponse(405, { error: '方法不支持' }, headers);
      }

      const contentType = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (contentType !== 'application/json') {
        return jsonResponse(415, { error: '需要 JSON 数据' }, headers);
      }

      const expectedHeader = request.headers.get('if-match') || '';
      if (!VERSION_RE.test(expectedHeader)) {
        return jsonResponse(428, { error: '缺少同步版本，请重新连接' }, headers);
      }
      const expected = Number(expectedHeader);

      let encoded;
      try {
        encoded = await parseRequestPayload(request, maxProgressBytes);
      } catch (err) {
        if (err instanceof PayloadError) {
          return jsonResponse(err.status, { error: err.message }, headers);
        }
        return jsonResponse(400, { error: '学习数据格式错误' }, headers);
      }

      const nextVersion = expected + 1;
      const now = Date.now();
      const sizeBytes = new TextEncoder().encode(encoded).byteLength;
      const objectKey = `snapshots/${tokenHash}/v${nextVersion}-${crypto.randomUUID()}.json`;

      await bucket.put(objectKey, encoded, {
        httpMetadata: { contentType: 'application/json; charset=utf-8' },
      });

      let committed = false;
      let prunedKeys = [];

      try {
        if (expected === 0) {
          const insertRes = await db
            .prepare(
              'INSERT INTO snapshots (token_hash, version, r2_key, size_bytes, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(token_hash) DO NOTHING',
            )
            .bind(tokenHash, nextVersion, objectKey, sizeBytes, now)
            .run();
          committed = (insertRes?.meta?.changes ?? 0) === 1;
        } else {
          const batchRes = await db.batch([
            db
              .prepare(
                'INSERT INTO history (token_hash, version, r2_key, size_bytes, updated_at) SELECT token_hash, version, r2_key, size_bytes, updated_at FROM snapshots WHERE token_hash = ? AND version = ?',
              )
              .bind(tokenHash, expected),
            db
              .prepare(
                'UPDATE snapshots SET version = ?, r2_key = ?, size_bytes = ?, updated_at = ? WHERE token_hash = ? AND version = ?',
              )
              .bind(nextVersion, objectKey, sizeBytes, now, tokenHash, expected),
            db
              .prepare(
                'DELETE FROM history WHERE token_hash = ? AND version < ? RETURNING r2_key',
              )
              .bind(tokenHash, nextVersion - HISTORY_LIMIT),
          ]);
          committed = (batchRes?.[1]?.meta?.changes ?? 0) === 1;
          if (committed && Array.isArray(batchRes?.[2]?.results)) {
            prunedKeys = batchRes[2].results.map(r => r.r2_key).filter(Boolean);
          }
        }
      } catch (dbErr) {
        scheduleBackground(ctx, deleteR2Keys(bucket, [objectKey]));
        throw dbErr;
      }

      if (!committed) {
        scheduleBackground(ctx, deleteR2Keys(bucket, [objectKey]));
        const latest = await db
          .prepare('SELECT version FROM snapshots WHERE token_hash = ?')
          .bind(tokenHash)
          .first();
        return jsonResponse(
          409,
          {
            error: '服务器已有更新，请重新连接后恢复或确认上传',
            version: latest ? Number(latest.version) : 0,
          },
          headers,
        );
      }

      if (prunedKeys.length > 0) {
        scheduleBackground(ctx, deleteR2Keys(bucket, prunedKeys));
      }

      return jsonResponse(200, { version: nextVersion, updatedAt: now }, headers);
    } catch {
      return jsonResponse(503, { error: '存储暂不可用，请稍后重试' }, headers);
    }
  };
}

const handler = createProgressHandler();

export default {
  fetch(request, env, ctx) {
    return handler(request, env, ctx);
  },
};
