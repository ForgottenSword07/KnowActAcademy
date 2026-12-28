import type { FeatureModule } from '@/registry/types';

export const examsFeature: FeatureModule = {
  id: 'exams',
  route: '/exams',
  title: '模拟考试',
  nav: { group: 'study', icon: 'clock' },
  requiresBank: true,
  requiresMath: true,
  load: () => import('./ExamsPage'),
};
