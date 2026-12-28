import type { FeatureModule } from '@/registry/types';

export const practiceFeature: FeatureModule = {
  id: 'practice',
  route: '/practice',
  title: '刷题练习',
  nav: { group: 'study', icon: 'play', mobileTab: 'practice', mobileLabel: '刷题' },
  requiresBank: true,
  requiresMath: true,
  load: () => import('./PracticePage'),
};
