import type { FeatureModule } from '@/registry/types';

export const dataFeature: FeatureModule = {
  id: 'data',
  route: '/data',
  title: '数据与备份',
  nav: { group: 'manage', icon: 'database' },
  requiresBank: false,
  load: () => import('./DataPage'),
};
