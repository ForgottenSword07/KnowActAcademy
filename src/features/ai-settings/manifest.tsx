import type { FeatureModule } from '@/registry/types';

export const aiSettingsFeature: FeatureModule = {
  id: 'ai-settings',
  route: '/ai-settings',
  title: 'AI 助教配置',
  nav: { group: 'manage', icon: 'sparkle' },
  requiresBank: false,
  load: () => import('./AiSettingsPage'),
};
