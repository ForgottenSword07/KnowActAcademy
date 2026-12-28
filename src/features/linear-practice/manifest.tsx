import type { FeatureModule } from '@/registry/types';

export const linearPracticeFeature: FeatureModule = {
  id: 'linear-practice',
  route: '/linear-practice',
  title: '线代随机练习',
  nav: { group: 'review', icon: 'grid' },
  requiresBank: false,
  requiresMath: true,
  load: () => import('./LinearPracticePage'),
};
