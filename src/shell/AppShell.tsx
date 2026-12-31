import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { NAV_GROUP_LABELS, matchFeature, mobileTabFeatures, navFeaturesByGroup } from '@/registry';
import type { NavGroup } from '@/registry/types';
import { Icon } from '@/design-system/Icon';
import { Button, IconButton, LinearProgress, Tooltip } from '@/design-system/components';
import { SearchDialog } from './SearchDialog';
import { NavigationDrawer } from './NavigationDrawer';
import { ThemeMenu } from './ThemeMenu';
import { navigateTo } from './router';
import { updateStudyState, type AppState } from '@/state/store';
import { appBaseURL } from '@/infra/app-base';
import type { ThemeChoice } from '@/infra/preferences';

const SIDEBAR_COLLAPSED_KEY = 'zhixing-sidebar-collapsed:' + appBaseURL().pathname;

const RAIL_SHORT_LABELS: Record<string, string> = {
  dashboard: '概览',
  practice: '刷题',
  compose: '组题',
  spaced: '复习',
  knowledge: '资料',
  review: '错题',
  favorites: '收藏',
  'final-exams': '真题',
  'linear-practice': '线代',
  cet: '四六级',
  stats: '统计',
  gpa: 'GPA',
  'ai-practice': 'AI 出题',
  offline: '离线',
  data: '备份',
  'ai-settings': 'AI 设置',
  preferences: '设置',
  about: '关于',
};

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function readIsDesktop(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(min-width: 1024px)').matches;
}

