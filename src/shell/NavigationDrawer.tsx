import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { IconButton } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { NAV_GROUP_LABELS, navFeaturesByGroup } from '@/registry';
import type { NavGroup } from '@/registry/types';
import type { AppState } from '@/state/store';

function prefersReducedMotion(): boolean {
  if (typeof document === 'undefined') return true;
  if (document.documentElement.dataset.motion === 'reduced') return true;
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export function NavigationDrawer({
  open,
  onClose,
  appState,
  activeId,
  saveLabel,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  appState: AppState;
  activeId: string;
  saveLabel: string;
  onNavigate: (href: string) => void;
}) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [dragX, setDragX] = useState(0);
  const closeTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (open) {
      setDragX(0);
      setClosing(false);
      setRendered(true);
      return;
    }
    if (!rendered) return;
    if (prefersReducedMotion()) {
      setRendered(false);
      setClosing(false);
      return;
    }
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setRendered(false);
      setClosing(false);
    }, 200);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!rendered || typeof document === 'undefined') return null;

  const groups: NavGroup[] = ['study', 'review', 'manage'];
  const stateAttr = closing ? 'closing' : 'open';

  const handleTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, active: false };
  };

  const handleTouchMove = (e: TouchEvent) => {
    const start = touchStartRef.current;
    if (!start || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (!start.active) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) {
        touchStartRef.current = null;
        return;
      }
      if (dx < -10) start.active = true;
    }
    if (start.active) {
      setDragX(Math.min(0, dx));
    }
  };

  const handleTouchEnd = () => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (start?.active && dragX < -72) {
      setDragX(0);
      onClose();
      return;
    }
    setDragX(0);
  };

  return createPortal(
    <div class="fixed inset-0 z-[70]" role="presentation">
      <div
        aria-hidden="true"
        data-state={stateAttr}
        onClick={onClose}
        class="md-drawer-scrim fixed inset-0 bg-[var(--md-scrim)]"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label="导航菜单"
        data-state={stateAttr}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={
          dragX < 0
            ? {
                transform: `translateX(${dragX}px)`,
                animation: 'none',
              }
            : undefined
        }
        class="md-drawer-sheet fixed inset-y-0 left-0 z-[71] flex w-[min(320px,84vw)] max-w-[360px] flex-col rounded-r-[16px] border-r border-outline-variant/50 bg-surface-low shadow-[var(--md-elevation-1)] pl-[env(safe-area-inset-left)]"
      >
        <div class="flex shrink-0 items-center justify-between gap-2 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
          <a
            href="#/"
            onClick={e => {
              e.preventDefault();
              onNavigate('#/');
              onClose();
            }}
            class="flex min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-1 hover:bg-surface-container transition-colors"
          >
            <span class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-[15px] font-bold text-on-primary">
              知
            </span>
            <span class="flex min-w-0 flex-col leading-tight">
              <span class="truncate text-[16px] font-semibold tracking-tight text-on-surface">知行Hub</span>
              <span class="truncate text-[10px] leading-tight text-on-surface-variant">
                知是行之始，行是知之成
              </span>
            </span>
          </a>
          <IconButton icon="close" label="关闭导航菜单" showTooltip={false} onClick={onClose} />
        </div>

        <nav aria-label="全部导航" class="flex-1 overflow-y-auto px-3 pb-4 sidebar-scroll">
          {groups.map((group, groupIdx) => {
            const items = navFeaturesByGroup(group);
            if (!items.length) return null;
            return (
              <div
                key={group}
                class={groupIdx > 0 ? 'mt-3 border-t border-outline-variant/50 pt-3' : undefined}
              >
                <div class="mb-1.5 px-4 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant/85">
                  {NAV_GROUP_LABELS[group]}
                </div>
                <ul class="space-y-0.5">
                  {items.map(feature => {
                    const selected = feature.id === activeId;
                    const badge = feature.nav?.badge?.(appState);
                    return (
                      <li key={feature.id}>
                        <button
                          type="button"
                          aria-current={selected ? 'page' : undefined}
                          onClick={() => {
                            onNavigate(`#${feature.route}`);
                            onClose();
                          }}
                          class={`md-nav-indicator flex h-12 w-full items-center gap-3.5 rounded-full px-4 text-left text-[14px] cursor-pointer ${
                            selected
                              ? 'bg-secondary-container font-semibold text-on-secondary-container'
                              : 'font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                          }`}
                        >
                          <Icon name={feature.nav!.icon} size={20} class="shrink-0" />
                          <span class="min-w-0 flex-1 truncate">{feature.title}</span>
                          {badge != null && badge > 0 && (
                            <span
                              class={`shrink-0 text-[12px] font-medium tabular-nums ${
                                selected ? 'text-on-secondary-container/85' : 'text-on-surface-variant'
                              }`}
                            >
                              {badge > 999 ? '999+' : badge}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        <div class="shrink-0 border-t border-outline-variant/50 px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <div class="flex items-center gap-2 text-[12px] text-on-surface-variant">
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
            <span class="truncate">{saveLabel}</span>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
