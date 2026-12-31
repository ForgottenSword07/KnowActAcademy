import type { ComponentChildren, ComponentProps } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './Icon';
import type { IconName } from '@/registry/types';

function prefersReducedMotion(): boolean {
  if (typeof document === 'undefined') return true;
  if (document.documentElement.dataset.motion === 'reduced') return true;
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text';
type ButtonTone = 'default' | 'danger';
type ButtonSize = 'sm' | 'md';

interface ButtonProps extends Omit<ComponentProps<'button'>, 'size'> {
  variant?: ButtonVariant;
  tone?: ButtonTone;
  size?: ButtonSize;
  icon?: IconName;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  children?: ComponentChildren;
}

const BUTTON_STYLES: Record<ButtonTone, Record<ButtonVariant, string>> = {
  default: {
    filled: 'bg-primary text-on-primary hover:opacity-92 border border-transparent',
    tonal: 'bg-secondary-container text-on-secondary-container hover:brightness-97 border border-transparent',
    outlined: 'bg-transparent text-primary border border-outline hover:bg-surface-container',
    text: 'bg-transparent text-primary hover:bg-primary/8 border border-transparent',
  },
  danger: {
    filled: 'bg-error text-on-error hover:opacity-92 border border-transparent',
    tonal: 'bg-error-container text-on-error-container hover:brightness-97 border border-transparent',
    outlined: 'bg-transparent text-error border border-error/60 hover:bg-error-container/40',
    text: 'bg-transparent text-error hover:bg-error/10 border border-transparent',
  },
};

export function Button({
  variant = 'outlined',
  tone = 'default',
  size = 'md',
  icon,
  type = 'button',
  class: className = '',
  children,
  ...rest
}: ButtonProps) {
  const sizing = size === 'sm' ? 'h-8 px-3 text-[13px] gap-1.5' : 'h-10 px-4 text-[14px] gap-2';
  return (
    <button
      type={type}
      class={`md-press inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${sizing} ${BUTTON_STYLES[tone][variant]} ${className}`}
      {...rest}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 16 : 18} />}
      {children}
    </button>
  );
}

export function Tooltip({
  label,
  placement = 'top',
  class: className = '',
  children,
}: {
  label: string;
  placement?: 'top' | 'bottom';
  class?: string;
  children: ComponentChildren;
}) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [closing, setClosing] = useState(false);

  const suppressed = className.includes('md-tooltip-suppressed');
  const active = Boolean(label) && open && !suppressed;

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (active) {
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
    }, 100);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [active, rendered]);

  const positionBubble = () => {
    const host = hostRef.current;
    const bubble = bubbleRef.current;
    if (!host || !bubble) return;

    const hostRect = host.getBoundingClientRect();
    const bubbleRect = bubble.getBoundingClientRect();
    if (hostRect.width === 0 && hostRect.height === 0) return;

    const margin = 8;
    const gap = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let resolvedPlacement: 'top' | 'bottom' = placement;
    if (
      placement === 'top' &&
      hostRect.top - gap - bubbleRect.height < margin &&
      hostRect.bottom + gap + bubbleRect.height <= vh - margin
    ) {
      resolvedPlacement = 'bottom';
    } else if (
      placement === 'bottom' &&
      hostRect.bottom + gap + bubbleRect.height > vh - margin &&
      hostRect.top - gap - bubbleRect.height >= margin
    ) {
      resolvedPlacement = 'top';
    }

    const rawTop =
      resolvedPlacement === 'top' ? hostRect.top - gap - bubbleRect.height : hostRect.bottom + gap;
    const top = Math.max(margin, Math.min(rawTop, Math.max(margin, vh - bubbleRect.height - margin)));

    const rawLeft = hostRect.left + hostRect.width / 2 - bubbleRect.width / 2;
    const left = Math.max(margin, Math.min(rawLeft, Math.max(margin, vw - bubbleRect.width - margin)));

    bubble.style.top = `${Math.round(top)}px`;
    bubble.style.left = `${Math.round(left)}px`;
    bubble.dataset.placement = resolvedPlacement;
    bubble.dataset.ready = 'true';
  };

  useLayoutEffect(() => {
    if (!rendered || closing) return;
    positionBubble();
  }, [rendered, closing, label, placement]);

  useEffect(() => {
    if (!active) return;
    const dismiss = () => setOpen(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', positionBubble);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', positionBubble);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [active]);

  if (!label) return <>{children}</>;

  const portalTarget =
    typeof document !== 'undefined'
      ? (hostRef.current?.closest('dialog') ?? (document.fullscreenElement as HTMLElement | null) ?? document.body)
      : null;

  return (
    <span
      ref={hostRef}
      class={`md-tooltip-host ${className}`}
      data-tooltip-pos={placement}
      onPointerEnter={e => {
        if ((e as PointerEvent).pointerType === 'touch') return;
        setOpen(true);
      }}
      onPointerLeave={() => setOpen(false)}
      onPointerDown={() => setOpen(false)}
      onFocusIn={e => {
        const target = e.target;
        if (target instanceof Element && target.matches(':focus-visible')) {
          setOpen(true);
        }
      }}
      onFocusOut={e => {
        const next = (e as FocusEvent).relatedTarget;
        if (next instanceof Node && hostRef.current?.contains(next)) return;
        setOpen(false);
      }}
    >
      {children}
      {rendered &&
        portalTarget &&
        createPortal(
          <span
            ref={bubbleRef}
            role="tooltip"
            aria-hidden="true"
            data-placement={placement}
            data-state={closing ? 'closing' : 'open'}
            class="md-tooltip-portal"
          >
            {label}
          </span>,
          portalTarget,
        )}
    </span>
  );
}

