import type { FeatureModule } from '@/registry/types';

export const cetFeature: FeatureModule = {
  id: 'cet',
  route: '/cet',
  title: '英语四六级',
  nav: { group: 'review', icon: 'headphones' },
  requiresBank: false,
  load: () => import('./CetPage'),
};
