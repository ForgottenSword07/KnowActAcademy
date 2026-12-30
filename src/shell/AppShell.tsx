import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { NAV_GROUP_LABELS, matchFeature, mobileTabFeatures, navFeaturesByGroup } from '@/registry';
import type { NavGroup } from '@/registry/types';
import { Icon } from '@/design-system/Icon';
import { Button, IconButton, Tooltip } from '@/design-system/components';
import { SearchDialog } from './SearchDialog';
import { AppLauncherDialog } from './AppLauncherDialog';
import { ThemeMenu } from './ThemeMenu';
import { navigateTo } from './router';
import { updateStudyState, type AppState } from '@/state/store';
import { appBaseURL } from '@/infra/app-base';
import type { ThemeChoice } from '@/infra/preferences';

const SIDEBAR_COLLAPSED_KEY = 'zhixing-sidebar-collapsed:' + appBaseURL().pathname;

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function AppShell({
  appState,
  routePath,
  children,
}: {
  appState: AppState;
  routePath: string;
  children: ComponentChildren;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const active = matchFeature(routePath);
  const activeNavId = active.parentRouteId ?? active.id;

  const toggleSidebar = () => {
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
    <div class="min-h-dvh bg-surface text-on-surface flex flex-col lg:flex-row">
      {/* Desktop Navigation Rail / Drawer (pure MD3 surface container, zero glass/WebGL) */}
      <aside
        class={`hidden lg:flex lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-dvh border-r border-outline-variant/60 bg-surface-low py-4 transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-20 px-2' : 'lg:w-64 px-3'
        }`}
      >
        <div class={`mb-5 flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-2 px-1'}`}>
          <IconButton
            icon="apps"
            label={sidebarCollapsed ? '展开侧栏' : '折叠侧栏'}
            aria-expanded={!sidebarCollapsed}
            aria-controls="desktop-sidebar-nav"
            onClick={toggleSidebar}
            size={22}
            tooltipPlacement="bottom"
          />
          {!sidebarCollapsed && (
            <a
              href="#/"
              class="min-w-0 flex-1 rounded-xl px-1.5 py-1 hover:bg-surface-container transition-colors"
            >
              <div class="truncate text-[15px] font-semibold leading-tight text-on-surface">知行学习</div>
            </a>
          )}
        </div>

        <nav
          id="desktop-sidebar-nav"
          aria-label="主导航"
          class={`flex-1 overflow-y-auto overflow-x-hidden sidebar-scroll ${
            sidebarCollapsed ? 'space-y-3' : 'space-y-5'
          }`}
        >
          {groups.map((group, groupIdx) => {
            const items = navFeaturesByGroup(group);
            if (!items.length) return null;
            return (
              <div
                key={group}
                class={sidebarCollapsed && groupIdx > 0 ? 'pt-3 border-t border-outline-variant/40' : undefined}
              >
                {!sidebarCollapsed && (
                  <div class="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant/80">
                    {NAV_GROUP_LABELS[group]}
                  </div>
                )}
                <ul class="space-y-1">
                  {items.map(feature => {
                    const selected = feature.id === activeNavId;
                    const badge = feature.nav?.badge?.(appState);
                    const navAriaLabel =
                      badge != null && badge > 0 ? `${feature.title}（${badge}）` : feature.title;
                    return (
                      <li key={feature.id}>
                        <a
                          href={`#${feature.route}`}
                          aria-current={selected ? 'page' : undefined}
                          aria-label={sidebarCollapsed ? navAriaLabel : undefined}
                          title={sidebarCollapsed ? navAriaLabel : undefined}
                          class={`md-nav-indicator ${
                            sidebarCollapsed
                              ? 'relative mx-auto flex h-8 w-14 items-center justify-center rounded-full'
                              : 'flex items-center gap-3 rounded-full px-3.5 py-2.5 text-[14px] font-medium'
                          } ${
                            selected
                              ? 'bg-secondary-container text-on-secondary-container'
                              : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                          }`}
                        >
                          <Icon name={feature.nav!.icon} size={19} />
                          {!sidebarCollapsed && <span class="flex-1 truncate">{feature.title}</span>}
                          {!sidebarCollapsed && badge != null && badge > 0 && (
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
          class={`mt-4 pt-3 border-t border-outline-variant/60 flex items-center ${
            sidebarCollapsed ? 'justify-center' : 'px-2'
          }`}
        >
          <Tooltip label={saveLabel} placement="top">
            <div
              aria-label={saveLabel}
              class="text-[12px] text-on-surface-variant flex items-center gap-1.5"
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
              {!sidebarCollapsed && <span>{saveLabel}</span>}
            </div>
          </Tooltip>
        </div>
      </aside>

      {/* Main Content Area */}
      <div class="flex-1 min-w-0 flex flex-col">
        {/* Top App Bar */}
        <header class="sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-outline-variant/60 bg-surface px-4 lg:px-8">
          <div class="flex items-center gap-1.5 min-w-0">
            <IconButton
              icon="apps"
              label="打开全部功能入口"
              class="lg:hidden -ml-1.5"
              active={launcherOpen}
              onClick={() => setLauncherOpen(true)}
              size={22}
            />
            <span class="truncate text-[15px] font-semibold text-on-surface">{active.title}</span>
          </div>

          <div class="flex items-center gap-1.5">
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
        </header>

        {/* System Alerts */}
        {appState.storageConflict && (
          <div
            role="alert"
            class="mx-4 mt-4 lg:mx-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-error/40 bg-error-container px-4 py-3 text-on-error-container"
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
            class="mx-4 mt-4 lg:mx-8 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-warning-container px-4 py-2.5 text-[13px] text-on-warning-container"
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
            class="mx-4 mt-4 lg:mx-8 rounded-2xl bg-secondary-container px-4 py-2.5 text-[13px] text-on-secondary-container"
          >
            {appState.notice}
          </div>
        )}

        <main id="main" class="flex-1 w-full max-w-5xl mx-auto px-4 py-6 lg:px-8 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="底部导航"
        class="lg:hidden fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-outline-variant/60 bg-surface-container px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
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
                class={`md-nav-indicator inline-flex h-8 w-16 items-center justify-center rounded-full ${
                  selected ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant'
                }`}
              >
                <Icon name={feature.nav!.icon} size={19} />
              </span>
              <span class={selected ? 'text-on-surface font-semibold' : 'text-on-surface-variant'}>
                {feature.nav!.mobileLabel ?? feature.title}
              </span>
            </a>
          );
        })}
      </nav>

      {/* Snackbar / Toast */}
      {appState.toast && (
        <div
          role="status"
          aria-live="polite"
          class="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-32px)] rounded-xl bg-inverse-surface px-5 py-2.5 text-[14px] font-medium text-inverse-on-surface shadow-[var(--md-elevation-3)] md-enter"
        >
          {appState.toast}
        </div>
      )}

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        appState={appState}
        onNavigate={navigateTo}
      />

      <AppLauncherDialog
        open={launcherOpen}
        onClose={() => setLauncherOpen(false)}
        appState={appState}
        activeId={activeNavId}
        onNavigate={navigateTo}
      />
    </div>
  );
}
