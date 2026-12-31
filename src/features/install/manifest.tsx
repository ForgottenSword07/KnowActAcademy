import type { FeatureModule } from '@/registry/types';

export const installFeature: FeatureModule = {
  id: 'install',
  route: '/install',
  title: '安装为 App',
  nav: { group: 'manage', icon: 'installApp' },
  requiresBank: false,
  load: () => import('./InstallPage'),
};
