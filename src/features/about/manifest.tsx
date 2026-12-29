import type { FeatureModule } from '@/registry/types';

export const aboutFeature: FeatureModule = {
  id: 'about',
  route: '/about',
  title: '关于',
  nav: { group: 'manage', icon: 'info' },
  requiresBank: false,
  load: () => import('./AboutPage'),
};
