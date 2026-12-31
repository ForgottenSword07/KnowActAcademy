import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  DEFAULT_TEXTBOOK_ID,
  chapterTextbookId,
  formatBytes,
  resolveActiveTextbookId,
  resolveSubjectTextbooks,
  subjectSymbol,
  type ChapterMeta,
  type SubjectMeta,
} from '@/domain/bank';
import { getSchoolLabel } from '@/domain/schools';
import { offlineSupported, type OfflineManifest } from '@/infra/offline-client';
import { Button, Card, Chip, FilterChip, LinearProgress, PageHeader, Tabs } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { flushSave, getOfflineManager, useAppState } from '@/state/store';

type OfflineChapter = OfflineManifest['chapters'][number];
type DownloadFilter = 'all' | 'downloaded' | 'undownloaded';

interface OfflineTextbookGroup {
  id: string;
  name: string;
  school?: string;
  chapters: OfflineChapter[];
  downloadedCount: number;
  totalBytes: number;
  downloadedBytes: number;
}

interface OfflineSubjectGroup {
  id: string;
  name: string;
  symbol: string;
  textbooks: OfflineTextbookGroup[];
  chapterCount: number;
  downloadedCount: number;
}

export default function OfflinePage() {
  const { offline, bank, state, activeSubjectId } = useAppState();
  const manager = getOfflineManager();

  useEffect(() => {
    void manager.ensure();
  }, []);

  const downloadedIds = useMemo(() => new Set(offline.packages.map(p => p.id)), [offline.packages]);
  const totalDownloadedBytes = useMemo(
    () => offline.packages.reduce((sum, p) => sum + (Number.isFinite(p.bytes) ? p.bytes : 0), 0),
    [offline.packages],
  );

  const subjectGroups = useMemo<OfflineSubjectGroup[]>(() => {
    const rawChapters = (offline.manifest?.chapters ?? []).filter(ch => !ch.parentId && ch.questions > 0);
    if (!rawChapters.length) return [];

    const bankSubjects = (bank?.subjects ?? []) as SubjectMeta[];
    const bankSubjectMap = new Map<string, SubjectMeta>();
    const bankChapterMap = new Map<string, ChapterMeta>();
    for (const s of bankSubjects) {
      bankSubjectMap.set(s.id, s);
      for (const ch of s.chapters ?? []) {
        bankChapterMap.set(`${s.id}:${ch.id}`, ch);
      }
    }

    const bySubject = new Map<string, { name: string; chapters: OfflineChapter[] }>();
    for (const ch of rawChapters) {
      const bucket = bySubject.get(ch.subjectId);
      if (bucket) {
        bucket.chapters.push(ch);
      } else {
        bySubject.set(ch.subjectId, { name: ch.subjectName || ch.subjectId, chapters: [ch] });
      }
    }

    const orderedSubjectIds = [
      ...bankSubjects.map(s => s.id).filter(id => bySubject.has(id)),
      ...[...bySubject.keys()].filter(id => !bankSubjectMap.has(id)),
    ];

    return orderedSubjectIds.map(subjectId => {
      const bankSubj = bankSubjectMap.get(subjectId);
      const entry = bySubject.get(subjectId)!;
      const resolvedTbs = bankSubj ? resolveSubjectTextbooks(bankSubj) : [];
      const tbMetaMap = new Map(resolvedTbs.map(tb => [tb.id, tb]));

      const byTextbook = new Map<string, { name: string; school?: string; chapters: OfflineChapter[] }>();
      for (const ch of entry.chapters) {
        const bankCh = bankChapterMap.get(ch.id);
        const tbId = (ch.textbookId && ch.textbookId.trim()) || (bankCh ? chapterTextbookId(bankCh) : DEFAULT_TEXTBOOK_ID);
        const tbMeta = tbMetaMap.get(tbId);
        const tbName = tbMeta?.name || ch.textbookName || (tbId === DEFAULT_TEXTBOOK_ID ? '默认教材' : tbId);
        const bucket = byTextbook.get(tbId);
        if (bucket) {
          bucket.chapters.push(ch);
        } else {
          byTextbook.set(tbId, { name: tbName, school: tbMeta?.school, chapters: [ch] });
        }
      }

      const orderedTbIds = [
        ...resolvedTbs.map(tb => tb.id).filter(id => byTextbook.has(id)),
        ...[...byTextbook.keys()].filter(id => !tbMetaMap.has(id)),
      ];

      const textbooks: OfflineTextbookGroup[] = orderedTbIds.map(tbId => {
        const tb = byTextbook.get(tbId)!;
        let downloadedCount = 0;
        let totalBytes = 0;
        let downloadedBytes = 0;
        for (const ch of tb.chapters) {
          totalBytes += ch.bytes;
          if (downloadedIds.has(ch.id)) {
            downloadedCount += 1;
            downloadedBytes += ch.bytes;
          }
        }
        return {
          id: tbId,
          name: tb.name,
          school: tb.school,
          chapters: tb.chapters,
          downloadedCount,
          totalBytes,
          downloadedBytes,
        };
      });

      const chapterCount = textbooks.reduce((sum, tb) => sum + tb.chapters.length, 0);
      const downloadedCount = textbooks.reduce((sum, tb) => sum + tb.downloadedCount, 0);

      return {
        id: subjectId,
        name: bankSubj?.name || entry.name,
        symbol: subjectSymbol(bankSubj ?? { id: subjectId, name: entry.name }),
        textbooks,
        chapterCount,
        downloadedCount,
      };
    });
  }, [offline.manifest, bank?.subjects, downloadedIds]);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [selectedTextbookBySubject, setSelectedTextbookBySubject] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<DownloadFilter>('all');
  const [search, setSearch] = useState<string>('');

  const activeSubject = useMemo(() => {
    if (!subjectGroups.length) return null;
    if (selectedSubjectId) {
      const found = subjectGroups.find(s => s.id === selectedSubjectId);
      if (found) return found;
    }
    if (activeSubjectId) {
      const preferred = subjectGroups.find(s => s.id === activeSubjectId);
      if (preferred) return preferred;
    }
    return subjectGroups[0];
  }, [subjectGroups, selectedSubjectId, activeSubjectId]);

  const activeTextbook = useMemo(() => {
    if (!activeSubject) return null;
    const picked = selectedTextbookBySubject[activeSubject.id];
    if (picked) {
      const found = activeSubject.textbooks.find(tb => tb.id === picked);
      if (found) return found;
    }
    const bankSubj = (bank?.subjects as SubjectMeta[] | undefined)?.find(s => s.id === activeSubject.id);
    if (bankSubj) {
      const preferredTbId = resolveActiveTextbookId(
        bankSubj,
        state.studySettings?.textbooks,
        state.studySettings?.school,
      );
      const found = activeSubject.textbooks.find(tb => tb.id === preferredTbId);
      if (found) return found;
    }
    return activeSubject.textbooks[0] ?? null;
  }, [activeSubject, selectedTextbookBySubject, bank?.subjects, state.studySettings?.textbooks, state.studySettings?.school]);

  const multiTextbook = (activeSubject?.textbooks.length ?? 0) > 1;
  const activeChapters = activeTextbook?.chapters ?? [];
  const undownloadedInTextbook = useMemo(
    () => activeChapters.filter(ch => !downloadedIds.has(ch.id)),
    [activeChapters, downloadedIds],
  );
  const undownloadedBytes = useMemo(
    () => undownloadedInTextbook.reduce((sum, ch) => sum + ch.bytes, 0),
    [undownloadedInTextbook],
  );

  const visibleChapters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeChapters.filter(ch => {
      const saved = downloadedIds.has(ch.id);
      if (statusFilter === 'downloaded' && !saved) return false;
      if (statusFilter === 'undownloaded' && saved) return false;
      if (q && !ch.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activeChapters, downloadedIds, statusFilter, search]);

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="离线题库"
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

      <Card class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-[16px] font-semibold">章节离线包</h2>
          <Chip tone={offline.packages.length > 0 ? 'primary' : 'neutral'}>
            {offline.packages.length > 0
              ? `已下载 ${offline.packages.length} 章 · ${formatBytes(totalDownloadedBytes)}`
              : '0 个已下载'}
          </Chip>
        </div>

        {!offline.manifest ? (
          <p class="py-6 text-center text-[14px] text-on-surface-variant">
            {offline.attempted ? '离线清单暂不可用（需先通过 build_static.py 构建站点）。' : '正在检查离线服务…'}
          </p>
        ) : !activeSubject || !activeTextbook ? (
          <p class="py-6 text-center text-[14px] text-on-surface-variant">当前离线清单暂无可下载章节。</p>
        ) : (
          <div class="space-y-4">
            {/* Subject (Primary Tabs) & Textbook (Secondary Tabs) */}
            <div class="flex flex-col">
              <Tabs
                variant="primary"
                ariaLabel="选择科目"
                value={activeSubject.id}
                items={subjectGroups.map(s => {
                  const active = s.id === activeSubject.id;
                  return {
                    value: s.id,
                    label: s.name,
                    count: s.downloadedCount > 0 ? `${s.downloadedCount}/${s.chapterCount}` : s.chapterCount,
                    leading: (
                      <span
                        aria-hidden="true"
                        class={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors ${
                          active ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {s.symbol}
                      </span>
                    ),
                  };
                })}
                onChange={nextSubjectId => {
                  setSelectedSubjectId(nextSubjectId);
                  setSearch('');
                }}
              />

              {multiTextbook && (
                <Tabs
                  variant="secondary"
                  ariaLabel="选择教材"
                  value={activeTextbook.id}
                  items={activeSubject.textbooks.map(tb => ({
                    value: tb.id,
                    label: tb.name,
                    count: tb.downloadedCount > 0 ? `${tb.downloadedCount}/${tb.chapters.length}` : tb.chapters.length,
                    trailing: tb.school ? (
                      <span class="rounded bg-surface-container px-1.5 py-0.5 text-[10.5px] font-normal leading-none text-on-surface-variant">
                        {getSchoolLabel(tb.school)}
                      </span>
                    ) : undefined,
                  }))}
                  onChange={nextTbId => {
                    setSelectedTextbookBySubject(prev => ({ ...prev, [activeSubject.id]: nextTbId }));
                    setSearch('');
                  }}
                />
              )}
            </div>

            {/* Textbook Summary & Batch Download */}
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-low px-3.5 py-2.5">
              <div class="min-w-0">
                <div class="text-[13.5px] font-medium text-on-surface">
                  {activeSubject.name}
                  {multiTextbook ? ` · ${activeTextbook.name}` : ''}
                </div>
                <div class="text-[12px] text-on-surface-variant tabular-nums">
                  已下载 {activeTextbook.downloadedCount} / {activeTextbook.chapters.length} 章 · 总计{' '}
                  {formatBytes(activeTextbook.totalBytes)}
                </div>
              </div>
              {undownloadedInTextbook.length > 0 ? (
                <Button
                  variant="tonal"
                  size="sm"
                  icon="download"
                  disabled={offline.busy}
                  onClick={() =>
                    void manager.action(
                      'download',
                      undownloadedInTextbook.map(ch => ch.id),
                    )
                  }
                >
                  下载全部未下（{undownloadedInTextbook.length} 章 · {formatBytes(undownloadedBytes)}）
                </Button>
              ) : (
                <Chip tone="success">本教材已全部离线</Chip>
              )}
            </div>

            {/* Filter & Chapter Search */}
            <div class="flex flex-wrap items-center justify-between gap-2.5">
              <div class="flex flex-wrap gap-1.5" role="group" aria-label="按下载状态筛选">
                <FilterChip
                  selected={statusFilter === 'all'}
                  count={activeChapters.length}
                  onClick={() => setStatusFilter('all')}
                >
                  全部
                </FilterChip>
                <FilterChip
                  selected={statusFilter === 'downloaded'}
                  count={activeTextbook.downloadedCount}
                  onClick={() => setStatusFilter('downloaded')}
                >
                  已下载
                </FilterChip>
                <FilterChip
                  selected={statusFilter === 'undownloaded'}
                  count={undownloadedInTextbook.length}
                  onClick={() => setStatusFilter('undownloaded')}
                >
                  未下载
                </FilterChip>
              </div>

              <div class="relative w-full sm:w-60">
                <Icon
                  name="search"
                  size={16}
                  class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
                />
                <input
                  type="search"
                  value={search}
                  aria-label="搜索章节"
                  placeholder="搜索章节名称…"
                  onInput={e => setSearch((e.target as HTMLInputElement).value)}
                  class="h-8 w-full rounded-full border border-outline-variant bg-surface-lowest pl-8 pr-3 text-[12.5px] text-on-surface outline-none placeholder:text-on-surface-variant/70 focus:border-primary"
                />
              </div>
            </div>

            {/* Chapter Rows */}
            {visibleChapters.length === 0 ? (
              <div class="py-8 text-center text-[13.5px] text-on-surface-variant">
                <p>没有匹配的章节。</p>
                {(statusFilter !== 'all' || search.trim()) && (
                  <Button
                    variant="text"
                    size="sm"
                    class="mt-2"
                    onClick={() => {
                      setStatusFilter('all');
                      setSearch('');
                    }}
                  >
                    重置筛选
                  </Button>
                )}
              </div>
            ) : (
              <div class="divide-y divide-outline-variant/50">
                {visibleChapters.map(ch => {
                  const saved = downloadedIds.has(ch.id);
                  return (
                    <div key={ch.id} class="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div class="min-w-0 flex-1">
                        <div class="text-[14px] font-medium text-on-surface leading-snug break-words">{ch.name}</div>
                        <div class="text-[12px] text-on-surface-variant tabular-nums">
                          {ch.questions.toLocaleString()} 题 · {formatBytes(ch.bytes)}
                        </div>
                      </div>
                      {saved ? (
                        <div class="flex shrink-0 items-center gap-2">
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
          </div>
        )}
      </Card>
    </div>
  );
}
