import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '@/design-system/Icon';
import { IconButton, Tooltip } from '@/design-system/components';
import type { IconName } from '@/registry/types';
import type { ThemeChoice } from '@/infra/preferences';

const THEME_OPTIONS: Array<{ value: ThemeChoice; label: string; icon: IconName }> = [
  { value: 'system', label: '跟随系统', icon: 'monitor' },
  { value: 'light', label: '浅色', icon: 'sun' },
  { value: 'dark', label: '深色', icon: 'moon' },
];

export function ThemeMenu({
  value,
  onChange,
  placement = 'bottom-end',
  class: className = '',
}: {
  value: ThemeChoice;
  onChange: (next: ThemeChoice) => void;
  placement?: 'bottom-end' | 'top-end';
  class?: string;
}) {
  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [closing, setClosing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const current = THEME_OPTIONS.find(opt => opt.value === value) ?? THEME_OPTIONS[0];

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (open) {
      setClosing(false);
      setRendered(true);
      return;
    }
    if (!rendered) return;
    const reduced =
      typeof document !== 'undefined' &&
      (document.documentElement.dataset.motion === 'reduced' ||
        (typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches));
    if (reduced) {
      setRendered(false);
      setClosing(false);
      return;
    }
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setRendered(false);
      setClosing(false);
    }, 150);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const panelPos = placement === 'top-end' ? 'bottom-full right-0 mb-1.5' : 'top-full right-0 mt-1.5';

  return (
    <div ref={containerRef} class={`relative inline-flex ${className}`}>
      <Tooltip
        label={`主题：${current.label}`}
        placement={placement === 'top-end' ? 'top' : 'bottom'}
        class={open ? 'md-tooltip-suppressed' : undefined}
      >
        <IconButton
          icon={current.icon}
          label={`主题：${current.label}`}
          aria-haspopup="menu"
          aria-expanded={open}
          active={open}
          showTooltip={false}
          onClick={() => setOpen(v => !v)}
        />
      </Tooltip>

      {rendered && (
        <div
          role="menu"
          aria-label="选择主题模式"
          data-placement={placement}
          data-state={closing ? 'closing' : 'open'}
          class={`md-menu-panel absolute ${panelPos} z-40 min-w-[148px] rounded-xl border border-outline-variant/60 bg-surface-high p-1.5 shadow-[var(--md-elevation-2)]`}
        >
          {THEME_OPTIONS.map(option => {
            const selected = option.value === current.value;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                class={`md-press flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer ${
                  selected
                    ? 'bg-secondary-container text-on-secondary-container'
                    : 'text-on-surface hover:bg-surface-container-highest'
                }`}
              >
                <Icon name={option.icon} size={17} />
                <span class="flex-1 whitespace-nowrap">{option.label}</span>
                {selected && <Icon name="check" size={16} class="md-check-pop" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
