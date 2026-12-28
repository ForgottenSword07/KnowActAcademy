import type { FeatureModule } from '@/registry/types';

export const spacedFeature: FeatureModule = {
  id: 'spaced',
  route: '/spaced',
  title: '间隔复习',
  nav: {
    group: 'study',
    icon: 'calendar',
  },
  requiresBank: true,
  load: () => import('./SpacedPage'),
};
