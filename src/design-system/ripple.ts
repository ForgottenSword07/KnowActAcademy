const RIPPLE_SELECTOR = [
  'button:not(:disabled)',
  '[role="button"]:not([aria-disabled="true"])',
  '[role="menuitem"]:not([aria-disabled="true"])',
  '[role="menuitemradio"]:not([aria-disabled="true"])',
  '[role="tab"]:not([aria-disabled="true"])',
  '.md-press:not(:disabled)',
  '.md-nav-indicator',
  'summary',
  'a[href][class*="rounded-"]',
  '[data-ripple]',
].join(', ');

const MIN_VISIBLE_MS = 130;
const FADE_OUT_MS = 260;

let installed = false;

function isReducedMotion(): boolean {
  if (typeof document === 'undefined') return true;
  if (document.documentElement.dataset.motion === 'reduced') return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isDisabled(el: HTMLElement): boolean {
  if ('disabled' in el && Boolean((el as HTMLButtonElement).disabled)) return true;
  return el.getAttribute('aria-disabled') === 'true';
}

function findRippleHost(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const host = target.closest(RIPPLE_SELECTOR);
  if (!(host instanceof HTMLElement)) return null;
  if (host.hasAttribute('data-no-ripple') || isDisabled(host)) return null;
  if (host.tagName === 'INPUT' || host.tagName === 'TEXTAREA' || host.tagName === 'SELECT') return null;
  return host;
}

function ensureLayer(host: HTMLElement): HTMLElement {
  const computed = getComputedStyle(host);
  if (computed.position === 'static') {
    host.setAttribute('data-ripple-host', '');
  }

  let layer = host.querySelector<HTMLElement>(':scope > .md-ripple-layer');
  if (!layer) {
    layer = document.createElement('span');
    layer.className = 'md-ripple-layer';
    layer.setAttribute('aria-hidden', 'true');
    host.appendChild(layer);
  }
  return layer;
}

function cleanupLayerIfEmpty(layer: HTMLElement): void {
  if (layer.isConnected && layer.childElementCount === 0) {
    layer.remove();
  }
}

function spawnRipple(host: HTMLElement, clientX: number | null, clientY: number | null): () => void {
  const rect = host.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return () => {};

  const x = clientX === null ? rect.width / 2 : Math.max(0, Math.min(rect.width, clientX - rect.left));
  const y = clientY === null ? rect.height / 2 : Math.max(0, Math.min(rect.height, clientY - rect.top));
  const radius = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));
  const size = Math.max(24, Math.ceil(radius * 2));

  const layer = ensureLayer(host);
  const wave = document.createElement('span');
  wave.className = 'md-ripple-wave';
  wave.style.width = `${size}px`;
  wave.style.height = `${size}px`;
  wave.style.left = `${x - size / 2}px`;
  wave.style.top = `${y - size / 2}px`;

  layer.appendChild(wave);

  // Trigger layout so the scale transition starts cleanly from 0
  void wave.offsetWidth;
  wave.classList.add('is-active');

  const startedAt = performance.now();
  let released = false;

  const removeWave = () => {
    if (wave.isConnected) wave.remove();
    cleanupLayerIfEmpty(layer);
  };

  return () => {
    if (released) return;
    released = true;
    const elapsed = performance.now() - startedAt;
    const wait = Math.max(0, MIN_VISIBLE_MS - elapsed);

    const startFade = () => {
      if (!wave.isConnected) {
        cleanupLayerIfEmpty(layer);
        return;
      }
      wave.classList.add('is-leaving');
      window.setTimeout(removeWave, FADE_OUT_MS);
    };

    if (wait > 0) {
      window.setTimeout(startFade, wait);
    } else {
      startFade();
    }
  };
}

export function installGlobalRipple(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  document.addEventListener(
    'pointerdown',
    (event: PointerEvent) => {
      if (event.button !== 0 || isReducedMotion()) return;
      const host = findRippleHost(event.target);
      if (!host) return;

      const release = spawnRipple(host, event.clientX, event.clientY);
      const pointerId = event.pointerId;

      const onEnd = (endEvent: Event) => {
        if ('pointerId' in endEvent && (endEvent as PointerEvent).pointerId !== pointerId) return;
        cleanup();
        release();
      };

      const cleanup = () => {
        window.removeEventListener('pointerup', onEnd, true);
        window.removeEventListener('pointercancel', onEnd, true);
        window.removeEventListener('blur', onEnd);
        host.removeEventListener('pointerleave', onEnd);
      };

      window.addEventListener('pointerup', onEnd, true);
      window.addEventListener('pointercancel', onEnd, true);
      window.addEventListener('blur', onEnd);
      host.addEventListener('pointerleave', onEnd);
    },
    { passive: true },
  );

  document.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.repeat || isReducedMotion()) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const host = findRippleHost(event.target);
    if (!host) return;

    const release = spawnRipple(host, null, null);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('keyup', finish, true);
      window.removeEventListener('blur', finish);
      release();
    };

    window.addEventListener('keyup', finish, true);
    window.addEventListener('blur', finish);
    window.setTimeout(finish, 360);
  });
}
