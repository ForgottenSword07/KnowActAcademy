import type { FeatureModule } from '@/registry/types';

export const composeFeature: FeatureModule = {
  id: 'compose',
  route: '/compose',
  title: '自定义组题',
  nav: { group: 'study', icon: 'tune' },
  requiresBank: true,
  requiresMath: true,
  load: () => import('./ComposePage'),
};
