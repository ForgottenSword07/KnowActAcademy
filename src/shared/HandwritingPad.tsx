import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { getStroke } from 'perfect-freehand';
import { IconButton, Tooltip } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { deleteInk, loadInk, saveInk, type InkStroke } from '@/infra/ink-store';
import { deleteCloudInk, fetchCloudInk, pushCloudInk } from '@/infra/ink-sync';
import { getInkSyncSession } from '@/infra/sync';

interface HandwritingPadProps {
  questionId: string;
  /** Logical height of the pad in px (non-fullscreen) */
  height?: number;
  /** Label shown in header hint */
  placeholder?: string;
  /** Optional question content rendered at the top in fullscreen mode */
  questionHeader?: ComponentChildren;
  /** Optional callback notified whenever stroke presence changes */
  onInkChange?: (hasInk: boolean) => void;
}

type Tool = 'pen' | 'eraser' | 'pan';

const MIN_SCALE = 0.5;
const MAX_SCALE = 3;
/** Split horizontal pill into left/right vertical MD3 pills when canvas is narrower than this */
const SPLIT_WIDTH_THRESHOLD = 660;

const SIZES = [
  { label: '细', value: 2.5, icon: 'penSize1' as const },
  { label: '中', value: 4.5, icon: 'penSize3' as const },
  { label: '粗', value: 7.5, icon: 'penSize5' as const },
] as const;

function getSvgPathFromStroke(stroke: number[][]): string {
  if (!stroke.length) return '';
  const d = stroke.reduce<Array<string | number>>(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ['M', ...stroke[0], 'Q'],
  );
  d.push('Z');
  return d.join(' ');
}

function strokeOutlinePath(stroke: InkStroke): string {
  const outline = getStroke(stroke.points, {
    size: stroke.size,
    thinning: 0.55,
    smoothing: 0.5,
    streamline: 0.45,
    simulatePressure: !stroke.hasPressure,
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true },
  });
  return getSvgPathFromStroke(outline);
}

function distanceToStroke(x: number, y: number, stroke: InkStroke): number {
  let min = Infinity;
  for (let i = 0; i < stroke.points.length; i++) {
    const [px, py] = stroke.points[i];
    const d = Math.hypot(x - px, y - py);
    if (d < min) min = d;
  }
  return min;
}

function isDarkTheme(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
}

export interface RenderInkOptions {
  /** Use dark canvas background instead of crisp white-paper export (default: false) */
  dark?: boolean;
  /** Maximum output width/height in pixels (default: 1280) */
  maxDim?: number;
  /** Crop tightly around stroke bounding box with padding (default: true) */
  crop?: boolean;
  /** Logical px margin around cropped strokes (default: 24) */
  padding?: number;
}

/**
 * Pure helper to rasterize saved ink strokes to a PNG Data URL.
 * Always defaults to white background + dark ink (`dark: false`) and bounding-box crop
 * so AI vision / OCR models receive high-contrast, token-efficient handwriting snapshots.
 */
export function renderInkToDataUrl(
  strokes: InkStroke[],
  width: number,
  height: number,
  { dark = false, maxDim = 1280, crop = true, padding = 24 }: RenderInkOptions = {},
): string | null {
  if (!strokes.length || typeof document === 'undefined') return null;

  let offsetX = 0;
  let offsetY = 0;
  let logicalW = Math.max(1, width || 720);
  let logicalH = Math.max(1, height || 300);

  if (crop) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of strokes) {
      const r = Math.max(2, (s.size || 4.5) * 0.75);
      for (const [px, py] of s.points) {
        if (px - r < minX) minX = px - r;
        if (py - r < minY) minY = py - r;
        if (px + r > maxX) maxX = px + r;
        if (py + r > maxY) maxY = py + r;
      }
    }
    if (Number.isFinite(minX) && Number.isFinite(minY)) {
      offsetX = minX - padding;
      offsetY = minY - padding;
      logicalW = Math.max(120, Math.ceil(maxX - minX + padding * 2));
      logicalH = Math.max(80, Math.ceil(maxY - minY + padding * 2));
    }
  }

  const baseScale = Math.min(2, maxDim / Math.max(logicalW, logicalH));
  const scale = Math.max(0.25, baseScale);
  const outW = Math.max(1, Math.round(logicalW * scale));
  const outH = Math.max(1, Math.round(logicalH * scale));

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = outW;
  exportCanvas.height = outH;
  const ctx = exportCanvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = dark ? '#111318' : '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.scale(scale, scale);
  ctx.translate(-offsetX, -offsetY);
  ctx.fillStyle = dark ? '#e2e6ef' : '#181c22';

  for (const s of strokes) {
    if (!s.points.length) continue;
    const pathData = strokeOutlinePath(s);
    if (pathData) ctx.fill(new Path2D(pathData));
  }

  return exportCanvas.toDataURL('image/png');
}

