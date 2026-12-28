import type { FeatureModule } from '@/registry/types';

export const gpaFeature: FeatureModule = {
  id: 'gpa',
  route: '/gpa',
  title: 'GPA 计算器',
  nav: { group: 'review', icon: 'calculate' },
  requiresBank: false,
  load: () => import('./GpaPage'),
};