type IconButtonVariant = 'standard' | 'tonal' | 'outlined';

interface IconButtonProps extends ComponentProps<'button'> {
  icon: IconName;
  label: string;
  active?: boolean;
  pressed?: boolean;
  variant?: IconButtonVariant;
  tooltipPlacement?: 'top' | 'bottom';
  showTooltip?: boolean;
  size?: number;
}

const ICON_BUTTON_VARIANTS: Record<IconButtonVariant, string> = {
  standard: 'text-on-surface-variant hover:bg-surface-container-high',
  tonal: 'bg-secondary-container text-on-secondary-container hover:brightness-97',
  outlined: 'border border-outline-variant text-on-surface-variant hover:bg-surface-container',
};

export function IconButton({
  icon,
  label,
  active,
  pressed,
  variant = 'standard',
  tooltipPlacement = 'top',
  showTooltip = true,
  size = 20,
  class: className = '',
  ...rest
}: IconButtonProps) {
  const button = (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      class={`md-press inline-flex h-10 w-10 items-center justify-center rounded-full cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
        active
          ? 'bg-secondary-container text-on-secondary-container'
          : ICON_BUTTON_VARIANTS[variant]
      } ${className}`}
      {...rest}
    >
      <Icon name={icon} size={size} />
    </button>
  );
  if (!showTooltip) return button;
  return (
    <Tooltip label={label} placement={tooltipPlacement}>
      {button}
    </Tooltip>
  );
}

export function InfoDialogButton({
  title,
  label,
  size = 18,
  tooltipPlacement = 'top',
  class: className = '',
  children,
}: {
  title: string;
  label?: string;
  size?: number;
  tooltipPlacement?: 'top' | 'bottom';
  class?: string;
  children: ComponentChildren;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton
        icon="info"
        label={label || title}
        size={size}
        tooltipPlacement={tooltipPlacement}
        class={`!h-8 !w-8 shrink-0 ${className}`}
        onClick={() => setOpen(true)}
      />
      <Dialog open={open} title={title} onClose={() => setOpen(false)}>
        <div class="space-y-3 text-[14px] leading-relaxed text-on-surface-variant">{children}</div>
      </Dialog>
    </>
  );
}

interface CardProps extends ComponentProps<'section'> {
  tone?: 'lowest' | 'low' | 'default' | 'high';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  children: ComponentChildren;
}

const CARD_TONE = {
  lowest: 'bg-surface-lowest border border-outline-variant/60',
  low: 'bg-surface-low border border-outline-variant/50',
  default: 'bg-surface-container border border-outline-variant/40',
  high: 'bg-surface-high border border-outline-variant/40',
};

const CARD_PAD = {
  none: '',
  sm: 'p-3.5',
  md: 'p-4 sm:p-5',
  lg: 'p-4 sm:p-6',
};

export function Card({ tone = 'lowest', padding = 'md', class: className = '', children, ...rest }: CardProps) {
  return (
    <section class={`min-w-0 max-w-full rounded-2xl ${CARD_TONE[tone]} ${CARD_PAD[padding]} ${className}`} {...rest}>
      {children}
    </section>
  );
}

interface ChipProps {
  children: ComponentChildren;
  tone?: 'neutral' | 'primary' | 'tertiary' | 'success' | 'warning' | 'error';
  wrap?: boolean;
  class?: string;
}