export function AppShell({
  appState,
  routePath,
  loading = false,
  children,
}: {
  appState: AppState;
  routePath: string;
  loading?: boolean;
  children: ComponentChildren;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const [isDesktop, setIsDesktop] = useState(readIsDesktop);
  const [toastText, setToastText] = useState(appState.toast);
  const [toastClosing, setToastClosing] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const active = matchFeature(routePath);
  const activeNavId = active.parentRouteId ?? active.id;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (appState.toast) {
      setToastText(appState.toast);
      setToastClosing(false);
      return;
    }
    if (!toastText) return;
    const reduced =
      typeof document !== 'undefined' &&
      (document.documentElement.dataset.motion === 'reduced' ||
        (typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches));
    if (reduced) {
      setToastText('');
      setToastClosing(false);
      return;
    }
    setToastClosing(true);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToastText('');
      setToastClosing(false);
    }, 150);
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [appState.toast, toastText]);

  const toggleSidebar = () => {
    if (!isDesktop) {
      setDrawerOpen(true);
      return;
    }
    setSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        /* Optional UI layout preference. */
      }
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const setTheme = (next: ThemeChoice) => {
    updateStudyState(prev => ({ ...prev, theme: next }), { immediate: true });
  };

  const currentTheme: ThemeChoice = appState.state?.theme || 'system';
  const isRail = !isDesktop || sidebarCollapsed;

  const groups: NavGroup[] = ['study', 'review', 'manage'];
  const mobileTabs = mobileTabFeatures();
  const saveLabel =
    appState.saveStatus === 'saving'
      ? '保存中…'
      : appState.saveStatus === 'conflict'
        ? '多标签冲突'
        : appState.saveStatus === 'error'
          ? '保存失败'
          : '已保存在本地';

  return (
    <div class="min-h-dvh bg-surface text-on-surface flex flex-col md:flex-row">
      {/* MD3 Adaptive Navigation Rail (md+ persistent rail, lg+ expandable to standard drawer) */}
      <aside
        class={`md-sidebar hidden md:flex md:shrink-0 md:flex-col md:sticky md:top-0 md:h-dvh border-r border-outline-variant/60 bg-surface-low pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] ${
          isRail ? 'md:w-[88px] px-2' : 'md:w-64 px-3'
        }`}
      >
        <div class={`mb-4 flex items-center ${isRail ? 'justify-center' : 'gap-1.5 px-1'}`}>
          <IconButton
            icon={isRail ? 'menu' : 'menuOpen'}
            label={!isDesktop ? '打开导航菜单' : isRail ? '展开导航栏' : '收起为导航轨'}
            aria-expanded={isDesktop ? !sidebarCollapsed : drawerOpen}
            aria-controls="desktop-sidebar-nav"
            onClick={toggleSidebar}
            size={22}
            tooltipPlacement="bottom"
          />
          {!isRail && (
            <a
              href="#/"
              class="md-fade-in min-w-0 flex-1 overflow-hidden rounded-xl px-1.5 py-1 hover:bg-surface-container transition-colors"
            >
              <div class="truncate whitespace-nowrap text-[15px] font-semibold leading-tight text-on-surface">
                知行Hub
              </div>
              <div class="truncate whitespace-nowrap text-[10px] leading-tight text-on-surface-variant">
                知是行之始，行是知之成
              </div>
            </a>
          )}
        </div>

        <nav
          id="desktop-sidebar-nav"
          aria-label="主导航"
          class={`flex-1 overflow-y-auto overflow-x-hidden sidebar-scroll ${isRail ? 'space-y-2.5' : 'space-y-3'}`}
        >
          {groups.map((group, groupIdx) => {
            const items = navFeaturesByGroup(group);
            if (!items.length) return null;
            return (
              <div
                key={group}
                class={
                  groupIdx > 0
                    ? `border-t transition-colors duration-200 ${
                        isRail ? 'border-outline-variant/45 pt-2.5' : 'border-transparent pt-3'
                      }`
                    : undefined
                }
              >
                {!isRail && (
                  <div class="mb-1.5 px-3.5 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant/80">
                    {NAV_GROUP_LABELS[group]}
                  </div>
                )}
                <ul class={isRail ? 'space-y-1.5' : 'space-y-0.5'}>
                  {items.map(feature => {
                    const selected = feature.id === activeNavId;
                    const badge = feature.nav?.badge?.(appState);
                    const navAriaLabel =
                      badge != null && badge > 0 ? `${feature.title}（${badge}）` : feature.title;
                    const railLabel =
                      feature.nav?.mobileLabel ?? RAIL_SHORT_LABELS[feature.id] ?? feature.title;

                    if (isRail) {
                      return (
                        <li key={feature.id}>
                          <a
                            href={`#${feature.route}`}
                            aria-current={selected ? 'page' : undefined}
                            aria-label={navAriaLabel}
                            title={navAriaLabel}
                            class="group flex flex-col items-center gap-1 py-0.5 text-center"
                          >
                            <span
                              class={`relative inline-flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ${
                                selected
                                  ? 'text-on-secondary-container'
                                  : 'text-on-surface-variant group-hover:bg-surface-container group-hover:text-on-surface'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                data-active={selected ? 'true' : 'false'}
                                class="md-nav-pill pointer-events-none absolute inset-0 rounded-full bg-secondary-container"
                              />
                              <span class="relative z-10 inline-flex items-center justify-center">
                                <Icon name={feature.nav!.icon} size={20} />
                              </span>
                              {badge != null && badge > 0 && (
                                <span
                                  aria-hidden="true"
                                  class="absolute -right-0.5 -top-0.5 z-20 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-error px-1 text-[10px] font-semibold leading-none tabular-nums text-on-error"
                                >
                                  {badge > 99 ? '99+' : badge}
                                </span>
                              )}
                            </span>
                            <span
                              class={`w-full truncate px-0.5 text-[11px] leading-tight transition-colors duration-200 ${
                                selected
                                  ? 'font-semibold text-on-surface'
                                  : 'font-medium text-on-surface-variant group-hover:text-on-surface'
                              }`}
                            >
                              {railLabel}
                            </span>
                          </a>
                        </li>
                      );
                    }

                    return (
                      <li key={feature.id}>
                        <a
                          href={`#${feature.route}`}
                          aria-current={selected ? 'page' : undefined}
                          class={`md-nav-indicator flex h-10 w-full items-center gap-3 overflow-hidden rounded-full px-3.5 text-[14px] ${
                            selected
                              ? 'bg-secondary-container font-semibold text-on-secondary-container'
                              : 'font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                          }`}
                        >
                          <Icon name={feature.nav!.icon} size={19} class="shrink-0" />
                          <span class="min-w-0 flex-1 truncate whitespace-nowrap">{feature.title}</span>
                          {badge != null && badge > 0 && (
                            <span
                              class={`shrink-0 text-[12px] font-medium tabular-nums ${
                                selected ? 'text-on-secondary-container/80' : 'text-on-surface-variant'
                              }`}
                            >
                              {badge > 999 ? '999+' : badge}
                            </span>
                          )}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        <div
          class={`mt-3 pt-3 border-t border-outline-variant/60 flex items-center ${
            isRail ? 'justify-center' : 'gap-2 px-3'
          }`}
        >
          <Tooltip label={saveLabel} placement="top">
            <span
              aria-label={saveLabel}
              class="inline-flex h-7 w-7 items-center justify-center text-on-surface-variant"
            >
              <Icon
                name={
                  appState.saveStatus === 'saving'
                    ? 'refresh'
                    : appState.saveStatus === 'error' || appState.saveStatus === 'conflict'
                      ? 'warning'
                      : 'save'
                }
                size={16}
                class={
                  appState.saveStatus === 'saving'
                    ? 'text-warning animate-spin'
                    : appState.saveStatus === 'error' || appState.saveStatus === 'conflict'
                      ? 'text-error'
                      : 'text-success'
                }
              />
            </span>
          </Tooltip>
          {!isRail && (
            <span class="min-w-0 flex-1 truncate whitespace-nowrap text-[12px] text-on-surface-variant">
              {saveLabel}
            </span>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div class="flex-1 min-w-0 flex flex-col">
        {/* Top App Bar */}
        <header class="sticky top-0 z-20 flex min-h-[calc(4rem+env(safe-area-inset-top))] items-center justify-between gap-2 border-b border-outline-variant/60 bg-surface px-4 pt-[env(safe-area-inset-top)] md:px-6 lg:px-8">
          <div class="flex items-center gap-1.5 min-w-0">
            <IconButton
              icon="menu"
              label="打开导航菜单"
              class="md:hidden -ml-1.5"
              active={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              size={22}
            />
            <span key={active.id} class="md-fade-in truncate text-[15px] font-semibold text-on-surface">
              {active.title}
            </span>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              class="md-press hidden sm:inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface-low px-3.5 py-1.5 text-[13px] text-on-surface-variant hover:bg-surface-container cursor-pointer"
            >
              <Icon name="search" size={16} />
              <span>搜索章节或功能…</span>
              <kbd class="ml-1 rounded bg-surface-high px-1.5 py-0.5 text-[11px] font-mono">⌘K</kbd>
            </button>
            <IconButton icon="search" label="搜索" class="sm:hidden" onClick={() => setSearchOpen(true)} />
            <ThemeMenu value={currentTheme} onChange={setTheme} placement="bottom-end" />
          </div>

          {loading && (
            <div class="pointer-events-none absolute inset-x-0 bottom-0">
              <LinearProgress indeterminate label="正在加载页面模块" class="!h-[3px] !rounded-none bg-transparent" />
            </div>
          )}
        </header>

        {/* System Alerts */}
        {appState.storageConflict && (
          <div
            role="alert"
            class="md-enter mx-4 mt-4 md:mx-6 lg:mx-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-error/40 bg-error-container px-4 py-3 text-on-error-container"
          >
            <div class="flex items-center gap-2.5 text-[14px]">
              <Icon name="warning" size={20} />
              <span>其他页面已更新学习记录，此页已暂停写入以防覆盖。</span>
            </div>
            <Button variant="filled" size="sm" onClick={() => location.reload()}>
              加载最新记录
            </Button>
          </div>
        )}

        {!appState.online && (
          <div
            role="status"
            class="md-enter mx-4 mt-4 md:mx-6 lg:mx-8 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-warning-container px-4 py-2.5 text-[13px] text-on-warning-container"
          >
            <span class="flex items-center gap-2">
              <Icon name="wifiOff" size={16} />
              当前离线，仅已下载的章节可用。
            </span>
            <a href="#/offline" class="font-medium underline">
              查看离线题库
            </a>
          </div>
        )}

        {appState.notice && (
          <div
            role="status"
            class="md-enter mx-4 mt-4 md:mx-6 lg:mx-8 rounded-2xl bg-secondary-container px-4 py-2.5 text-[13px] text-on-secondary-container"
          >
            {appState.notice}
          </div>
        )}

        <main
          id="main"
          class="flex-1 w-full max-w-5xl mx-auto px-4 py-5 md:px-6 md:py-6 lg:px-8 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-10"
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Compact < md) */}
      <nav
        aria-label="底部导航"
        class="md:hidden fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-outline-variant/60 bg-surface-container px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        {mobileTabs.map(({ feature }) => {
          const selected = feature.id === activeNavId;
          return (
            <a
              key={feature.id}
              href={`#${feature.route}`}
              aria-current={selected ? 'page' : undefined}
              class="flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] font-medium"
            >
              <span
                class={`relative inline-flex h-8 w-16 items-center justify-center rounded-full transition-colors duration-200 ${
                  selected ? 'text-on-secondary-container' : 'text-on-surface-variant'
                }`}
              >
                <span
                  aria-hidden="true"
                  data-active={selected ? 'true' : 'false'}
                  class="md-nav-pill pointer-events-none absolute inset-0 rounded-full bg-secondary-container"
                />
                <span class="relative z-10 inline-flex items-center justify-center">
                  <Icon name={feature.nav!.icon} size={19} />
                </span>
              </span>
              <span
                class={`transition-colors duration-200 ${
                  selected ? 'text-on-surface font-semibold' : 'text-on-surface-variant'
                }`}
              >
                {feature.nav!.mobileLabel ?? feature.title}
              </span>
            </a>
          );
        })}
      </nav>

      {/* Snackbar / Toast */}
      {toastText && (
        <div class="pointer-events-none fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-32px)]">
          <div
            role="status"
            aria-live="polite"
            data-state={toastClosing ? 'closing' : 'open'}
            class="md-snackbar pointer-events-auto rounded-xl bg-inverse-surface px-5 py-2.5 text-[14px] font-medium text-inverse-on-surface shadow-[var(--md-elevation-3)]"
          >
            {toastText}
          </div>
        </div>
      )}

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        appState={appState}
        onNavigate={navigateTo}
      />

      <NavigationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        appState={appState}
        activeId={activeNavId}
        saveLabel={saveLabel}
        onNavigate={navigateTo}
      />
    </div>
  );
}
