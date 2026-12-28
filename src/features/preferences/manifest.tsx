import type { FeatureModule } from '@/registry/types';

export const preferencesFeature: FeatureModule = {
  id: 'preferences',
  route: '/preferences',
  title: '偏好设置',
  nav: { group: 'manage', icon: 'tune', mobileTab: 'account', mobileLabel: '设置' },
  requiresBank: false,
  load: () => import('./PreferencesPage'),
};