const CHIP_TONES = {
  neutral: 'bg-surface-container text-on-surface-variant border-outline-variant/60',
  primary: 'bg-primary-container text-on-primary-container border-transparent',
  tertiary: 'bg-tertiary-container text-on-tertiary-container border-transparent',
  success: 'bg-success-container text-on-success-container border-transparent',
  warning: 'bg-warning-container text-on-warning-container border-transparent',
  error: 'bg-error-container text-on-error-container border-transparent',
};

export function questionTypeChipTone(type?: string): 'primary' | 'tertiary' {
  return type === 'multiple' ? 'tertiary' : 'primary';
}

export function Chip({ children, tone = 'neutral', wrap = false, class: className = '' }: ChipProps) {
  return (
    <span
      class={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${
        wrap ? 'whitespace-normal break-words' : 'shrink-0 whitespace-nowrap'
      } ${CHIP_TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

interface FilterChipProps extends Omit<ComponentProps<'button'>, 'children' | 'type'> {
  selected?: boolean;
  leading?: ComponentChildren;
  icon?: IconName;
  count?: number | string;
  disabled?: boolean;
  children: ComponentChildren;
}

export function FilterChip({
  selected = false,
  leading,
  icon,
  count,
  disabled = false,
  class: className = '',
  children,
  ...rest
}: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      class={`md-press inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-lg border px-3 py-1 text-left text-[12.5px] font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
        selected
          ? 'border-secondary bg-secondary-container text-on-secondary-container shadow-xs'
          : 'border-outline-variant/70 bg-surface-lowest text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
      } ${className}`}
      {...rest}
    >
      {leading !== undefined ? (
        leading
      ) : icon ? (
        <Icon name={icon} size={16} />
      ) : selected ? (
        <Icon name="check" size={16} class="md-check-pop" />
      ) : null}
      <span class="min-w-0 whitespace-normal break-words leading-snug">{children}</span>
      {count !== undefined && (
        <span class="shrink-0 text-[11px] tabular-nums opacity-75">
          {typeof count === 'number' ? count.toLocaleString() : count}
        </span>
      )}
    </button>
  );
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

export function SegmentedButton<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
}) {
  const groupRef = useRef<HTMLDivElement>(null);
  const readyRef = useRef(false);
  const [indicator, setIndicator] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    ready: boolean;
    animate: boolean;
  }>({ left: 0, top: 0, width: 0, height: 0, ready: false, animate: false });

  const measure = (animate: boolean) => {
    const group = groupRef.current;
    if (!group) return;
    const activeBtn = group.querySelector<HTMLElement>('[data-seg-active="true"]');
    if (!activeBtn) {
      setIndicator(prev => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const next = {
      left: activeBtn.offsetLeft,
      top: activeBtn.offsetTop,
      width: activeBtn.offsetWidth,
      height: activeBtn.offsetHeight,
    };
    if (next.width <= 0 || next.height <= 0) return;
    const shouldAnimate = animate && readyRef.current;
    readyRef.current = true;
    setIndicator({ ...next, ready: true, animate: shouldAnimate });
  };

  useLayoutEffect(() => {
    measure(true);
  }, [value, options.length]);

  useEffect(() => {
    const group = groupRef.current;
    if (!group || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(group);
    return () => ro.disconnect();
  }, [value, options.length]);

  return (
    <div
      ref={groupRef}
      role="group"
      aria-label={ariaLabel}
      class="relative inline-flex max-w-full flex-wrap rounded-[22px] sm:rounded-full border border-outline-variant bg-surface-low p-1 gap-1"
    >
      {indicator.ready && (
        <span
          aria-hidden="true"
          style={{
            transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
            width: `${indicator.width}px`,
            height: `${indicator.height}px`,
          }}
          class={`pointer-events-none absolute left-0 top-0 z-0 rounded-full bg-secondary-container shadow-xs ${
            indicator.animate ? 'md-sliding-indicator' : ''
          }`}
        />
      )}
      {options.map(option => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            data-seg-active={selected ? 'true' : undefined}
            onClick={() => onChange(option.value)}
            class={`md-press relative z-10 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors duration-200 cursor-pointer ${
              selected
                ? indicator.ready
                  ? 'text-on-secondary-container'
                  : 'bg-secondary-container text-on-secondary-container shadow-xs'
                : 'text-on-surface-variant hover:bg-surface-container/75 hover:text-on-surface'
            }`}
          >
            {option.icon && <Icon name={option.icon} size={16} />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export interface TabItem<T extends string = string> {
  value: T;
  label: ComponentChildren;
  leading?: ComponentChildren;
  trailing?: ComponentChildren;
  count?: number | string;
  disabled?: boolean;
  title?: string;
}

interface TabsProps<T extends string> {
  items: Array<TabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  variant?: 'primary' | 'secondary';
  ariaLabel: string;
  class?: string;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  variant = 'primary',
  ariaLabel,
  class: className = '',
}: TabsProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);
  const readyRef = useRef(false);
  const [indicator, setIndicator] = useState<{
    left: number;
    width: number;
    ready: boolean;
    animate: boolean;
  }>({ left: 0, width: 0, ready: false, animate: false });
  const isPrimary = variant === 'primary';

  const measureIndicator = (animate: boolean) => {
    const list = listRef.current;
    if (!list) return;
    const activeBtn = list.querySelector<HTMLElement>('[data-tab-active="true"]');
    if (!activeBtn) {
      setIndicator(prev => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const target = isPrimary
      ? activeBtn.querySelector<HTMLElement>('[data-tab-content="true"]') ?? activeBtn
      : activeBtn;
    const listRect = list.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    if (targetRect.width <= 0) return;
    const left = targetRect.left - listRect.left + list.scrollLeft;
    const width = targetRect.width;
    const shouldAnimate = animate && readyRef.current;
    readyRef.current = true;
    setIndicator({ left, width, ready: true, animate: shouldAnimate });
  };

  useLayoutEffect(() => {
    measureIndicator(true);
  }, [value, items.length, variant]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const activeEl = list.querySelector<HTMLElement>('[data-tab-active="true"]');
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    }
  }, [value, items.length]);

  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureIndicator(false));
    ro.observe(list);
    return () => ro.disconnect();
  }, [value, items.length, variant]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const enabled = items.filter(item => !item.disabled);
    if (enabled.length <= 1) return;
    const curIdx = enabled.findIndex(item => item.value === value);
    let nextIdx = curIdx < 0 ? 0 : curIdx;
    if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % enabled.length;
    else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + enabled.length) % enabled.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = enabled.length - 1;
    e.preventDefault();
    const nextItem = enabled[nextIdx];
    if (!nextItem) return;
    onChange(nextItem.value);
    const list = listRef.current;
    const targetBtn = list?.querySelector<HTMLElement>(`[data-tab-value="${CSS.escape(nextItem.value)}"]`);
    targetBtn?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      aria-orientation="horizontal"
      onKeyDown={handleKeyDown}
      class={`md-tabs-scroll relative flex items-stretch overflow-x-auto border-b ${
        isPrimary ? 'border-outline-variant/75' : 'border-outline-variant/50'
      } ${className}`}
    >
      {items.map(item => {
        const selected = item.value === value;
        const countText =
          item.count !== undefined
            ? typeof item.count === 'number'
              ? item.count.toLocaleString()
              : item.count
            : null;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={item.disabled}
            title={item.title}
            data-tab-value={item.value}
            data-tab-active={selected ? 'true' : undefined}
            onClick={() => {
              if (!item.disabled) onChange(item.value);
            }}
            class={`relative inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-colors duration-200 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-offset-[-2px] ${
              isPrimary
                ? `h-11 px-3.5 text-[14px] hover:bg-on-surface/[0.05] ${
                    selected ? 'font-semibold text-primary' : 'font-medium text-on-surface-variant hover:text-on-surface'
                  }`
                : `h-10 px-3.5 text-[13px] hover:bg-on-surface/[0.04] ${
                    selected
                      ? 'font-semibold text-on-surface'
                      : 'font-medium text-on-surface-variant hover:text-on-surface'
                  }`
            }`}
          >
            <span data-tab-content="true" class="relative inline-flex h-full items-center gap-1.5">
              {item.leading}
              <span>{item.label}</span>
              {item.trailing}
              {countText !== null && (
                <span class="text-[11.5px] font-normal tabular-nums opacity-70">{countText}</span>
              )}
              {isPrimary && selected && !indicator.ready && (
                <span
                  aria-hidden="true"
                  class="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] rounded-t-full bg-primary"
                />
              )}
            </span>
            {!isPrimary && selected && !indicator.ready && (
              <span
                aria-hidden="true"
                class="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-primary"
              />
            )}
          </button>
        );
      })}
      {indicator.ready && (
        <span
          aria-hidden="true"
          style={{
            transform: `translate3d(${indicator.left}px, 0, 0)`,
            width: `${indicator.width}px`,
          }}
          class={`pointer-events-none absolute bottom-0 left-0 bg-primary ${
            isPrimary ? 'h-[3px] rounded-t-full' : 'h-[2px]'
          } ${indicator.animate ? 'md-sliding-indicator' : ''}`}
        />
      )}
    </div>
  );
}

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  keywords?: string[];
  group?: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string = string> {
  options: Array<SelectOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  id?: string;
  title?: string;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  size?: 'xs' | 'sm' | 'md';
  shape?: 'rounded' | 'pill';
  mono?: boolean;
  disabled?: boolean;
  class?: string;
  menuClass?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

const SELECT_SIZE_CLS: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'h-7 px-2.5 text-[11.5px] gap-1',
  sm: 'h-9 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-3.5 text-[13.5px] gap-2',
};

export function Select<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  id,
  title,
  placeholder = '请选择',
  searchable,
  searchPlaceholder = '搜索选项…',
  emptyText = '无匹配结果',
  size = 'md',
  shape = 'rounded',
  mono = false,
  disabled = false,
  class: className = '',
  menuClass = '',
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [menuRendered, setMenuRendered] = useState(false);
  const [menuClosing, setMenuClosing] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [pos, setPos] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (open) {
      setMenuClosing(false);
      setMenuRendered(true);
      return;
    }
    if (!menuRendered) return;
    if (prefersReducedMotion()) {
      setMenuRendered(false);
      setMenuClosing(false);
      return;
    }
    setMenuClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setMenuRendered(false);
      setMenuClosing(false);
    }, 150);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open, menuRendered]);

  const showSearch = searchable ?? options.length >= 10;
  const selectedOption = options.find(opt => opt.value === value);

  const filteredOptions = (() => {
    const q = showSearch ? query.trim().toLowerCase() : '';
    if (!q) return options;
    return options.filter(opt => {
      if (opt.label.toLowerCase().includes(q)) return true;
      if (opt.value.toLowerCase().includes(q)) return true;
      if (opt.description?.toLowerCase().includes(q)) return true;
      if (opt.group?.toLowerCase().includes(q)) return true;
      return (opt.keywords ?? []).some(k => k && k.toLowerCase().includes(q));
    });
  })();

  const updatePosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 6;
    const spaceBelow = vh - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const placement: 'bottom' | 'top' = spaceBelow < 220 && spaceAbove > spaceBelow ? 'top' : 'bottom';
    const availableHeight = Math.max(140, Math.min(320, placement === 'bottom' ? spaceBelow : spaceAbove));
    const maxWidth = Math.max(180, Math.min(420, vw - margin * 2));
    const minWidth = Math.min(maxWidth, Math.max(rect.width, size === 'xs' ? 180 : 160));
    const left = Math.max(margin, Math.min(rect.left, vw - minWidth - margin));
    const top = placement === 'bottom' ? rect.bottom + gap : Math.max(margin, rect.top - gap);
    setPos({ top, left, minWidth, maxWidth, maxHeight: availableHeight, placement });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const selIdx = filteredOptions.findIndex(o => o.value === value && !o.disabled);
    setHighlightIdx(selIdx >= 0 ? selIdx : Math.max(0, filteredOptions.findIndex(o => !o.disabled)));
    const frame = requestAnimationFrame(() => {
      if (showSearch) inputRef.current?.focus();
    });
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
      setQuery('');
    };
    const handleReposition = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
      updatePosition();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  useEffect(() => {
    if (highlightIdx >= filteredOptions.length) {
      setHighlightIdx(Math.max(0, filteredOptions.length - 1));
    }
  }, [filteredOptions.length, highlightIdx]);

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    setQuery('');
    if (restoreFocus) triggerRef.current?.focus();
  };

  const commitOption = (opt: SelectOption<T>) => {
    if (opt.disabled) return;
    onChange(opt.value);
    closeMenu(true);
  };

  const moveHighlight = (delta: number) => {
    if (!filteredOptions.length) return;
    let next = highlightIdx;
    for (let i = 0; i < filteredOptions.length; i += 1) {
      next = (next + delta + filteredOptions.length) % filteredOptions.length;
      if (!filteredOptions[next]?.disabled) {
        setHighlightIdx(next);
        return;
      }
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (disabled) return;
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        closeMenu(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else moveHighlight(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) setOpen(true);
      else moveHighlight(-1);
      return;
    }
    if (e.key === 'Home' && open) {
      e.preventDefault();
      const first = filteredOptions.findIndex(o => !o.disabled);
      if (first >= 0) setHighlightIdx(first);
      return;
    }
    if (e.key === 'End' && open) {
      e.preventDefault();
      for (let i = filteredOptions.length - 1; i >= 0; i -= 1) {
        if (!filteredOptions[i]?.disabled) {
          setHighlightIdx(i);
          break;
        }
      }
      return;
    }
    if (e.key === 'Enter' && open) {
      e.preventDefault();
      const target = filteredOptions[highlightIdx];
      if (target && !target.disabled) commitOption(target);
    }
  };

  const shapeCls = shape === 'pill' ? 'rounded-full' : size === 'xs' ? 'rounded-lg' : 'rounded-xl';
  const portalTarget =
    typeof document !== 'undefined' ? (triggerRef.current?.closest('dialog') ?? document.body) : null;

  let lastGroup: string | undefined;

  return (
    <div ref={rootRef} class={`relative inline-block min-w-0 ${className}`} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={title ?? selectedOption?.label}
        disabled={disabled}
        onClick={e => {
          e.stopPropagation();
          if (disabled) return;
          if (open) closeMenu();
          else setOpen(true);
        }}
        class={`flex w-full items-center justify-between border bg-surface-lowest text-left font-medium text-on-surface transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${SELECT_SIZE_CLS[size]} ${shapeCls} ${
          mono ? 'font-mono' : ''
        } ${
          open ? 'border-primary ring-1 ring-primary/25' : 'border-outline-variant hover:border-outline'
        }`}
      >
        <span class="min-w-0 truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        <Icon
          name="chevronDown"
          size={size === 'xs' ? 14 : 16}
          class={`md-chevron shrink-0 text-on-surface-variant ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {menuRendered &&
        pos &&
        portalTarget &&
        createPortal(
          <div
            ref={menuRef}
            onKeyDown={handleKeyDown}
            style={{
              position: 'fixed',
              left: `${pos.left}px`,
              top: `${pos.top}px`,
              minWidth: `${pos.minWidth}px`,
              maxWidth: `${pos.maxWidth}px`,
              transform: pos.placement === 'top' ? 'translateY(-100%)' : undefined,
            }}
            class="z-[90]"
          >
            <div
              data-placement={pos.placement}
              data-state={menuClosing ? 'closing' : 'open'}
              class={`md-menu-panel overflow-hidden rounded-xl border border-outline-variant/75 bg-surface-high shadow-[var(--md-elevation-2)] ${menuClass}`}
            >
              {showSearch && (
                <div class="border-b border-outline-variant/50 p-2">
                  <div class="relative flex items-center">
                    <Icon
                      name="search"
                      size={15}
                      class="pointer-events-none absolute left-2.5 text-on-surface-variant"
                    />
                    <input
                      ref={inputRef}
                      type="search"
                      value={query}
                      aria-label={searchPlaceholder}
                      placeholder={searchPlaceholder}
                      onInput={e => {
                        setQuery((e.target as HTMLInputElement).value);
                        setHighlightIdx(0);
                      }}
                      class="h-8 w-full rounded-lg border border-outline-variant/70 bg-surface-lowest pl-8 pr-7 text-[12.5px] text-on-surface outline-none placeholder:text-on-surface-variant/70 focus:border-primary"
                    />
                    {query && (
                      <button
                        type="button"
                        aria-label="清空搜索"
                        onClick={() => {
                          setQuery('');
                          inputRef.current?.focus();
                        }}
                        class="absolute right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container cursor-pointer"
                      >
                        <Icon name="close" size={14} />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div
                role="listbox"
                aria-label={ariaLabel}
                style={{ maxHeight: `${Math.max(110, pos.maxHeight - (showSearch ? 48 : 8))}px` }}
                class="overflow-y-auto py-1"
              >
                {filteredOptions.length === 0 ? (
                  <div class="px-3 py-4 text-center text-[12.5px] text-on-surface-variant">{emptyText}</div>
                ) : (
                  filteredOptions.map((opt, idx) => {
                    const selected = opt.value === value;
                    const highlighted = idx === highlightIdx;
                    const showGroupHeader = opt.group && opt.group !== lastGroup;
                    if (opt.group) lastGroup = opt.group;
                    return (
                      <div key={`${opt.group ?? ''}::${opt.value}`}>
                        {showGroupHeader && (
                          <div class="px-3 pb-1 pt-2 text-[11px] font-semibold tracking-wide text-on-surface-variant/85">
                            {opt.group}
                          </div>
                        )}
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          disabled={opt.disabled}
                          onMouseEnter={() => {
                            if (!opt.disabled) setHighlightIdx(idx);
                          }}
                          onClick={e => {
                            e.stopPropagation();
                            commitOption(opt);
                          }}
                          class={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            mono ? 'font-mono text-[12px]' : ''
                          } ${
                            selected
                              ? 'bg-secondary-container/80 font-medium text-on-secondary-container'
                              : highlighted
                                ? 'bg-surface-container-highest text-on-surface'
                                : 'text-on-surface hover:bg-surface-container-highest'
                          }`}
                        >
                          <span class="min-w-0 flex-1">
                            <span class="block truncate">{opt.label}</span>
                            {opt.description && (
                              <span class="block truncate font-sans text-[11px] font-normal opacity-75">
                                {opt.description}
                              </span>
                            )}
                          </span>
                          {selected && <Icon name="check" size={16} class="md-check-pop shrink-0 text-primary" />}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          portalTarget,
        )}
    </div>
  );
}

