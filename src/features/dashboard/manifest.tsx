import type { FeatureModule } from '@/registry/types';
import {
  chapterTextbookId,
  hasMultipleTextbooks,
  resolveSubjectTextbooks,
  subjectSymbol,
  topLevelChapters,
} from '@/domain/bank';
import { buildPracticePath } from '@/domain/practice';

export const dashboardFeature: FeatureModule = {
  id: 'dashboard',
  route: '/',
  title: '学习概览',
  nav: { group: 'study', icon: 'home', mobileTab: 'dashboard', mobileLabel: '概览' },
  requiresBank: false,
  load: () => import('./DashboardPage'),
  search: (query, appState) => {
    const items = [];
    for (const subject of appState.bank?.subjects ?? []) {
      const symbol = subjectSymbol(subject);
      if (!query || subject.name.toLowerCase().includes(query) || subject.id.toLowerCase().includes(query)) {
        items.push({
          id: `subject:${subject.id}`,
          title: `${symbol} ${subject.name}`,
          subtitle: `查看 ${subject.name} 章节`,
          href: `#/?subject=${encodeURIComponent(subject.id)}`,
          icon: 'layers' as const,
        });
      }
      if (query) {
        const multiTb = hasMultipleTextbooks(subject);
        const tbMap = new Map(resolveSubjectTextbooks(subject).map(tb => [tb.id, tb.shortName || tb.name]));
        for (const ch of topLevelChapters(subject)) {
          if (ch.name.toLowerCase().includes(query)) {
            const tbId = chapterTextbookId(ch);
            const tbLabel = multiTb ? tbMap.get(tbId) : '';
            items.push({
              id: `chapter:${subject.id}:${ch.id}`,
              title: ch.name,
              subtitle: `${subject.name}${tbLabel ? ` · ${tbLabel}` : ''} · 开始练习`,
              href: buildPracticePath({
                subjectId: subject.id,
                textbookId: tbId,
                focusedChapterId: ch.id,
              }),
              icon: 'play' as const,
            });
          }
        }
      }
    }
    return items;
  },
};
