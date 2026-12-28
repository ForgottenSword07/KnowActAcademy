import type { FeatureModule } from '@/registry/types';

export const finalExamsFeature: FeatureModule = {
  id: 'final-exams',
  route: '/final-exams',
  title: '历年真题',
  nav: { group: 'review', icon: 'fileText' },
  requiresBank: false,
  requiresMath: true,
  load: () => import('./FinalExamsPage'),
};
