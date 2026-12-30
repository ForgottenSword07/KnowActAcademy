import type { FeatureModule } from '@/registry/types';

export const favoritesFeature: FeatureModule = {
  id: 'favorites',
  route: '/favorites',
  title: '我的收藏',
  nav: {
    group: 'study',
    icon: 'bookmark',
  },
  requiresBank: true,
  load: () => import('./FavoritesPage'),
};
