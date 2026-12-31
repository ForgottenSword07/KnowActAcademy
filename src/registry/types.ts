import type { ComponentType } from 'preact';
import type { AppState } from '@/state/store';

export type NavGroup = 'study' | 'review' | 'manage';
export type MobileTab = 'dashboard' | 'practice' | 'knowledge' | 'account';

export type IconName =
  | 'apps'
  | 'home'
  | 'play'
  | 'book'
  | 'bookmark'
  | 'bookmarkFill'
  | 'chart'
  | 'clock'
  | 'calendar'
  | 'fileText'
  | 'headphones'
  | 'grid'
  | 'history'
  | 'star'
  | 'starFill'
  | 'calculate'
  | 'database'
  | 'download'
  | 'installApp'
  | 'tune'
  | 'info'
  | 'sparkle'
  | 'search'
  | 'sun'
  | 'moon'
  | 'monitor'
  | 'check'
  | 'close'
  | 'arrowRight'
  | 'arrowLeft'
  | 'warning'
  | 'wifiOff'
  | 'refresh'
  | 'plus'
  | 'trash'
  | 'upload'
  | 'menu'
  | 'menuOpen'
  | 'layers'
  | 'edit'
  | 'inkEraser'
  | 'dragPan'
  | 'undo'
  | 'redo'
  | 'delete'
  | 'exportDownload'
  | 'fullscreen'
  | 'fullscreenExit'
  | 'zoomIn'
  | 'zoomOut'
  | 'chevronDown'
  | 'formatListNumbered'
  | 'shuffle'
  | 'visibility'
  | 'playArrow'
  | 'draw'
  | 'editNote'
  | 'stylus'
  | 'stylusNote'
  | 'penSize1'
  | 'penSize3'
  | 'penSize5'
  | 'flag'
  | 'flagFill'
  | 'lightbulb'
  | 'factCheck'
  | 'taskAlt'
  | 'contentCopy'
  | 'settings'
  | 'image'
  | 'checkCircle'
  | 'cancel'
  | 'radioButtonUnchecked'
  | 'save'
  | 'cloudDone'
  | 'help';

export interface SearchItem {
  id: string;
  title: string;
  subtitle?: string;
  href: string;
  icon: IconName;
  badge?: string;
}

export interface FeaturePageProps {
  path: string;
  query: URLSearchParams;
  navigate: (href: string) => void;
}

export interface FeatureModule {
  id: string;
  route: string; // Hash route path e.g. '/gpa'
  title: string;
  nav?: {
    group: NavGroup;
    icon: IconName;
    mobileTab?: MobileTab;
    mobileLabel?: string;
    badge?: (ctx: AppState) => number | undefined;
  };
  parentRouteId?: string;
  requiresBank?: boolean;
  requiresMath?: boolean;
  load: () => Promise<{ default: ComponentType<FeaturePageProps> }>;
  search?: (query: string, ctx: AppState) => SearchItem[];
}
