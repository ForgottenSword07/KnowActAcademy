import type { IconName } from '@/registry/types';

interface IconProps {
  name: IconName;
  size?: number;
  class?: string;
}

export function Icon({ name, size = 20, class: className = '' }: IconProps) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.9,
    'stroke-linecap': 'round' as const,
    'stroke-linejoin': 'round' as const,
    class: className,
    'aria-hidden': true as const,
  };

  switch (name) {
    case 'apps':
      /* Material Symbols: apps */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M240-160q-33 0-56.5-23.5T160-240q0-33 23.5-56.5T240-320q33 0 56.5 23.5T320-240q0 33-23.5 56.5T240-160Zm240 0q-33 0-56.5-23.5T400-240q0-33 23.5-56.5T480-320q33 0 56.5 23.5T600-240q0 33-23.5 56.5T480-160Zm240 0q-33 0-56.5-23.5T640-240q0-33 23.5-56.5T720-320q33 0 56.5 23.5T800-240q0 33-23.5 56.5T720-160ZM240-400q-33 0-56.5-23.5T160-480q0-33 23.5-56.5T240-560q33 0 56.5 23.5T320-480q0 33-23.5 56.5T240-400Zm240 0q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T600-480q0 33-23.5 56.5T480-400Zm240 0q-33 0-56.5-23.5T640-480q0-33 23.5-56.5T720-560q33 0 56.5 23.5T800-480q0 33-23.5 56.5T720-400ZM240-640q-33 0-56.5-23.5T160-720q0-33 23.5-56.5T240-800q33 0 56.5 23.5T320-720q0 33-23.5 56.5T240-640Zm240 0q-33 0-56.5-23.5T400-720q0-33 23.5-56.5T480-800q33 0 56.5 23.5T600-720q0 33-23.5 56.5T480-640Zm240 0q-33 0-56.5-23.5T640-720q0-33 23.5-56.5T720-800q33 0 56.5 23.5T800-720q0 33-23.5 56.5T720-640Z" />
        </svg>
      );
    case 'bookmark':
      return (
        <svg {...props}>
          <path d="M6 4a2 2 0 012-2h8a2 2 0 012 2v17l-6-4-6 4V4z" />
        </svg>
      );
    case 'bookmarkFill':
      return (
        <svg {...props} fill="currentColor">
          <path d="M6 4a2 2 0 012-2h8a2 2 0 012 2v17l-6-4-6 4V4z" />
        </svg>
      );
    case 'chart':
      return (
        <svg {...props}>
          <path d="M4 20h16" />
          <path d="M7 16v-5M12 16V8M17 16v-8" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3.5 2" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...props}>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </svg>
      );
    case 'fileText':
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
          <path d="M14 2v6h6M8 13h8M8 17h6" />
        </svg>
      );
    case 'headphones':
      return (
        <svg {...props}>
          <path d="M4 13a8 8 0 0116 0" />
          <rect x="3" y="13" width="4" height="7" rx="1.5" />
          <rect x="17" y="13" width="4" height="7" rx="1.5" />
        </svg>
      );
    case 'grid':
      return (
        <svg {...props}>
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <path d="M4 10h16M4 15h16M10 4v16" />
        </svg>
      );
    case 'history':
      return (
        <svg {...props}>
          <path d="M3 12a9 9 0 103-6.7L3 8" />
          <path d="M3 3.5V8h4.5" />
          <path d="M12 7.5v4.5l3 2" />
        </svg>
      );
    case 'star':
      return (
        <svg {...props}>
          <path d="M12 3l2.8 5.6 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.1l1.1-6.2L3 9.5l6.2-.9L12 3z" />
        </svg>
      );
    case 'starFill':
      return (
        <svg {...props} fill="currentColor">
          <path d="M12 3l2.8 5.6 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.1l1.1-6.2L3 9.5l6.2-.9L12 3z" />
        </svg>
      );
    case 'home':
      return (
        <svg {...props}>
          <path d="M3 10.5L12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 001 1h4.5v-6h3v6H18a1 1 0 001-1V9.5" />
        </svg>
      );
    case 'play':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M10 8.5l6 3.5-6 3.5v-7z" />
        </svg>
      );
    case 'book':
      return (
        <svg {...props}>
          <path d="M4 5.5A2.5 2.5 0 016.5 3H20v16H6.5A2.5 2.5 0 004 21.5v-16z" />
          <path d="M4 19a2.5 2.5 0 012.5-2.5H20" />
        </svg>
      );
    case 'calculate':
      return (
        <svg {...props}>
          <rect x="4" y="3" width="16" height="18" rx="3" />
          <path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2" />
        </svg>
      );
    case 'database':
      return (
        <svg {...props}>
          <ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" />
          <path d="M4.5 5.5v6.5c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8V5.5" />
          <path d="M4.5 12v6.5c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8V12" />
        </svg>
      );
    case 'download':
      return (
        <svg {...props}>
          <path d="M12 4v11m0 0l-4-4m4 4l4-4" />
          <path d="M5 19h14" />
        </svg>
      );
    case 'upload':
      return (
        <svg {...props}>
          <path d="M12 15V4m0 0l-4 4m4-4l4 4" />
          <path d="M5 19h14" />
        </svg>
      );
    case 'tune':
      return (
        <svg {...props}>
          <path d="M4 7h10M18 7h2M4 17h2M10 17h10M4 12h4M12 12h8" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="10" cy="12" r="2" />
          <circle cx="8" cy="17" r="2" />
        </svg>
      );
    case 'info':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 16v-4M12 8h.01" />
        </svg>
      );
    case 'sparkle':
      return (
        <svg {...props}>
          <path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3z" />
          <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z" />
        </svg>
      );
    case 'search':
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
      );
    case 'sun':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M4.5 12h-2M21.5 12h-2M6.2 6.2L4.8 4.8M19.2 19.2l-1.4-1.4M17.8 6.2l1.4-1.4M4.8 19.2l1.4-1.4" />
        </svg>
      );
    case 'moon':
      return (
        <svg {...props}>
          <path d="M20 14.5A8 8 0 019.5 4a7 7 0 1010.5 10.5z" />
        </svg>
      );
    case 'monitor':
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8 20h8M12 16v4" />
        </svg>
      );
    case 'check':
      return (
        <svg {...props}>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      );
    case 'close':
      return (
        <svg {...props}>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      );
    case 'arrowRight':
      return (
        <svg {...props}>
          <path d="M5 12h14m0 0l-5-5m5 5l-5 5" />
        </svg>
      );
    case 'arrowLeft':
      return (
        <svg {...props}>
          <path d="M19 12H5m0 0l5-5m-5 5l5 5" />
        </svg>
      );
    case 'warning':
      return (
        <svg {...props}>
          <path d="M12 3.5l9.5 16.5H2.5L12 3.5z" />
          <path d="M12 10v4.5M12 17.5h.01" />
        </svg>
      );
    case 'wifiOff':
      return (
        <svg {...props}>
          <path d="M3 3l18 18" />
          <path d="M8.5 16.5a5 5 0 017 0" />
          <path d="M5 12.5a10 10 0 015.5-2.9M16.5 10.8a10 10 0 012.5 1.7" />
          <circle cx="12" cy="19.5" r="0.8" fill="currentColor" />
        </svg>
      );
    case 'refresh':
      return (
        <svg {...props}>
          <path d="M20 12a8 8 0 11-2.3-5.6L20 8.5" />
          <path d="M20 4v4.5h-4.5" />
        </svg>
      );
    case 'plus':
      return (
        <svg {...props}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case 'trash':
      return (
        <svg {...props}>
          <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
        </svg>
      );
    case 'menu':
      return (
        <svg {...props}>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      );
    case 'layers':
      return (
        <svg {...props}>
          <path d="M12 3l9 5-9 5-9-5 9-5z" />
          <path d="M3 13l9 5 9-5M3 17.5l9 5 9-5" />
        </svg>
      );
    case 'edit':
      /* Material Symbols: edit */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z" />
        </svg>
      );
    case 'inkEraser':
      /* Material Symbols: ink_eraser */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M690-240h190v80H610l80-80Zm-500 80-85-85q-23-23-23.5-57t22.5-58l440-456q23-24 56.5-24t56.5 23l199 199q23 23 23 57t-23 57L520-160H190Zm296-80 314-322-198-198-442 456 64 64h262Zm-6-240Z" />
        </svg>
      );
    case 'dragPan':
      /* Material Symbols: drag_pan */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M480-80 310-250l57-57 73 73v-206H235l73 72-58 58L80-480l169-169 57 57-72 72h206v-206l-73 73-57-57 170-170 170 170-57 57-73-73v206h206l-73-72 57-57 170 170-170 170-57-57 73-73H520v206l73-73 57 57L480-80Z" />
        </svg>
      );
    case 'undo':
      /* Material Symbols: undo */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M280-200v-80h284q63 0 109.5-40T720-420q0-60-46.5-100T564-560H312l104 104-56 56-200-200 200-200 56 56-104 104h252q97 0 166.5 63T800-420q0 94-69.5 157T564-200H280Z" />
        </svg>
      );
    case 'redo':
      /* Material Symbols: redo */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M396-200q-97 0-166.5-63T160-420q0-94 69.5-157T396-640h252L544-744l56-56 200 200-200 200-56-56 104-104H396q-63 0-109.5 40T240-420q0 60 46.5 100T396-280h284v80H396Z" />
        </svg>
      );
    case 'delete':
      /* Material Symbols: delete */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z" />
        </svg>
      );
    case 'exportDownload':
      /* Material Symbols: download */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z" />
        </svg>
      );
    case 'fullscreen':
      /* Material Symbols: fullscreen */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M120-120v-200h80v120h120v80H120Zm520 0v-80h120v-120h80v200H640ZM120-640v-200h200v80H200v120h-80Zm640 0v-120H640v-80h200v200h-80Z" />
        </svg>
      );
    case 'fullscreenExit':
      /* Material Symbols: fullscreen_exit */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M240-120v-120H120v-80h200v200h-80Zm400 0v-200h200v80H720v120h-80ZM120-640v-80h120v-120h80v200H120Zm520 0v-200h80v120h120v80H640Z" />
        </svg>
      );
    case 'zoomIn':
      /* Material Symbols: add */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z" />
        </svg>
      );
    case 'zoomOut':
      /* Material Symbols: remove */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M200-440v-80h560v80H200Z" />
        </svg>
      );
    case 'chevronDown':
      return (
        <svg {...props}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      );
    case 'formatListNumbered':
      /* Material Symbols: format_list_numbered */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M120-80v-60h100v-30h-60v-60h60v-30H120v-60h120q17 0 28.5 11.5T280-280v40q0 17-11.5 28.5T240-200q17 0 28.5 11.5T280-160v40q0 17-11.5 28.5T240-80H120Zm0-280v-100q0-17 11.5-28.5T160-500h60v-40H120v-60h120q17 0 28.5 11.5T280-560v60q0 17-11.5 28.5T240-460h-60v40h100v60H120Zm60-280v-180h-60v-60h120v240h-60ZM360-160v-80h480v80H360Zm0-280v-80h480v80H360Zm0-280v-80h480v80H360Z" />
        </svg>
      );
    case 'shuffle':
      /* Material Symbols: shuffle */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M560-160v-80h104L537-367l57-57 126 126v-102h80v240H560Zm-344 0-56-56 504-504H560v-80h240v240h-80v-104L216-160Zm151-377L160-744l56-56 207 207-56 56Z" />
        </svg>
      );
  }
}
