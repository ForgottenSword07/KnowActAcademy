import type { FeatureModule } from '@/registry/types';

export const favoritesFeature: FeatureModule = {
  id: 'favorites',
  route: '/favorites',
  title: '我的收藏',
  nav: {
    group: 'study',
    icon: 'bookmark',
    badge: appState => (appState.state?.favorites?.length || undefined),
  },
  requiresBank: true,
  load: () => import('./FavoritesPage'),
};
