import type { FeatureModule, NavGroup, MobileTab } from './types';
import { dashboardFeature } from '@/features/dashboard/manifest';
import { practiceFeature } from '@/features/practice/manifest';
import { composeFeature } from '@/features/compose/manifest';
import { spacedFeature } from '@/features/spaced/manifest';
import { knowledgeFeature } from '@/features/knowledge/manifest';
import { reviewFeature } from '@/features/review/manifest';
import { favoritesFeature } from '@/features/favorites/manifest';
import { finalExamsFeature } from '@/features/final-exams/manifest';
import { linearPracticeFeature } from '@/features/linear-practice/manifest';
import { cetFeature } from '@/features/cet/manifest';
import { statsFeature } from '@/features/stats/manifest';
import { gpaFeature } from '@/features/gpa/manifest';
import { aiPracticeFeature } from '@/features/ai-practice/manifest';
import { offlineFeature } from '@/features/offline/manifest';
import { installFeature } from '@/features/install/manifest';
import { dataFeature } from '@/features/data/manifest';
import { aiSettingsFeature } from '@/features/ai-settings/manifest';
import { preferencesFeature } from '@/features/preferences/manifest';
import { aboutFeature } from '@/features/about/manifest';

/**
 * Single authoritative registry of all FeatureModules.
 * Adding a new feature in the future only requires creating its directory
 * and adding one entry here — navigation, routing, launcher, and search update automatically.
 */
export const FEATURES: FeatureModule[] = [
  dashboardFeature,
  practiceFeature,
  composeFeature,
  spacedFeature,
  knowledgeFeature,
  reviewFeature,
  favoritesFeature,
  finalExamsFeature,
  linearPracticeFeature,
  cetFeature,
  statsFeature,
  gpaFeature,
  aiPracticeFeature,
  offlineFeature,
  installFeature,
  dataFeature,
  aiSettingsFeature,
  preferencesFeature,
  aboutFeature,
];

export const NAV_GROUP_LABELS: Record<NavGroup, string> = {
  study: '学习',
  review: '工具',
  manage: '系统',
};

export function matchFeature(path: string): FeatureModule {
  const exact = FEATURES.find(feature => feature.route === path);
  if (exact) return exact;
  const prefix = FEATURES.filter(f => f.route !== '/').find(f => path.startsWith(f.route + '/'));
  return prefix ?? dashboardFeature;
}

export function navFeaturesByGroup(group: NavGroup): FeatureModule[] {
  return FEATURES.filter(feature => feature.nav?.group === group);
}

export function mobileTabFeatures(): Array<{ tab: MobileTab; feature: FeatureModule }> {
  const order: MobileTab[] = ['dashboard', 'practice', 'knowledge', 'account'];
  const result: Array<{ tab: MobileTab; feature: FeatureModule }> = [];
  for (const tab of order) {
    const feature = FEATURES.find(f => f.nav?.mobileTab === tab);
    if (feature) result.push({ tab, feature });
  }
  return result;
}
