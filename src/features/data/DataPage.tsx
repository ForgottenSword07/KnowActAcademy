import { useRef, useState } from 'preact/hooks';
import {
  MAX_BACKUP_BYTES,
  createBackup,
  validateBackup,
} from '@/domain/bank';
import { storageName, storageVersion } from '@/infra/storage';
import { materializeBank } from '@/infra/question-content';
import { Button, Card, Chip, PageHeader } from '@/design-system/components';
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
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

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
      <PageHeader title="数据与备份" subtitle="100% 兼容原有 IndexedDB 结构与 `local-neumathe.backup.v1` / `zhixing.backup.v2` 备份协议" />

      <Card tone="low" class="grid gap-4 sm:grid-cols-3">
        <div>
          <div class="text-[12px] text-on-surface-variant">题库版本</div>
          <div class="mt-1 font-mono text-[14px] font-semibold text-on-surface truncate">
            {bank.revision || '—'}
          </div>
        </div>
        <div>
          <div class="text-[12px] text-on-surface-variant">作答 / 考试记录</div>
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
        <h2 class="text-[16px] font-semibold text-on-surface">导出备份</h2>
        <p class="text-[13px] text-on-surface-variant">
          进度备份仅包含作答记录与设置（体积小、恢复快）；完整备份包含题库快照，适合跨版本存档。
        </p>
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
        <h2 class="text-[16px] font-semibold text-on-surface">导入备份</h2>
        <p class="text-[13px] text-on-surface-variant">
          支持导入旧版 `local-neumathe.backup.v1`、`zhixing.backup.v2` 与 `zhixing.progress-backup.v1` 文件。
        </p>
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

      <Card>
        <h2 class="text-[15px] font-semibold text-on-surface">存储键名（调试参考）</h2>
        <p class="mt-1 font-mono text-[12px] text-on-surface-variant break-all">{storageName}</p>
      </Card>
    </div>
  );
}
