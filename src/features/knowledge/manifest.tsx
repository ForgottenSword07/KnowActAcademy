import type { FeatureModule } from '@/registry/types';

export const knowledgeFeature: FeatureModule = {
  id: 'knowledge',
  route: '/knowledge',
  title: '学习资料',
  nav: { group: 'study', icon: 'book', mobileTab: 'knowledge', mobileLabel: '资料' },
  requiresBank: false,
  requiresMath: true,
  load: () => import('./KnowledgePage'),
};