export function SearchableSelect<T extends string = string>(
  props: Omit<SelectProps<T>, 'searchable'>,
) {
  return <Select<T> searchable {...props} class={`w-full sm:w-64 ${props.class ?? ''}`} />;
}

export function LinearProgress({
  value = 0,
  max = 100,
  indeterminate = false,
  label,
  class: className = '',
}: {
  value?: number;
  max?: number;
  indeterminate?: boolean;
  label?: string;
  class?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={indeterminate ? undefined : Math.round(pct)}
      aria-valuemin={indeterminate ? undefined : 0}
      aria-valuemax={indeterminate ? undefined : 100}
      class={`relative h-2 w-full overflow-hidden rounded-full bg-surface-highest ${className}`}
    >
      {indeterminate ? (
        <>
          <span
            aria-hidden="true"
            class="md-linear-indeterminate-1 absolute inset-y-0 rounded-full bg-primary"
          />
          <span
            aria-hidden="true"
            class="md-linear-indeterminate-2 absolute inset-y-0 rounded-full bg-primary"
          />
        </>
      ) : (
        <div
          class="h-full rounded-full bg-primary transition-[width] duration-300 ease-[var(--md-motion-emphasized)]"
          style={{ width: `${pct}%` }}
        />
      )}
    </div>
  );
}

