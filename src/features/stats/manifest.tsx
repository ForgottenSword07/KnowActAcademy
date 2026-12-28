import type { FeatureModule } from '@/registry/types';

export const statsFeature: FeatureModule = {
  id: 'stats',
  route: '/stats',
  title: '学习统计',
  nav: { group: 'review', icon: 'chart' },
  requiresBank: false,
  load: () => import('./StatsPage'),
};