export default function HandwritingPad({
  questionId,
  height = 280,
  placeholder = '书写区域',
  questionHeader,
  onInkChange,
}: HandwritingPadProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const cloudTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const activePointerRef = useRef<number | null>(null);
  const currentStrokeRef = useRef<InkStroke | null>(null);
  const panStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [redoStack, setRedoStack] = useState<InkStroke[][]>([]);
  const [tool, setTool] = useState<Tool>('pen');
  const [size, setSize] = useState<number>(4.5);
  const [penOnly, setPenOnly] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [loaded, setLoaded] = useState(false);
  const [savingLabel, setSavingLabel] = useState('');
  const [canvasWidth, setCanvasWidth] = useState(720);
  const [canvasHeight, setCanvasHeight] = useState(height);

  const isSplit = canvasWidth < SPLIT_WIDTH_THRESHOLD;
  const effectiveInlineHeight = isSplit ? Math.max(height, 296) : height;
  const currentSizeMeta = SIZES.find(s => s.value === size) ?? SIZES[1];
  const cycleSize = () => {
    const idx = SIZES.findIndex(s => s.value === size);
    setSize(SIZES[(idx + 1) % SIZES.length].value);
  };

  // Sync non-fullscreen height prop (and ensure enough vertical room when split pills are active).
  useEffect(() => {
    if (!isFullscreen) setCanvasHeight(effectiveInlineHeight);
  }, [effectiveInlineHeight, isFullscreen]);

  // Measure canvas container so canvas renders crisply on desktop, mobile, and fullscreen.
  useEffect(() => {
    const el = canvasBoxRef.current;
    if (!el) return;
    const measure = () => {
      const nextW = Math.max(280, Math.round(el.clientWidth || 720));
      setCanvasWidth(nextW);
      if (isFullscreen) {
        setCanvasHeight(Math.max(240, Math.round(el.clientHeight || window.innerHeight * 0.6)));
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isFullscreen]);

  // Esc exits fullscreen cleanly, and lock background scroll while fullscreen.
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isFullscreen]);

  // Load saved strokes when switching questions (local-first, then pull newer cloud ink if connected).
  useEffect(() => {
    let alive = true;
    dirtyRef.current = false;
    if (cloudTimerRef.current) {
      window.clearTimeout(cloudTimerRef.current);
      cloudTimerRef.current = null;
    }
    setLoaded(false);
    setRedoStack([]);
    setView({ scale: 1, x: 0, y: 0 });
    setSavingLabel('');
    loadInk(questionId).then(localDoc => {
      if (!alive) return;
      setStrokes(localDoc?.strokes ?? []);
      setLoaded(true);

      if (!getInkSyncSession()) return;
      fetchCloudInk(questionId)
        .then(remoteDoc => {
          if (!alive || dirtyRef.current || !remoteDoc) return;
          const localTime = localDoc?.updatedAt ?? 0;
          if (remoteDoc.updatedAt > localTime && remoteDoc.strokes.length > 0) {
            setStrokes(remoteDoc.strokes);
            setSavingLabel('已从云端同步');
            void saveInk(remoteDoc, { preserveUpdatedAt: true });
          }
        })
        .catch(() => {
          /* Keep local-first rendering unaffected if cloud is temporarily unreachable */
        });
    });
    return () => {
      alive = false;
    };
  }, [questionId]);

  // Schedule debounced local persistence + optional incremental cloud sync.
  const scheduleSave = useCallback(
    (nextStrokes: InkStroke[]) => {
      dirtyRef.current = true;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (cloudTimerRef.current) window.clearTimeout(cloudTimerRef.current);
      setSavingLabel('保存中…');
      const targetId = questionId;
      saveTimerRef.current = window.setTimeout(() => {
        saveInk({
          questionId: targetId,
          strokes: nextStrokes,
          width: canvasWidth,
          height: canvasHeight,
          updatedAt: Date.now(),
        }).then(savedDoc => {
          const hasCloud = Boolean(getInkSyncSession());
          setSavingLabel(nextStrokes.length ? (hasCloud ? '待同步云端…' : '已本地保存') : '');
          if (!hasCloud) return;
          cloudTimerRef.current = window.setTimeout(() => {
            pushCloudInk(savedDoc)
              .then(() => {
                setSavingLabel(nextStrokes.length ? '已云端同步' : '');
              })
              .catch(() => {
                setSavingLabel(nextStrokes.length ? '仅本地保存' : '');
              });
          }, 900);
        });
      }, 300);
    },
    [questionId, canvasWidth, canvasHeight],
  );

  // Cleanup pending timers on unmount.
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (cloudTimerRef.current) window.clearTimeout(cloudTimerRef.current);
    };
  }, []);

  // Draw all committed strokes plus active in-progress stroke.
  const redraw = useCallback(
    (committed: InkStroke[], active: InkStroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(canvasWidth * dpr);
      const targetH = Math.round(canvasHeight * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvasWidth, canvasHeight);

      // Apply pan & zoom transform
      ctx.save();
      ctx.translate(view.x, view.y);
      ctx.scale(view.scale, view.scale);

      // Subtle ruled paper lines in logical coordinates
      const dark = isDarkTheme();
      const left = -view.x / view.scale - 64;
      const right = (canvasWidth - view.x) / view.scale + 64;
      const top = Math.floor(-view.y / view.scale / 32) * 32;
      const bottom = (canvasHeight - view.y) / view.scale + 32;

      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(17,24,39,0.06)';
      ctx.lineWidth = 1 / view.scale;
      for (let y = top; y < bottom; y += 32) {
        ctx.beginPath();
        ctx.moveTo(left, y + 0.5);
        ctx.lineTo(right, y + 0.5);
        ctx.stroke();
      }

      // Draw strokes
      ctx.fillStyle = dark ? '#e2e6ef' : '#181c22';
      const drawOne = (s: InkStroke) => {
        if (!s.points.length) return;
        const pathData = strokeOutlinePath(s);
        if (!pathData) return;
        ctx.fill(new Path2D(pathData));
      };

      for (const s of committed) drawOne(s);
      if (active) drawOne(active);
      ctx.restore();
    },
    [canvasWidth, canvasHeight, view],
  );

  useEffect(() => {
    redraw(strokes, currentStrokeRef.current);
  }, [strokes, redraw, isFullscreen]);

  useEffect(() => {
    if (loaded) onInkChange?.(strokes.length > 0);
  }, [loaded, strokes.length, onInkChange]);

  const toPoint = (e: PointerEvent): [number, number, number] => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const x = Math.round(((sx - view.x) / view.scale) * 10) / 10;
    const y = Math.round(((sy - view.y) / view.scale) * 10) / 10;
    const isPen = e.pointerType === 'pen';
    const rawPressure = isPen ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5;
    const p = Math.round(Math.min(1, Math.max(0.05, rawPressure)) * 1000) / 1000;
    return [x, y, p];
  };

  const eraseAt = (x: number, y: number) => {
    const hitRadius = 14 / view.scale;
    setStrokes(prev => {
      const next = prev.filter(s => distanceToStroke(x, y, s) > hitRadius);
      if (next.length !== prev.length) {
        setRedoStack(r => [...r.slice(-24), prev]);
        scheduleSave(next);
      }
      return next;
    });
  };

  const zoomBy = useCallback(
    (factor: number, cx = canvasWidth / 2, cy = canvasHeight / 2) => {
      setView(prev => {
        const nextScale = Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev.scale * factor)) * 100) / 100;
        if (nextScale === prev.scale) return prev;
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: Math.round((cx - (cx - prev.x) * ratio) * 10) / 10,
          y: Math.round((cy - (cy - prev.y) * ratio) * 10) / 10,
        };
      });
    },
    [canvasWidth, canvasHeight],
  );

  // Non-passive wheel listener: wheel/trackpad pans the canvas directly; Ctrl/⌘ + wheel zooms.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = canvas.getBoundingClientRect();
        zoomBy(e.deltaY < 0 ? 1.15 : 0.87, e.clientX - rect.left, e.clientY - rect.top);
        return;
      }
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvasHeight : 1;
      let dx = e.deltaX * unit;
      let dy = e.deltaY * unit;
      if (e.shiftKey && dx === 0) {
        dx = dy;
        dy = 0;
      }
      setView(prev => ({
        ...prev,
        x: Math.round((prev.x - dx) * 10) / 10,
        y: Math.round((prev.y - dy) * 10) / 10,
      }));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [isFullscreen, canvasHeight, zoomBy]);

  const handlePointerDown = (e: PointerEvent) => {
    if (tool === 'pan' || e.button === 1) {
      if (activePointerRef.current !== null) return;
      if (e.button === 1) e.preventDefault();
      canvasRef.current?.setPointerCapture(e.pointerId);
      activePointerRef.current = e.pointerId;
      panStartRef.current = { x: e.clientX, y: e.clientY, ox: view.x, oy: view.y };
      return;
    }

    if (penOnly && e.pointerType !== 'pen') return;
    if (activePointerRef.current !== null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    activePointerRef.current = e.pointerId;

    const pt = toPoint(e);
    if (tool === 'eraser') {
      eraseAt(pt[0], pt[1]);
      return;
    }

    currentStrokeRef.current = {
      points: [pt],
      size,
      hasPressure: e.pointerType === 'pen',
    };
    redraw(strokes, currentStrokeRef.current);
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (activePointerRef.current !== e.pointerId) return;
    if (panStartRef.current) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      setView(prev => ({
        ...prev,
        x: Math.round((panStartRef.current!.ox + dx) * 10) / 10,
        y: Math.round((panStartRef.current!.oy + dy) * 10) / 10,
      }));
      return;
    }

    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
    if (tool === 'eraser') {
      for (const ev of events) {
        const pt = toPoint(ev);
        eraseAt(pt[0], pt[1]);
      }
      return;
    }

    const active = currentStrokeRef.current;
    if (!active) return;
    for (const ev of events) {
      active.points.push(toPoint(ev));
    }
    redraw(strokes, active);
  };

  const handlePointerUp = (e: PointerEvent) => {
    if (activePointerRef.current !== e.pointerId) return;
    const wasPanning = panStartRef.current !== null;
    activePointerRef.current = null;
    panStartRef.current = null;
    if (wasPanning || tool === 'eraser' || tool === 'pan') return;

    const active = currentStrokeRef.current;
    currentStrokeRef.current = null;
    if (!active || active.points.length === 0) return;

    setStrokes(prev => {
      const next = [...prev, active];
      setRedoStack([]);
      scheduleSave(next);
      return next;
    });
  };

  const handleUndo = () => {
    setStrokes(prev => {
      if (!prev.length) return prev;
      const next = prev.slice(0, -1);
      setRedoStack(r => [...r.slice(-24), prev]);
      scheduleSave(next);
      return next;
    });
  };

  const handleRedo = () => {
    setRedoStack(r => {
      if (!r.length) return r;
      const restored = r[r.length - 1];
      setStrokes(restored);
      scheduleSave(restored);
      return r.slice(0, -1);
    });
  };

  const handleClear = () => {
    if (!strokes.length) return;
    dirtyRef.current = true;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    if (cloudTimerRef.current) window.clearTimeout(cloudTimerRef.current);
    setRedoStack(r => [...r.slice(-24), strokes]);
    setStrokes([]);
    void deleteInk(questionId);
    if (getInkSyncSession()) {
      void deleteCloudInk(questionId).catch(() => {});
    }
    setSavingLabel('');
  };

  const handleExportPng = () => {
    const url = renderInkToDataUrl(strokes, canvasWidth, canvasHeight, {
      dark: isDarkTheme(),
      crop: false,
      maxDim: Math.max(canvasWidth, canvasHeight) * 2,
    });
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `zhixing-ink-${questionId}.png`;
    a.click();
  };

  const cursorClass =
    tool === 'pan' ? 'cursor-grab active:cursor-grabbing' : tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair';

  const horizontalToolbar = (
    <div
      role="toolbar"
      aria-label="手写板工具栏"
      class="pointer-events-auto absolute bottom-3 left-1/2 z-10 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-0.5 rounded-full border border-outline-variant/60 bg-surface-high/95 px-2 py-1 text-[12px] shadow-lg backdrop-blur-md"
    >
      <IconButton
        icon="edit"
        label="画笔"
        size={18}
        active={tool === 'pen'}
        onClick={() => setTool('pen')}
        class={`!h-8 !w-8 shrink-0 ${tool === 'pen' ? '!bg-primary !text-on-primary' : ''}`}
      />
      <IconButton
        icon="inkEraser"
        label="橡皮"
        size={18}
        active={tool === 'eraser'}
        onClick={() => setTool('eraser')}
        class={`!h-8 !w-8 shrink-0 ${tool === 'eraser' ? '!bg-primary !text-on-primary' : ''}`}
      />
      <IconButton
        icon="dragPan"
        label="移动画布"
        size={18}
        active={tool === 'pan'}
        onClick={() => setTool('pan')}
        class={`!h-8 !w-8 shrink-0 ${tool === 'pan' ? '!bg-primary !text-on-primary' : ''}`}
      />

      <span class="mx-1 h-4 w-px shrink-0 bg-outline-variant/60" />

      {SIZES.map(opt => (
        <IconButton
          key={opt.value}
          icon={opt.icon}
          label={`笔触粗细：${opt.label}`}
          size={18}
          active={size === opt.value}
          pressed={size === opt.value}
          onClick={() => setSize(opt.value)}
          class="!h-8 !w-8 shrink-0"
        />
      ))}

      <span class="mx-1 h-4 w-px shrink-0 bg-outline-variant/60" />

      <IconButton
        icon="stylusNote"
        label={penOnly ? '仅触控笔（已开启）' : '仅触控笔：忽略手指触控'}
        size={18}
        active={penOnly}
        pressed={penOnly}
        onClick={() => setPenOnly(v => !v)}
        class={`!h-8 !w-8 shrink-0 ${penOnly ? '!bg-tertiary-container !text-on-tertiary-container' : ''}`}
      />

      <span class="mx-1 h-4 w-px shrink-0 bg-outline-variant/60" />

      <IconButton
        icon="zoomOut"
        label="缩小画布"
        size={18}
        onClick={() => zoomBy(0.85)}
        class="!h-8 !w-8 shrink-0"
      />
      <button
        type="button"
        onClick={() => setView({ scale: 1, x: 0, y: 0 })}
        class="md-press h-8 min-w-[42px] shrink-0 rounded-full px-1.5 text-center tabular-nums text-on-surface-variant cursor-pointer hover:bg-surface-container"
        title="重置缩放与平移"
      >
        {Math.round(view.scale * 100)}%
      </button>
      <IconButton
        icon="zoomIn"
        label="放大画布"
        size={18}
        onClick={() => zoomBy(1.18)}
        class="!h-8 !w-8 shrink-0"
      />

      <span class="mx-1 h-4 w-px shrink-0 bg-outline-variant/60" />

      <IconButton
        icon="undo"
        label="撤销"
        size={18}
        disabled={!strokes.length}
        onClick={handleUndo}
        class="!h-8 !w-8 shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
      />
      <IconButton
        icon="redo"
        label="重做"
        size={18}
        disabled={!redoStack.length}
        onClick={handleRedo}
        class="!h-8 !w-8 shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
      />
      <IconButton
        icon="delete"
        label="清空"
        size={18}
        disabled={!strokes.length}
        onClick={handleClear}
        class="!h-8 !w-8 shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
      />
      <IconButton
        icon="exportDownload"
        label="导出 PNG"
        size={18}
        disabled={!strokes.length}
        onClick={handleExportPng}
        class="!h-8 !w-8 shrink-0 !text-primary disabled:opacity-35 disabled:cursor-not-allowed"
      />

      <span class="mx-1 h-4 w-px shrink-0 bg-outline-variant/60" />

      <IconButton
        icon={isFullscreen ? 'fullscreenExit' : 'fullscreen'}
        label={isFullscreen ? '退出全屏' : '全屏画布'}
        size={19}
        active={isFullscreen}
        onClick={() => setIsFullscreen(v => !v)}
        class="!h-8 !w-8 shrink-0"
      />
    </div>
  );

  const splitToolbars = (
    <>
      {/* Left floating pill: drawing tools & fullscreen */}
      <div
        role="toolbar"
        aria-label="绘制工具"
        class="pointer-events-auto absolute left-2.5 top-1/2 z-10 flex max-h-[calc(100%-16px)] -translate-y-1/2 flex-col items-center gap-0.5 overflow-y-auto rounded-full border border-outline-variant/60 bg-surface-high/95 px-1 py-1.5 text-[11px] shadow-lg backdrop-blur-md"
      >
        <IconButton
          icon="edit"
          label="画笔"
          size={18}
          showTooltip={false}
          active={tool === 'pen'}
          onClick={() => setTool('pen')}
          class={`!h-8 !w-8 shrink-0 ${tool === 'pen' ? '!bg-primary !text-on-primary' : ''}`}
        />
        <IconButton
          icon="inkEraser"
          label="橡皮"
          size={18}
          showTooltip={false}
          active={tool === 'eraser'}
          onClick={() => setTool('eraser')}
          class={`!h-8 !w-8 shrink-0 ${tool === 'eraser' ? '!bg-primary !text-on-primary' : ''}`}
        />
        <IconButton
          icon="dragPan"
          label="移动画布"
          size={18}
          showTooltip={false}
          active={tool === 'pan'}
          onClick={() => setTool('pan')}
          class={`!h-8 !w-8 shrink-0 ${tool === 'pan' ? '!bg-primary !text-on-primary' : ''}`}
        />

        <span class="my-0.5 h-px w-4 shrink-0 bg-outline-variant/60" />

        <IconButton
          icon={currentSizeMeta.icon}
          label={`笔触粗细：${currentSizeMeta.label}（点击切换）`}
          size={18}
          showTooltip={false}
          variant="tonal"
          onClick={cycleSize}
          class="!h-8 !w-8 shrink-0"
        />

        <IconButton
          icon="stylusNote"
          label={penOnly ? '仅触控笔（已开启）' : '仅触控笔：忽略手指触控'}
          size={18}
          showTooltip={false}
          active={penOnly}
          pressed={penOnly}
          onClick={() => setPenOnly(v => !v)}
          class={`!h-8 !w-8 shrink-0 ${penOnly ? '!bg-tertiary-container !text-on-tertiary-container' : ''}`}
        />

        <span class="my-0.5 h-px w-4 shrink-0 bg-outline-variant/60" />

        <IconButton
          icon={isFullscreen ? 'fullscreenExit' : 'fullscreen'}
          label={isFullscreen ? '退出全屏' : '全屏画布'}
          size={19}
          showTooltip={false}
          active={isFullscreen}
          onClick={() => setIsFullscreen(v => !v)}
          class="!h-8 !w-8 shrink-0"
        />
      </div>

      {/* Right floating pill: zoom, history & export */}
      <div
        role="toolbar"
        aria-label="视图与操作"
        class="pointer-events-auto absolute right-2.5 top-1/2 z-10 flex max-h-[calc(100%-16px)] -translate-y-1/2 flex-col items-center gap-0.5 overflow-y-auto rounded-full border border-outline-variant/60 bg-surface-high/95 px-1 py-1.5 text-[10px] shadow-lg backdrop-blur-md"
      >
        <IconButton
          icon="zoomIn"
          label="放大画布"
          size={18}
          showTooltip={false}
          onClick={() => zoomBy(1.18)}
          class="!h-8 !w-8 shrink-0"
        />
        <button
          type="button"
          onClick={() => setView({ scale: 1, x: 0, y: 0 })}
          class="md-press flex h-6 w-8 shrink-0 items-center justify-center rounded-full tabular-nums text-on-surface-variant cursor-pointer hover:bg-surface-container"
          title="重置缩放与平移"
        >
          {Math.round(view.scale * 100)}%
        </button>
        <IconButton
          icon="zoomOut"
          label="缩小画布"
          size={18}
          showTooltip={false}
          onClick={() => zoomBy(0.85)}
          class="!h-8 !w-8 shrink-0"
        />

        <span class="my-0.5 h-px w-4 shrink-0 bg-outline-variant/60" />

        <IconButton
          icon="undo"
          label="撤销"
          size={18}
          showTooltip={false}
          disabled={!strokes.length}
          onClick={handleUndo}
          class="!h-8 !w-8 shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
        />
        <IconButton
          icon="redo"
          label="重做"
          size={18}
          showTooltip={false}
          disabled={!redoStack.length}
          onClick={handleRedo}
          class="!h-8 !w-8 shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
        />
        <IconButton
          icon="delete"
          label="清空"
          size={18}
          showTooltip={false}
          disabled={!strokes.length}
          onClick={handleClear}
          class="!h-8 !w-8 shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
        />
        <IconButton
          icon="exportDownload"
          label="导出 PNG"
          size={18}
          showTooltip={false}
          disabled={!strokes.length}
          onClick={handleExportPng}
          class="!h-8 !w-8 shrink-0 !text-primary disabled:opacity-35 disabled:cursor-not-allowed"
        />
      </div>
    </>
  );

  const body = (
    <div
      ref={containerRef}
      class={
        isFullscreen
          ? 'fixed inset-0 z-[100] flex h-dvh w-screen flex-col gap-2.5 bg-surface p-3 sm:p-4'
          : 'space-y-1.5'
      }
    >
      {isFullscreen && questionHeader && (
        <div class="max-h-[26vh] shrink-0 overflow-y-auto rounded-2xl border border-outline-variant/60 bg-surface-lowest px-4 py-3 text-[15px] leading-relaxed">
          {questionHeader}
        </div>
      )}

      <div
        ref={canvasBoxRef}
        style={isFullscreen ? undefined : { height: `${effectiveInlineHeight}px` }}
        class={`relative overflow-hidden rounded-2xl border border-outline-variant/70 bg-surface-lowest ${
          isFullscreen ? 'flex-1 min-h-0 w-full' : 'w-full'
        }`}
      >
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', touchAction: 'none' }}
          class={`block select-none ${cursorClass}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
        {loaded && strokes.length === 0 && (
          <div
            class={`pointer-events-none absolute inset-0 flex items-center justify-center text-center text-[13px] text-on-surface-variant/60 ${
              isSplit ? 'px-14' : 'px-4 pb-10'
            }`}
          >
            {placeholder}
          </div>
        )}
        {(strokes.length > 0 || savingLabel) && (
          <div
            class={`absolute top-2.5 z-10 inline-flex items-center gap-1.5 rounded-full bg-surface-container/85 px-2.5 py-0.5 text-[11px] text-on-surface-variant backdrop-blur-sm ${
              isSplit ? 'left-1/2 -translate-x-1/2' : 'right-3'
            }`}
          >
            {strokes.length > 0 && <span class="tabular-nums pointer-events-none">{strokes.length} 笔</span>}
            {savingLabel && (
              <Tooltip label={savingLabel} placement="bottom">
                <span class="inline-flex items-center text-on-surface-variant" aria-label={savingLabel}>
                  <Icon
                    name={
                      savingLabel.includes('云端同步') && !savingLabel.includes('待')
                        ? 'cloudDone'
                        : savingLabel.includes('中') || savingLabel.includes('待')
                          ? 'refresh'
                          : 'save'
                    }
                    size={14}
                  />
                </span>
              </Tooltip>
            )}
          </div>
        )}
        {isSplit ? splitToolbars : horizontalToolbar}
      </div>
    </div>
  );

  if (isFullscreen && typeof document !== 'undefined') {
    return createPortal(body, document.body);
  }
  return body;
}
