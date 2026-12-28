import type { FeatureModule } from '@/registry/types';

export const reviewFeature: FeatureModule = {
  id: 'review',
  route: '/review',
  title: '错题回顾',
  nav: {
    group: 'study',
    icon: 'history',
    badge: appState =>
      Object.values(appState.state?.mistakes ?? {}).filter((row: any) => row && !row.resolved).length || undefined,
  },
  requiresBank: true,
  load: () => import('./ReviewPage'),
};
