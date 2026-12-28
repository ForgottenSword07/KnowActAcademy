import { useEffect } from 'preact/hooks';
import { formatBytes } from '@/domain/bank';
import { offlineSupported } from '@/infra/offline-client';
import { Button, Card, Chip, LinearProgress, PageHeader } from '@/design-system/components';
import { flushSave, getOfflineManager, useAppState } from '@/state/store';

export default function OfflinePage() {
  const { offline } = useAppState();
  const manager = getOfflineManager();

  useEffect(() => {
    void manager.ensure();
  }, []);

  const downloadedIds = new Set(offline.packages.map(p => p.id));
  const chapters = (offline.manifest?.chapters ?? []).filter(ch => !ch.parentId && ch.questions > 0);

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="离线题库"
        subtitle="按章节显式下载资源包，兼容 Service Worker `zhixing.offline.v1`"
        actions={
          <>
            <Button variant="outlined" size="sm" disabled={offline.busy} onClick={() => void manager.action('check')}>
              检查更新
            </Button>
            <Button variant="outlined" size="sm" disabled={offline.busy} onClick={() => void manager.action('clean')}>
              清理旧缓存
            </Button>
          </>
        }
      />

      {!offlineSupported() && (
        <Card tone="high">
          <p class="text-[14px] text-on-surface">
            当前环境不支持 Service Worker / Cache Storage（需 HTTPS 或 localhost）。
          </p>
        </Card>
      )}

      {offline.error && (
        <div role="alert" class="rounded-2xl bg-error-container px-4 py-3 text-[14px] text-on-error-container">
          {offline.error}
        </div>
      )}

      {offline.message && (
        <div role="status" class="rounded-2xl bg-success-container px-4 py-3 text-[14px] text-on-success-container">
          {offline.message}
        </div>
      )}

      {offline.progress && (
        <Card tone="low" class="space-y-2">
          <div class="flex justify-between text-[13px]">
            <span>正在下载离线资源…</span>
            <span class="tabular-nums">
              {formatBytes(offline.progress.done)} / {formatBytes(offline.progress.total)}
            </span>
          </div>
          <LinearProgress value={offline.progress.done} max={Math.max(1, offline.progress.total)} label="下载进度" />
        </Card>
      )}

      {offline.update && (
        <Card tone="low" class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-[15px] font-semibold">发现新版本离线清单</h2>
            <p class="text-[13px] text-on-surface-variant">更新后将自动刷新以使用最新静态资源。</p>
          </div>
          <Button
            variant="filled"
            disabled={offline.busy}
            onClick={() => void manager.action('update', undefined, () => flushSave())}
          >
            立即更新
          </Button>
        </Card>
      )}

      <Card>
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-[16px] font-semibold">章节离线包</h2>
          <Chip>{offline.packages.length} 个已下载</Chip>
        </div>

        {!offline.manifest ? (
          <p class="py-6 text-center text-[14px] text-on-surface-variant">
            {offline.attempted ? '离线清单暂不可用（需先通过 build_static.py 构建站点）。' : '正在检查离线服务…'}
          </p>
        ) : (
          <div class="divide-y divide-outline-variant/50">
            {chapters.map(ch => {
              const saved = downloadedIds.has(ch.id);
              return (
                <div key={ch.id} class="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div class="min-w-0">
                    <div class="truncate text-[14px] font-medium text-on-surface">
                      {ch.subjectName} · {ch.name}
                    </div>
                    <div class="text-[12px] text-on-surface-variant">
                      {ch.questions} 题 · {formatBytes(ch.bytes)}
                    </div>
                  </div>
                  {saved ? (
                    <div class="flex items-center gap-2">
                      <Chip tone="success">已下载</Chip>
                      <Button
                        variant="outlined"
                        size="sm"
                        disabled={offline.busy}
                        onClick={() => void manager.action('remove', ch.id)}
                      >
                        移除
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="tonal"
                      size="sm"
                      disabled={offline.busy}
                      onClick={() => void manager.action('download', ch.id)}
                    >
                      下载
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
