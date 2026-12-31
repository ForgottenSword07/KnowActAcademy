# 知行Hub进度同步后端（Cloudflare Workers + D1 + 私有 R2）

这是 [../app.py](../app.py) 的无服务器替代实现（方案 A）：使用 **Cloudflare Workers** 承载 API、**D1** 存储用户鉴权摘要与强一致乐观锁元数据、**独立私有 R2 桶** 存储学习进度 JSON 快照及最近 10 版历史。与 `dist/sync.mjs` 及新版前端「数据与备份 → 云端进度同步」完全协议兼容。

## 架构要点

- **零服务器运维**：复用现有 Cloudflare 账号，个人/小规模完全运行在免费额度内。
- **强一致防覆盖（CAS）**：写入前先将快照写入 R2 唯一对象键（`snapshots/<token_hash>/v<next>-<uuid>.json`），再在 D1 事务中原子校验 `WHERE version = <If-Match>`；并发冲突自动返回 `409 Conflict` 并异步回收孤立 R2 对象。
- **无 2 MB 行限制**：实际进度 JSON 存储在私有 R2，突破 D1 单行 2 MB 上限；`GET /v1/progress` 直接拼接预校验规范 JSON 返回，降低内存与 CPU 开销。
- **流式防 gzip 炸弹**：使用 Web Streams `DecompressionStream('gzip')` 边解压边计字节，超限即中止并返回 `413`。
- **手写笔迹独立增量同步（`/v1/ink`）**：笔迹数据与整包进度快照解耦，不写入 `zhixing.progress.v1` 和 `history` 表，按题以独立对象存入私有 R2，零 D1 表结构迁移。

## 手写笔迹增量同步（`/v1/ink` 拆分设计）

`/v1/progress` 采用整包全量替换 + 最近 10 版历史快照；若将每道题的手写笔迹（单题约 5–40 KB）直接塞入进度 JSON，会导致每次同步全量重传并迅速触及体积上限。因此手写数据在存储与同步链路中均独立拆分：

- **存储隔离**：
  - 浏览器本地使用独立 IndexedDB 库 `zhixing-ink:<rootPath>`（与主进度库 `zhixing-study:<rootPath>` 完全隔离）。
  - 云端复用现有 `learners` 鉴权与私有 R2 桶，按 `ink/<token_hash>/<questionId>.json` 分题存储，并写入 R2 `customMetadata`（`questionId`、`updatedAt`、`strokeCount`），无需新增 D1 表。
- **能力探测与向后兼容**：`GET /v1/progress` 在 `capabilities` 中返回 `inkSync: true` 与 `maxInkBytes: 2097152`；连接不支持该能力的旧后端时，前端自动降级为仅本地保存。
- **接口清单**（单题上限 `2 MiB`，支持 `Content-Encoding: gzip`，严格校验 `questionId` 禁止路径穿越）：
  - `GET /v1/ink`：列举当前用户的云端笔迹索引（`{ format: "zhixing.ink.v1", items: [{ questionId, updatedAt, sizeBytes, strokeCount }] }`）
  - `DELETE /v1/ink`：批量删除当前用户的全部云端手写笔迹（`DELETE /v1/progress` 清除云端记录时也会一并清理该前缀下的笔迹对象）
  - `GET /v1/ink/:questionId`：读取单题笔迹 JSON（无记录返回 `404`）
  - `PUT /v1/ink/:questionId`：上传单题 `zhixing.ink.v1` 笔迹（`Content-Type: application/json`）
  - `DELETE /v1/ink/:questionId`：删除单题云端笔迹
  - `OPTIONS /v1/ink*`：CORS 预检放行 `GET, PUT, DELETE, OPTIONS`
- **冲突策略**：前端本地优先渲染，切题时后台按需拉取、书写后防抖增量上传；在「数据与备份」执行一键全量同步时，按每题 `updatedAt` 较新者胜出进行双向合并。

## 快速部署步骤

以下命令均在 `backend/cf-worker/` 目录执行（需已登录 `wrangler login`）。

### 1. 创建 D1 数据库与私有 R2 桶

> [!IMPORTANT]
> 请新建独立的**私有 R2 桶**（不要绑定公开自定义域名，切勿与公开静态资源桶 `assets-study` 混用）。

```sh
wrangler d1 create zhixing-progress
wrangler r2 bucket create zhixing-progress
```

### 2. 配置 `wrangler.toml`

```sh
cp wrangler.toml.example wrangler.toml
```

编辑 `wrangler.toml`（已加入 `.gitignore`，不会误提交）：
- 填入上一步生成的 `database_id`；
- 将 `ZHIXING_ORIGINS` 改为实际前端站点域名（逗号分隔，仅 `https://域名`，不带路径或尾斜线），例如：
  `ZHIXING_ORIGINS = "https://study.forgottensword.top,https://knowact-academy.pages.dev"`。

### 3. 初始化表结构并部署 Worker

```sh
wrangler d1 execute zhixing-progress --remote --file=schema.sql
wrangler deploy
```

建议在 Cloudflare Dashboard → Workers → Settings → Domains & Routes 为该 Worker 绑定自定义域名（例如 `https://sync.forgottensword.top`），然后访问 `https://sync.forgottensword.top/v1/health` 确认返回：

```json
{"ok":true,"service":"zhixing-progress"}
```

### 4. 配置前端默认后端地址（可选）

在仓库根目录 [../../dist/config.json](../../dist/config.json) 中填入 `apiBase`：

```json
{
  "apiBase": "https://sync.forgottensword.top",
  "assetsBase": "https://assets-study.forgottensword.top"
}
```

留空时用户也可直接在网页「数据与备份 → 云端进度同步」中手动输入后端地址。

## 用户密钥管理

数据库只保存密钥的 SHA-256 摘要，不存明文密钥；密钥仅在创建时打印一次：

```sh
# 为学习者创建同步密钥
node manage-users.mjs create learner-one --remote

# 查看已创建的学习者与同步状态
node manage-users.mjs list --remote

# 撤销密钥并清理其 D1 记录与 R2 快照对象
node manage-users.mjs revoke learner-one --remote --bucket zhixing-progress
```

本地开发调试时，可把 `--remote` 改为 `--local` 配合 `wrangler dev` 使用。
