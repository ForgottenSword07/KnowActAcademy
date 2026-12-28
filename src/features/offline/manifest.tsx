import type { FeatureModule } from '@/registry/types';

export const offlineFeature: FeatureModule = {
  id: 'offline',
  route: '/offline',
  title: '离线题库',
  nav: { group: 'manage', icon: 'download' },
  requiresBank: false,
  load: () => import('./OfflinePage'),
};
