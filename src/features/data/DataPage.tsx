import { useEffect, useRef, useState } from 'preact/hooks';
import {
  MAX_BACKUP_BYTES,
  createBackup,
  emptyState,
  validateBackup,
} from '@/domain/bank';
import { storageName, storageVersion } from '@/infra/storage';
import { getApiBase } from '@/infra/app-base';
import { clearAllInk, countLocalInk } from '@/infra/ink-store';
import { syncAllInk } from '@/infra/ink-sync';
import { materializeBank } from '@/infra/question-content';
import {
  clearCloudProgress,
  connectSync,
  disconnectSync,
  getSavedSyncEndpoint,
  getSyncEndpointHost,
  matchesSyncEndpointConfirmation,
  refreshSync,
  restoreProgressFromSync,
  setRemoteInkCount,
  uploadProgressToSync,
  useSyncState,
} from '@/infra/sync';
import { Button, Card, Chip, Dialog, InfoDialogButton, PageHeader, SecretInput } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { flushSave, replaceBankAndState, showToast, useAppState } from '@/state/store';

function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DataPage() {
  const { bank, state } = useAppState();
  const sync = useSyncState();
  const [busy, setBusy] = useState(false);
  const [inkBusy, setInkBusy] = useState(false);
  const [localInkCount, setLocalInkCount] = useState(0);
  const [endpoint, setEndpoint] = useState(() => getSavedSyncEndpoint());
  const [secret, setSecret] = useState('');
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [clearStep, setClearStep] = useState<0 | 1 | 2>(0);
  const [cloudClearStep, setCloudClearStep] = useState<0 | 1 | 2>(0);
  const [cloudConfirmInput, setCloudConfirmInput] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const defaultApiBase = getApiBase();
  const isCustomBackend =
    sync.connected &&
    Boolean(sync.base) &&
    (!defaultApiBase || sync.base.toLowerCase() !== defaultApiBase.toLowerCase());
  const connectedHost = sync.connected ? getSyncEndpointHost(sync.base) : '';
  const cloudConfirmMatched =
    sync.connected && matchesSyncEndpointConfirmation(cloudConfirmInput, sync.base);

  useEffect(() => {
    void countLocalInk().then(setLocalInkCount);
  }, []);

  const attemptCount = state.attempts?.length ?? 0;
  const examCount = state.exams?.length ?? 0;
  const mistakeCount = Object.keys(state.mistakes ?? {}).length;
  const favoriteCount = (state.favorites?.length ?? 0) + (state.knowledgeFavorites?.length ?? 0);
  const readCount = state.knowledgeRead?.length ?? 0;
  const hasRecords =
    attemptCount > 0 ||
    examCount > 0 ||
    mistakeCount > 0 ||
    favoriteCount > 0 ||
    readCount > 0 ||
    localInkCount > 0;
  const hasCloudData = sync.hasRemotePayload || (sync.remoteInkCount ?? 0) > 0;

  const handleClearRecords = async () => {
    setBusy(true);
    try {
      await flushSave();
      const fresh = emptyState();
      const nextState = {
        ...fresh,
        theme: state.theme ?? fresh.theme,
        studySettings: state.studySettings ?? fresh.studySettings,
        dailyGoal: state.dailyGoal ?? fresh.dailyGoal,
      };
      replaceBankAndState(bank, nextState);
      await clearAllInk();
      setLocalInkCount(0);
      setClearStep(0);
      showToast('已清除本地学习记录与手写笔记');
    } catch (err: any) {
      showToast(`清除失败：${err?.message || '未知错误'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleClearCloudRecords = async () => {
    if (!cloudConfirmMatched || !sync.base) return;
    try {
      const res = await clearCloudProgress(sync.base);
      setCloudClearStep(0);
      setCloudConfirmInput('');
      setConfirmRestore(false);
      showToast(
        res.mode === 'delete'
          ? '已彻底清除云端学习记录、历史快照与手写笔记（本地记录未受影响）'
          : `已覆盖云端最新记录并清除云端手写笔记（版本 v${res.version}，旧版自建后端历史需在服务端清理）`,
      );
    } catch (err: any) {
      showToast(err?.message || '清除云端记录失败');
    }
  };

  const handleSyncConnect = async (e?: Event) => {
    e?.preventDefault();
    if (!endpoint.trim() || !secret.trim()) {
      showToast('请先填写同步服务器地址和个人同步密钥');
      return;
    }
    try {
      const result = await connectSync(endpoint, secret);
      setSecret('');
      setConfirmRestore(false);
      showToast(result.hasRemotePayload ? `已连接云端（版本 v${result.version}）` : '已连接云端（云端暂无记录）');
    } catch (err: any) {
      showToast(err?.message || '连接失败');
    }
  };

  const handleSyncUpload = async () => {
    try {
      const res = await uploadProgressToSync();
      setConfirmRestore(false);
      showToast(`已上传当前进度至云端（版本 v${res.version}）`);
    } catch (err: any) {
      showToast(err?.message || '上传失败');
    }
  };

  const handleSyncRefresh = async () => {
    try {
      const res = await refreshSync();
      setConfirmRestore(false);
      showToast(`已同步云端状态（版本 v${res.version ?? 0}）`);
    } catch (err: any) {
      showToast(err?.message || '刷新失败');
    }
  };

  const handleSyncRestore = async () => {
    try {
      await restoreProgressFromSync();
      setConfirmRestore(false);
      showToast('已从云端恢复学习进度并写入本地');
    } catch (err: any) {
      showToast(err?.message || '恢复失败');
    }
  };

  const handleSyncInk = async () => {
    setInkBusy(true);
    try {
      const report = await syncAllInk();
      const nextCount = await countLocalInk();
      setLocalInkCount(nextCount);
      setRemoteInkCount(report.total);
      if (report.uploaded === 0 && report.downloaded === 0) {
        showToast(report.total ? `手写笔迹已与云端一致（共 ${report.total} 题）` : '本地与云端均暂无手写笔迹');
      } else {
        showToast(`手写笔迹同步完成：上传 ${report.uploaded} 题，下载 ${report.downloaded} 题`);
      }
    } catch (err: any) {
      showToast(err?.message || '同步手写笔迹失败');
    } finally {
      setInkBusy(false);
    }
  };

  const exportProgress = async () => {
    setBusy(true);
    try {
      await flushSave();
      const backup = createBackup(bank, state, true);
      downloadJson(backup, `zhixing-progress-${new Date().toISOString().slice(0, 10)}.json`);
      showToast('已导出进度备份');
    } catch (err: any) {
      showToast(err?.message || '导出失败');
    } finally {
      setBusy(false);
    }
  };

  const exportFull = async () => {
    setBusy(true);
    try {
      await flushSave();
      const fullBank = await materializeBank(bank);
      const backup = createBackup(fullBank, state, false);
      downloadJson(backup, `zhixing-backup-${new Date().toISOString().slice(0, 10)}.json`);
      showToast('已导出完整备份');
    } catch (err: any) {
      showToast(err?.message || '导出失败');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (file: File) => {
    if (file.size > MAX_BACKUP_BYTES) {
      showToast('备份文件超过大小限制');
      return;
    }
    setBusy(true);
    try {
      const parsed = JSON.parse(await file.text());
      const validated = validateBackup(parsed, bank);
      replaceBankAndState(validated.bank, validated.state);
      showToast('备份导入成功，已写入本地存储');
    } catch (err: any) {
      showToast(`导入失败：${err?.message || '格式无效'}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div class="space-y-6 md-enter">
      <PageHeader title="数据与备份" />

      <Card tone="low" class="grid gap-4 sm:grid-cols-3">
        <div>
          <div class="text-[12px] text-on-surface-variant">题库版本</div>
          <div class="mt-1 font-mono text-[14px] font-semibold text-on-surface truncate">
            {bank.revision || '—'}
          </div>
        </div>
        <div>
          <div class="text-[12px] text-on-surface-variant">作答 / 历史考试记录</div>
          <div class="mt-1 text-[18px] font-semibold tabular-nums text-on-surface">
            {state.attempts?.length ?? 0} / {state.exams?.length ?? 0}
          </div>
        </div>
        <div>
          <div class="text-[12px] text-on-surface-variant">本地存储乐观锁版本</div>
          <div class="mt-1 flex items-center gap-2">
            <span class="text-[18px] font-semibold tabular-nums">{storageVersion()}</span>
            <Chip tone="success">已隔离</Chip>
          </div>
        </div>
      </Card>

      <Card class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <h2 class="text-[16px] font-semibold text-on-surface">云端进度同步</h2>
            <InfoDialogButton title="云端进度同步说明" size={16} class="!h-7 !w-7">
              <p>连接 Cloudflare Workers 或自建同步后端，在多设备间手动上传或恢复学习进度。同步密钥仅保留在当前页面内存中，不会写入本地存储。</p>
            </InfoDialogButton>
          </div>
          <Chip tone={sync.connected ? 'success' : 'neutral'}>
            {sync.connected ? `已连接 · v${sync.version ?? 0}` : '未连接'}
          </Chip>
        </div>

        {!sync.connected ? (
          <div class="space-y-3">
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="block space-y-1">
                <span class="text-[12px] font-medium text-on-surface-variant">同步服务器地址</span>
                <input
                  type="url"
                  autocomplete="off"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  data-bwignore="true"
                  placeholder="https://sync.example.com"
                  value={endpoint}
                  onInput={e => setEndpoint((e.target as HTMLInputElement).value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSyncConnect();
                    }
                  }}
                  class="w-full rounded-[var(--radius-sm)] border border-outline-variant bg-surface px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
              <label class="block space-y-1">
                <span class="text-[12px] font-medium text-on-surface-variant">个人同步密钥（43 位）</span>
                <SecretInput
                  masked={true}
                  placeholder="输入管理员签发的个人密钥"
                  value={secret}
                  onInput={setSecret}
                  onEnter={() => void handleSyncConnect()}
                  class="w-full rounded-[var(--radius-sm)] border border-outline-variant bg-surface px-3 py-2 font-mono text-[13px] text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>
            {sync.error && (
              <p class="text-[12px] text-error">{sync.error}</p>
            )}
            <Button
              variant="filled"
              icon="refresh"
              disabled={sync.busy || !endpoint.trim() || !secret.trim()}
              onClick={() => void handleSyncConnect()}
            >
              {sync.busy ? '连接中…' : '连接同步服务器'}
            </Button>
          </div>
        ) : (
          <div class="space-y-4">
            <div class="grid gap-3 rounded-[var(--radius-md)] bg-surface-container-low p-3 text-[12px] sm:grid-cols-3">
              <div>
                <div class="text-on-surface-variant">服务器</div>
                <div class="mt-0.5 font-mono text-on-surface truncate">{sync.base}</div>
              </div>
              <div>
                <div class="text-on-surface-variant">云端版本 / 记录</div>
                <div class="mt-0.5 font-medium text-on-surface tabular-nums">
                  {sync.hasRemotePayload
                    ? `v${sync.version} · ${sync.remoteAttempts ?? 0} 题 / ${sync.remoteExams ?? 0} 考`
                    : 'v0（云端尚无快照）'}
                </div>
              </div>
              <div>
                <div class="text-on-surface-variant">云端更新时间</div>
                <div class="mt-0.5 text-on-surface tabular-nums">
                  {sync.remoteUpdatedAt ? new Date(sync.remoteUpdatedAt).toLocaleString() : '—'}
                </div>
              </div>
            </div>

            {sync.error && (
              <p class="text-[12px] text-error">{sync.error}</p>
            )}

            <div class="flex flex-wrap gap-2.5">
              <Button variant="filled" icon="upload" disabled={sync.busy} onClick={() => void handleSyncUpload()}>
                上传当前进度
              </Button>
              {sync.hasRemotePayload && !confirmRestore && (
                <Button variant="tonal" icon="download" disabled={sync.busy} onClick={() => setConfirmRestore(true)}>
                  从云端恢复
                </Button>
              )}
              {confirmRestore && (
                <>
                  <Button variant="filled" tone="danger" icon="warning" disabled={sync.busy} onClick={() => void handleSyncRestore()}>
                    确认覆盖本地进度
                  </Button>
                  <Button variant="text" disabled={sync.busy} onClick={() => setConfirmRestore(false)}>
                    取消
                  </Button>
                </>
              )}
              <Button variant="outlined" icon="refresh" disabled={sync.busy || inkBusy} onClick={() => void handleSyncRefresh()}>
                刷新状态
              </Button>
              {sync.inkSyncSupported && (
                <Button variant="tonal" icon="edit" disabled={sync.busy || inkBusy} onClick={() => void handleSyncInk()}>
                  {inkBusy ? '同步笔迹中…' : `同步手写笔迹${localInkCount ? `（本地 ${localInkCount} 题）` : ''}`}
                </Button>
              )}
              <Button
                variant="text"
                disabled={sync.busy || inkBusy}
                onClick={() => {
                  setConfirmRestore(false);
                  setCloudClearStep(0);
                  setCloudConfirmInput('');
                  disconnectSync();
                  showToast('已断开云端同步连接');
                }}
              >
                断开连接
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card class="space-y-4">
        <div class="flex items-center gap-1.5">
          <h2 class="text-[16px] font-semibold text-on-surface">导出备份</h2>
          <InfoDialogButton title="导出备份说明" size={16} class="!h-7 !w-7">
            <p>进度备份仅包含作答记录与设置（体积小、恢复快）；完整备份包含题库快照，适合跨版本存档。</p>
          </InfoDialogButton>
        </div>
        <div class="flex flex-wrap gap-3">
          <Button variant="filled" icon="download" disabled={busy} onClick={() => void exportProgress()}>
            导出进度备份
          </Button>
          <Button variant="outlined" icon="download" disabled={busy} onClick={() => void exportFull()}>
            导出完整备份
          </Button>
        </div>
      </Card>

      <Card class="space-y-4">
        <div class="flex items-center gap-1.5">
          <h2 class="text-[16px] font-semibold text-on-surface">导入备份</h2>
          <InfoDialogButton title="兼容备份格式" size={16} class="!h-7 !w-7">
            <p>
              支持导入旧版 <code class="font-mono text-[12px]">local-neumathe.backup.v1</code>、
              <code class="font-mono text-[12px]">zhixing.backup.v2</code> 与{' '}
              <code class="font-mono text-[12px]">zhixing.progress-backup.v1</code> 文件。
            </p>
          </InfoDialogButton>
        </div>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={e => {
              const file = (e.target as HTMLInputElement).files?.[0];
              if (file) void handleImport(file);
            }}
          />
          <Button variant="tonal" icon="upload" disabled={busy} onClick={() => fileRef.current?.click()}>
            选择备份文件
          </Button>
        </div>
      </Card>

      <Card class="space-y-5 border-error/40">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-[16px] font-semibold text-error">清除学习记录</h2>
          <Chip tone="error">不可撤销</Chip>
        </div>

        <div class="space-y-3">
          <div class="flex items-center gap-1.5">
            <div class="text-[14px] font-medium text-on-surface">1. 清除本地记录</div>
            <InfoDialogButton title="清除本地记录说明" size={16} class="!h-7 !w-7">
              <p>清空本机浏览器中的作答记录、历史考试记录、错题本、收藏、手写笔记及资料阅读进度（保留主题与偏好设置）。此操作不会删除云端已保存的快照或笔迹，建议操作前先导出备份。</p>
            </InfoDialogButton>
          </div>
          <div>
            <Button
              variant="tonal"
              tone="danger"
              icon="trash"
              disabled={busy || sync.busy || !hasRecords}
              onClick={() => setClearStep(1)}
            >
              {hasRecords ? '清除本地学习记录' : '当前暂无本地可清除记录'}
            </Button>
          </div>
        </div>

        <div class="border-t border-outline-variant/60 pt-4 space-y-3">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-[14px] font-medium text-on-surface">2. 清除云端记录</span>
            <InfoDialogButton title="清除云端记录说明" size={16} class="!h-7 !w-7">
              <p>单独清空当前已连接同步服务器上的云端学习进度与云端手写笔记（不影响本机浏览器记录，也不会撤销个人同步密钥）。若使用自建后端，请务必核对实际连接的目标地址。</p>
            </InfoDialogButton>
            {isCustomBackend && <Chip tone="warning">自定义 / 自建后端</Chip>}
          </div>
          {sync.connected && (
            <div class="rounded-[var(--radius-sm)] bg-surface-container-low px-3 py-2 text-[12px] text-on-surface-variant">
              当前目标后端：<span class="font-mono text-on-surface break-all">{sync.base}</span>
              {hasCloudData && (
                <span class="ml-2">
                  （{sync.clearSupported ? '支持彻底清除含历史快照与云端笔迹' : '旧版后端：将覆盖为空白快照并清理云端笔迹'}）
                </span>
              )}
            </div>
          )}
          <div>
            <Button
              variant="tonal"
              tone="danger"
              icon="trash"
              disabled={busy || sync.busy || !sync.connected || !hasCloudData}
              onClick={() => {
                setCloudConfirmInput('');
                setCloudClearStep(1);
              }}
            >
              {!sync.connected
                ? '请先连接同步服务器'
                : hasCloudData
                  ? '清除云端学习记录'
                  : '云端暂无可清除记录'}
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <h2 class="text-[15px] font-semibold text-on-surface">存储键名（调试参考）</h2>
        <p class="mt-1 font-mono text-[12px] text-on-surface-variant break-all">{storageName}</p>
      </Card>

      <Dialog open={clearStep === 1} title="确认清除学习记录？" onClose={() => setClearStep(prev => (prev === 1 ? 0 : prev))}>
        <div class="space-y-4">
          <p class="text-[14px] text-on-surface-variant">
            即将清除当前浏览器中的全部本地学习数据，包括：
          </p>
          <div class="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] bg-surface-container-low p-3 text-[13px] tabular-nums">
            <div>作答记录：<strong class="text-on-surface">{attemptCount}</strong> 条</div>
            <div>历史考试记录：<strong class="text-on-surface">{examCount}</strong> 场</div>
            <div>错题记录：<strong class="text-on-surface">{mistakeCount}</strong> 道</div>
            <div>收藏 / 已读：<strong class="text-on-surface">{favoriteCount}</strong> / <strong class="text-on-surface">{readCount}</strong></div>
            <div class="col-span-2">手写笔记：<strong class="text-on-surface">{localInkCount}</strong> 题</div>
          </div>
          <p class="text-[12px] text-on-surface-variant">
            主题、字号、每日目标等偏好设置会保留；如果尚未备份，请先关闭此弹窗并导出进度备份。
          </p>
          <div class="flex justify-end gap-2 pt-1">
            <Button variant="text" onClick={() => setClearStep(0)}>
              取消
            </Button>
            <Button variant="tonal" tone="danger" icon="warning" onClick={() => setClearStep(2)}>
              继续清除
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog open={clearStep === 2} title="二次确认：永久清除记录" onClose={() => setClearStep(prev => (prev === 2 && !busy ? 0 : prev))}>
        <div class="space-y-4">
          <div class="flex items-start gap-2.5 rounded-[var(--radius-md)] bg-error-container p-3.5 text-[13px] text-on-error-container">
            <Icon name="warning" size={18} class="mt-0.5 shrink-0" />
            <div>
              <strong>此操作不可恢复。</strong>确认后将立即清空本机所有做题、考试、错题、收藏与阅读记录并写入本地存储。
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-1">
            <Button variant="outlined" disabled={busy} onClick={() => setClearStep(0)}>
              返回取消
            </Button>
            <Button
              variant="filled"
              tone="danger"
              icon="trash"
              disabled={busy}
              onClick={() => void handleClearRecords()}
            >
              {busy ? '清除中…' : '永久清除记录'}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={cloudClearStep === 1}
        title="确认清除云端学习记录？"
        onClose={() => setCloudClearStep(prev => (prev === 1 ? 0 : prev))}
      >
        <div class="space-y-4">
          <p class="text-[14px] text-on-surface-variant">
            即将清除以下同步服务器上的云端学习记录，请核对目标地址无误：
          </p>
          <div class="space-y-2 rounded-[var(--radius-md)] bg-surface-container-low p-3 text-[13px]">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-on-surface-variant">目标后端：</span>
              <span class="font-mono font-medium text-on-surface break-all">{sync.base}</span>
              {isCustomBackend && <Chip tone="warning">自定义 / 自建后端</Chip>}
            </div>
            <div class="tabular-nums text-on-surface-variant">
              云端状态：<strong class="text-on-surface">v{sync.version ?? 0}</strong> · 作答{' '}
              <strong class="text-on-surface">{sync.remoteAttempts ?? 0}</strong> 题 / 考试{' '}
              <strong class="text-on-surface">{sync.remoteExams ?? 0}</strong> 场
              {sync.inkSyncSupported && (
                <>
                  {' '}· 手写笔记 <strong class="text-on-surface">{sync.remoteInkCount ?? 0}</strong> 题
                </>
              )}
            </div>
            <div class="text-[12px] text-on-surface-variant">
              清除方式：
              {sync.clearSupported
                ? '调用 DELETE /v1/progress，彻底删除云端当前快照、历史快照与全部云端手写笔记并归零至 v0。'
                : '当前后端为旧版本（不支持原生 DELETE 接口），将上传空白进度覆盖云端最新快照，并清理云端手写笔记。'}
            </div>
          </div>
          <p class="text-[12px] text-on-surface-variant">
            此操作仅影响云端进度，不会删除本机浏览器的学习记录，也不会撤销当前同步密钥。
          </p>
          <div class="flex justify-end gap-2 pt-1">
            <Button variant="text" onClick={() => setCloudClearStep(0)}>
              取消
            </Button>
            <Button
              variant="tonal"
              tone="danger"
              icon="warning"
              onClick={() => {
                setCloudConfirmInput('');
                setCloudClearStep(2);
              }}
            >
              继续核对后端地址
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={cloudClearStep === 2}
        title="二次确认：输入后端地址核对"
        onClose={() => setCloudClearStep(prev => (prev === 2 && !sync.busy ? 0 : prev))}
      >
        <div class="space-y-4">
          <div class="flex items-start gap-2.5 rounded-[var(--radius-md)] bg-error-container p-3.5 text-[13px] text-on-error-container">
            <Icon name="warning" size={18} class="mt-0.5 shrink-0" />
            <div>
              <strong>此操作不可恢复。</strong>为防止误删错误服务器上的数据，请手动输入目标后端域名{' '}
              <code class="font-mono font-semibold">{connectedHost}</code> 或完整地址{' '}
              <code class="font-mono font-semibold break-all">{sync.base}</code> 进行核对。
            </div>
          </div>

          <label class="block space-y-1.5">
            <span class="text-[12px] font-medium text-on-surface-variant">
              请输入目标后端域名或完整链接
            </span>
            <input
              type="text"
              autocomplete="off"
              spellcheck={false}
              placeholder={connectedHost || sync.base}
              value={cloudConfirmInput}
              onInput={e => setCloudConfirmInput((e.target as HTMLInputElement).value)}
              class="w-full rounded-[var(--radius-sm)] border border-outline-variant bg-surface px-3 py-2 font-mono text-[13px] text-on-surface focus:border-error focus:outline-none"
            />
            {cloudConfirmInput.trim() && !cloudConfirmMatched && (
              <p class="text-[12px] text-error">输入与当前实际连接的后端地址不匹配，请重新核对。</p>
            )}
          </label>

          <div class="flex justify-end gap-2 pt-1">
            <Button variant="outlined" disabled={sync.busy} onClick={() => setCloudClearStep(0)}>
              返回取消
            </Button>
            <Button
              variant="filled"
              tone="danger"
              icon="trash"
              disabled={sync.busy || !cloudConfirmMatched}
              onClick={() => void handleClearCloudRecords()}
            >
              {sync.busy ? '清除中…' : '永久清除云端记录'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
