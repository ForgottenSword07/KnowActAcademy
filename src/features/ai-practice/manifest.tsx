import type { FeatureModule } from '@/registry/types';

export const aiPracticeFeature: FeatureModule = {
  id: 'ai-practice',
  route: '/ai-practice',
  title: 'AI 出题',
  nav: { group: 'review', icon: 'sparkle' },
  requiresBank: false,
  load: () => import('./AiPracticePage'),
};
