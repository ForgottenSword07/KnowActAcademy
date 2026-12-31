import { useEffect, useMemo, useState } from 'preact/hooks';
import { formatCetPage } from '@legacy/cet-format.mjs';
import { resolveAssetURL } from '@/infra/app-base';
import { fetchJSON } from '@/infra/resources';
import { Button, Card, Chip, CircularProgress, PageHeader, SegmentedButton } from '@/design-system/components';
import './cet-reader.css';

interface CetEntry {
  name: string;
  level: 'cet4' | 'cet6' | string;
  date?: string;
  category: string;
  source?: string;
  text?: string;
  audio?: string;
}

interface CetPageData {
  page?: number;
  text: string;
  method?: string;
}

function safeFormatCetPage(text: string, isFirst: boolean): string | null {
  if (!text || !text.trim()) return null;
  try {
    const html = formatCetPage(text, { first: isFirst });
    return html && html.trim() ? html : null;
  } catch {
    return null;
  }
}

export default function CetPage() {
  const [catalog, setCatalog] = useState<CetEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [level, setLevel] = useState<'all' | 'cet4' | 'cet6'>('all');
  const [category, setCategory] = useState('');
  const [keyword, setKeyword] = useState('');
  const [activeEntry, setActiveEntry] = useState<CetEntry | null>(null);
  const [pages, setPages] = useState<CetPageData[]>([]);
  const [readingLoading, setReadingLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'formatted' | 'raw'>('formatted');

  const formattedPages = useMemo(
    () => pages.map((page, i) => safeFormatCetPage(page.text, i === 0)),
    [pages],
  );
  const hasFormatted = useMemo(() => formattedPages.some(Boolean), [formattedPages]);

  useEffect(() => {
    fetchJSON<CetEntry[]>(resolveAssetURL('./cet-content/catalog.json'), { timeout: 20000 })
      .then(data => setCatalog(Array.isArray(data) ? data : []))
      .catch((err: any) => setError(err?.message || '无法加载四六级资源目录'))
      .finally(() => setLoading(false));
  }, []);

  const categories = useMemo(
    () => [...new Set(catalog.filter(e => level === 'all' || e.level === level).map(e => e.category))],
    [catalog, level],
  );

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return catalog.filter(entry => {
      if (level !== 'all' && entry.level !== level) return false;
      if (category && entry.category !== category) return false;
      if (q && !`${entry.name} ${entry.date || ''} ${entry.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog, level, category, keyword]);

  const openEntry = async (entry: CetEntry) => {
    setActiveEntry(entry);
    setPages([]);
    setViewMode('formatted');
    if (entry.text) {
      setReadingLoading(true);
      try {
        const res = await fetchJSON<CetPageData[]>(resolveAssetURL(entry.text), { timeout: 20000 });
        setPages(Array.isArray(res) ? res : []);
      } catch {
        setPages([{ text: '无法加载正文内容，请重试或查看来源链接。' }]);
      } finally {
        setReadingLoading(false);
      }
    }
  };

  if (activeEntry) {
    return (
      <div class="space-y-5 md-enter">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <Button variant="outlined" size="sm" icon="arrowLeft" onClick={() => setActiveEntry(null)}>
            返回资源列表
          </Button>
          {activeEntry.source && (
            <a
              href={activeEntry.source}
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center rounded-full border border-outline-variant bg-surface-lowest px-3.5 py-1.5 text-[12px] font-medium text-primary hover:bg-surface-container"
            >
              原始来源 ↗
            </a>
          )}
        </div>

        <PageHeader
          title={activeEntry.name}
          subtitle={`${activeEntry.level === 'cet4' ? '四级 CET-4' : '六级 CET-6'} · ${activeEntry.category}${activeEntry.date ? ` · ${activeEntry.date}` : ''}`}
        />

        {activeEntry.audio && (
          <Card tone="low" class="space-y-2">
            <div class="text-[13px] font-medium text-on-surface-variant">听力音频</div>
            <audio
              controls
              preload="metadata"
              src={resolveAssetURL(activeEntry.audio)}
              class="w-full"
            >
              当前浏览器不支持音频播放。
            </audio>
          </Card>
        )}

        {activeEntry.text && (
          <Card padding="lg" class="cet-reader-surface space-y-5">
            {!readingLoading && pages.length > 0 && hasFormatted && (
              <div class="flex flex-wrap items-center justify-end gap-2 pb-3 border-b border-outline-variant/50">
                <SegmentedButton<'formatted' | 'raw'>
                  ariaLabel="阅读排版模式"
                  value={viewMode}
                  onChange={setViewMode}
                  options={[
                    { value: 'formatted', label: '格式化阅读' },
                    { value: 'raw', label: '原文纯文本' },
                  ]}
                />
              </div>
            )}

            {readingLoading ? (
              <div class="flex flex-col items-center justify-center gap-3 py-8 text-[14px] text-on-surface-variant">
                <CircularProgress size={24} label="正在加载文档内容" />
                <span>正在加载文档内容…</span>
              </div>
            ) : (
              pages.map((page, i) => {
                const label = `${pages.length > 1 ? `第 ${page.page ?? i + 1} 页` : '正文'}${page.method === 'ocr' ? ' · OCR 转写' : ''}`;
                const html = viewMode === 'formatted' ? formattedPages[i] : null;
                return (
                  <section key={i} class="cet-page">
                    {(pages.length > 1 || page.method === 'ocr') && (
                      <p class="cet-page-label">{label}</p>
                    )}
                    {html ? (
                      <div class="cet-prose" dangerouslySetInnerHTML={{ __html: html }} />
                    ) : (
                      <pre class="whitespace-pre-wrap break-words font-sans text-[14px] leading-relaxed text-on-surface">
                        {page.text}
                      </pre>
                    )}
                  </section>
                );
              })
            )}
          </Card>
        )}
      </div>
    );
  }

  return (
    <div class="space-y-6 md-enter">
      <PageHeader title="英语四六级" />

      <Card tone="low" class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <SegmentedButton<'all' | 'cet4' | 'cet6'>
            ariaLabel="等级筛选"
            value={level}
            onChange={next => {
              setLevel(next);
              setCategory('');
            }}
            options={[
              { value: 'all', label: '全部' },
              { value: 'cet4', label: '四级 CET-4' },
              { value: 'cet6', label: '六级 CET-6' },
            ]}
          />
          <input
            type="search"
            value={keyword}
            onInput={e => setKeyword((e.target as HTMLInputElement).value)}
            placeholder="搜索年份或试卷名…"
            class="h-9 w-52 rounded-full border border-outline-variant bg-surface-lowest px-4 text-[13px] text-on-surface outline-none focus:border-primary"
          />
        </div>

        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategory('')}
            class={`md-press rounded-full px-3 py-1 text-[12px] font-medium cursor-pointer ${
              !category
                ? 'bg-secondary-container text-on-secondary-container'
                : 'bg-surface-lowest border border-outline-variant/60 text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            全部分类
          </button>
          {categories.map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              class={`md-press rounded-full px-3 py-1 text-[12px] font-medium cursor-pointer ${
                category === cat
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'bg-surface-lowest border border-outline-variant/60 text-on-surface-variant hover:bg-surface-container'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </Card>

      {loading ? (
        <Card>
          <div class="flex flex-col items-center justify-center gap-3 py-10 text-[14px] text-on-surface-variant">
            <CircularProgress size={26} label="正在加载四六级目录" />
            <span>正在加载四六级目录…</span>
          </div>
        </Card>
      ) : error ? (
        <Card>
          <p class="text-[14px] text-error">{error}</p>
        </Card>
      ) : (
        <div class="space-y-3">
          <div class="text-[12px] text-on-surface-variant px-1">
            匹配 {filtered.length} 份{filtered.length > 60 ? '（展示前 60 份，可用搜索精确筛选）' : ''}
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            {filtered.slice(0, 60).map(entry => (
              <button
                key={entry.source || entry.name}
                type="button"
                onClick={() => void openEntry(entry)}
                class="md-press flex items-center justify-between gap-3 rounded-2xl border border-outline-variant/60 bg-surface-lowest px-4 py-3.5 text-left hover:bg-surface-container cursor-pointer"
              >
                <div class="min-w-0 space-y-1">
                  <div class="truncate text-[14px] font-medium text-on-surface">{entry.name}</div>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <Chip tone={entry.level === 'cet4' ? 'primary' : 'neutral'}>
                      {entry.level === 'cet4' ? 'CET-4' : 'CET-6'}
                    </Chip>
                    <Chip>{entry.category}</Chip>
                    {entry.audio && <Chip tone="warning">音频</Chip>}
                  </div>
                </div>
                <span class="shrink-0 text-[13px] font-medium text-primary">打开</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