export function CircularProgress({
  size = 24,
  strokeWidth = 3.2,
  label = '加载中',
  class: className = '',
}: {
  size?: number;
  strokeWidth?: number;
  label?: string;
  class?: string;
}) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      style={{ width: `${size}px`, height: `${size}px` }}
      class={`inline-flex shrink-0 items-center justify-center text-primary ${className}`}
    >
      <svg class="md-circular-spinner h-full w-full" viewBox="22 22 44 44" aria-hidden="true">
        <circle
          class="md-circular-arc"
          cx="44"
          cy="44"
          r="18"
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
        />
      </svg>
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  info,
  actions,
  emphasized = false,
}: {
  title: string;
  subtitle?: string;
  info?: { title: string; label?: string; content: ComponentChildren };
  actions?: ComponentChildren;
  emphasized?: boolean;
}) {
  return (
    <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div class="min-w-0">
        <div class="flex items-center gap-1.5">
          <h1
            class={`tracking-tight text-on-surface ${
              emphasized ? 'text-[28px] sm:text-[34px] font-bold leading-tight' : 'text-[24px] sm:text-[28px] font-semibold leading-tight'
            }`}
          >
            {title}
          </h1>
          {info && (
            <InfoDialogButton title={info.title} label={info.label} tooltipPlacement="bottom">
              {info.content}
            </InfoDialogButton>
          )}
        </div>
        {subtitle && <p class="mt-1 text-[14px] text-on-surface-variant">{subtitle}</p>}
      </div>
      {actions && <div class="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Dialog({
  open,
  title,
  onClose,
  class: className = '',
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  class?: string;
  children: ComponentChildren;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (open) {
      setClosing(false);
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (!dialog.open) {
      setClosing(false);
      return;
    }
    if (prefersReducedMotion()) {
      setClosing(false);
      dialog.close();
      return;
    }
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setClosing(false);
      if (dialog.open) dialog.close();
    }, 150);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      class={`md-dialog ${className}`}
      data-closing={closing ? 'true' : undefined}
      aria-label={title}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={e => {
        if (e.target === ref.current) onClose();
      }}
    >
      {(open || closing) && (
        <div class="flex max-h-[calc(100dvh-24px)] flex-col">
          <div class="flex shrink-0 items-center justify-between gap-2 border-b border-outline-variant/60 px-4 py-3 sm:px-5 sm:py-3.5">
            <h2 class="min-w-0 truncate text-[16px] sm:text-[17px] font-semibold text-on-surface">{title}</h2>
            <IconButton icon="close" label="关闭弹窗" showTooltip={false} onClick={onClose} />
          </div>
          <div class="overflow-y-auto p-4 sm:p-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}

const SUPPORTS_TEXT_SECURITY =
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  (CSS.supports('-webkit-text-security', 'disc') || CSS.supports('text-security', 'disc'));

interface SecretInputProps {
  id?: string;
  value: string;
  placeholder?: string;
  masked?: boolean;
  class?: string;
  onInput: (value: string) => void;
  onEnter?: () => void;
}

/**
 * Masked credential input for API keys and sync tokens.
 * Uses `<input type="text">` + CSS `-webkit-text-security: disc` on Chromium/WebKit
 * (falling back to `type="password"` with `autocomplete="one-time-code"` on engines without it)
 * plus password-manager opt-out attributes so leaving the page never triggers "Save password?" prompts.
 */
export function SecretInput({
  id,
  value,
  placeholder,
  masked = true,
  class: className = '',
  onInput,
  onEnter,
}: SecretInputProps) {
  const useCssMask = masked && SUPPORTS_TEXT_SECURITY;
  const inputType = masked && !SUPPORTS_TEXT_SECURITY ? 'password' : 'text';

  return (
    <input
      id={id}
      type={inputType as 'text'}
      value={value}
      placeholder={placeholder}
      autocomplete="one-time-code"
      autocorrect="off"
      autocapitalize="off"
      spellcheck={false}
      data-1p-ignore="true"
      data-lpignore="true"
      data-bwignore="true"
      data-form-type="other"
      onInput={e => onInput((e.target as HTMLInputElement).value)}
      onKeyDown={e => {
        if (e.key === 'Enter' && onEnter) {
          e.preventDefault();
          onEnter();
        }
      }}
      class={`${useCssMask ? 'secret-mask ' : ''}${className}`}
    />
  );
}

export { ChoiceOptionList, type ChoiceOptionItem, type ChoiceOptionListProps } from './ChoiceOptionList';
export {
  PracticeSettingsControls,
  type PracticeSettingsControlsProps,
} from './PracticeSettingsControls';

interface CollapseProps {
  open: boolean;
  lazy?: boolean;
  class?: string;
  innerClass?: string;
  children: ComponentChildren;
}

/**
 * Pure-CSS MD3 smooth height collapse/expand (`grid-template-rows: 0fr <-> 1fr`).
 * Uses no `transform`/`filter` so `position: fixed` descendants (e.g. fullscreen pads) work cleanly.
 */
export function Collapse({
  open,
  lazy = false,
  class: className = '',
  innerClass = '',
  children,
}: CollapseProps) {
  const [mounted, setMounted] = useState(!lazy || open);
  const [shown, setShown] = useState(open);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      if (!mounted) {
        setMounted(true);
        let raf2 = 0;
        const raf1 = requestAnimationFrame(() => {
          raf2 = requestAnimationFrame(() => setShown(true));
        });
        return () => {
          cancelAnimationFrame(raf1);
          if (raf2) cancelAnimationFrame(raf2);
        };
      }
      setShown(true);
      return;
    }
    setShown(false);
  }, [open, mounted]);

  useEffect(() => {
    const el = containerRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (el) el.inert = !open;
  }, [open, mounted]);

  if (!mounted) return null;

  return (
    <div
      ref={containerRef}
      class={`md-collapse ${className}`}
      data-open={shown ? 'true' : 'false'}
      aria-hidden={!open}
    >
      <div class={`md-collapse-inner ${innerClass}`}>{children}</div>
    </div>
  );
}

interface DisclosureProps {
  summary: ComponentChildren;
  defaultOpen?: boolean;
  class?: string;
  summaryClass?: string;
  bodyClass?: string;
  chevronSize?: number;
  children: ComponentChildren;
}

export function Disclosure({
  summary,
  defaultOpen = false,
  class: className = '',
  summaryClass = '',
  bodyClass = '',
  chevronSize = 15,
  children,
}: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div class={className}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        class={`flex w-full cursor-pointer items-center justify-between gap-2 text-left select-none ${summaryClass}`}
      >
        <span class="min-w-0 flex-1">{summary}</span>
        <Icon
          name="chevronDown"
          size={chevronSize}
          class={`md-chevron shrink-0 text-on-surface-variant ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <Collapse open={open} lazy={!defaultOpen}>
        <div class={bodyClass}>{children}</div>
      </Collapse>
    </div>
  );
}
