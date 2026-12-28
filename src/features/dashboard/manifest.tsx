import type { FeatureModule } from '@/registry/types';
import { subjectSymbol, topLevelChapters } from '@/domain/bank';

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
        for (const ch of topLevelChapters(subject)) {
          if (ch.name.toLowerCase().includes(query)) {
            items.push({
              id: `chapter:${subject.id}:${ch.id}`,
              title: ch.name,
              subtitle: `${subject.name} · 开始练习`,
              href: `#/practice?subject=${encodeURIComponent(subject.id)}&chapter=${encodeURIComponent(ch.id)}`,
              icon: 'play' as const,
            });
          }
        }
      }
    }
    return items;
  },
};
