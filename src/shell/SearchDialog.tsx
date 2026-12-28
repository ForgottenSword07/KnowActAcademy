import { useMemo, useState } from 'preact/hooks';
import { Dialog } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { FEATURES } from '@/registry';
import type { SearchItem } from '@/registry/types';
import type { AppState } from '@/state/store';

export function SearchDialog({
  open,
  onClose,
  appState,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  appState: AppState;
  onNavigate: (href: string) => void;
}) {
  const [query, setQuery] = useState('');

  const results = useMemo<SearchItem[]>(() => {
    const q = query.trim().toLowerCase();
    const items: SearchItem[] = [];
    for (const feature of FEATURES) {
      if (feature.search) {
        items.push(...feature.search(q, appState));
      } else if (!q || feature.title.toLowerCase().includes(q) || feature.id.toLowerCase().includes(q)) {
        items.push({
          id: `feature:${feature.id}`,
          title: feature.title,
          subtitle: `前往 ${feature.route}`,
          href: `#${feature.route}`,
          icon: feature.nav?.icon ?? 'layers',
        });
      }
    }
    return items.slice(0, 24);
  }, [query, appState.bank, appState.ready]);

  return (
    <Dialog open={open} title="快速搜索" onClose={onClose}>
      <label class="flex items-center gap-2.5 rounded-full border border-outline-variant bg-surface-lowest px-4 py-2.5">
        <Icon name="search" size={18} class="text-on-surface-variant" />
        <input
          type="search"
          autoFocus
          value={query}
          onInput={e => setQuery((e.target as HTMLInputElement).value)}
          placeholder="搜索功能、科目或章节…"
          class="w-full bg-transparent text-[14px] text-on-surface outline-none placeholder:text-on-surface-variant/70"
        />
      </label>

      <div class="mt-4 max-h-[55vh] overflow-y-auto space-y-1">
        {results.length === 0 ? (
          <p class="py-6 text-center text-[14px] text-on-surface-variant">未找到匹配的页面或章节</p>
        ) : (
          results.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.href);
                onClose();
                setQuery('');
              }}
              class="md-press flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-surface-container cursor-pointer"
            >
              <span class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary-container text-on-secondary-container">
                <Icon name={item.icon} size={18} />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-[14px] font-medium text-on-surface">{item.title}</span>
                {item.subtitle && (
                  <span class="block truncate text-[12px] text-on-surface-variant">{item.subtitle}</span>
                )}
              </span>
              {item.badge && (
                <span class="rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] text-on-surface-variant">
                  {item.badge}
                </span>
              )}
            </button>
          ))
        )}
      </div>
    </Dialog>
  );
}
