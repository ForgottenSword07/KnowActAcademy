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
      /* Material Symbols: bookmark */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M200-120v-640q0-33 23.5-56.5T280-840h400q33 0 56.5 23.5T760-760v640L480-240 200-120Zm80-122 200-86 200 86v-518H280v518Zm0-518h400-400Z" />
        </svg>
      );
    case 'bookmarkFill':
      /* Material Symbols: bookmark (filled) */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M200-120v-640q0-33 23.5-56.5T280-840h400q33 0 56.5 23.5T760-760v640L480-240 200-120Z" />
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
    case 'installApp':
      return (
        <svg {...props}>
          <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
          <path d="M12 7v6.5m0 0l-2.4-2.4M12 13.5l2.4-2.4" />
          <path d="M10 18.5h4" />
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
      /* Material Symbols: info */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M440-280h80v-240h-80v240Zm40-320q17 0 28.5-11.5T520-640q0-17-11.5-28.5T480-680q-17 0-28.5 11.5T440-640q0 17 11.5 28.5T480-600Zm0 520q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z" />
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
      /* Material Symbols: menu */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M120-240v-80h720v80H120Zm0-200v-80h720v80H120Zm0-200v-80h720v80H120Z" />
        </svg>
      );
    case 'menuOpen':
      /* Material Symbols: menu_open */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M120-240v-80h520v80H120Zm664-40L584-480l200-200 56 56-144 144 144 144-56 56ZM120-440v-80h400v80H120Zm0-200v-80h520v80H120Z" />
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
    case 'visibility':
      /* Material Symbols: visibility */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M480-320q75 0 127.5-52.5T660-500q0-75-52.5-127.5T480-680q-75 0-127.5 52.5T300-500q0 75 52.5 127.5T480-320Zm0-72q-45 0-76.5-31.5T372-500q0-45 31.5-76.5T480-608q45 0 76.5 31.5T588-500q0 45-31.5 76.5T480-392Zm0 192q-146 0-266-81.5T40-500q54-137 174-218.5T480-800q146 0 266 81.5T920-500q-54 137-174 218.5T480-200Zm0-300Zm0 220q113 0 207.5-59.5T832-500q-50-101-144.5-160.5T480-720q-113 0-207.5 59.5T128-500q50 101 144.5 160.5T480-280Z" />
        </svg>
      );
    case 'playArrow':
      /* Material Symbols: play_arrow */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M320-200v-560l440 280-440 280Zm80-280Zm0 134 210-134-210-134v268Z" />
        </svg>
      );
    case 'draw':
      /* Material Symbols: draw */
      return (
        <svg {...props} viewBox="0 0 24 24" stroke="none" fill="currentColor">
          <path d="M4,21V16.75L17.18,3.6q0.3-0.3 0.68-0.45T18.6,3Q19,3 19.36,3.15T20,3.6L21.4,5q0.3,0.27 0.45,0.64T22,6.4q0,0.38-0.15,0.75T21.4,7.82L8.25,21H4Zm2-2H7.4l9.83-9.8l-0.7-0.72L15.8,7.77L6,17.6V19ZM20,6.43L18.58,5L20,6.43ZM16.53,8.48L15.8,7.77L17.23,9.2l-0.7-0.72ZM14,21q1.85,0 3.43-0.93T19,17.5q0-0.9-0.47-1.55t-1.28-1.13L15.78,16.3q0.58,0.25 0.9,0.55T17,17.5q0,0.57-0.91,1.04T14,19q-0.42,0-0.71,0.29T13,20t0.29,0.71T14,21ZM4.58,13.35l1.5-1.5q-0.5-0.2-0.79-0.41T5,11q0-0.3 0.45-0.6t1.9-0.92q2.2-0.95 2.93-1.72Q11,6.97 11,6q0-1.38-1.1-2.19T7,3Q5.88,3 4.99,3.4T3.63,4.38Q3.35,4.7 3.4,5.1T3.78,5.75Q4.1,6.02 4.5,5.97Q4.9,5.93 5.18,5.65Q5.53,5.3 5.95,5.15T7,5Q8.03,5 8.51,5.3T9,6Q9,6.35 8.56,6.64T6.55,7.65q-2,0.88-2.78,1.59T3,11q0,0.8 0.43,1.36t1.15,0.99Z" />
        </svg>
      );
    case 'editNote':
      /* Material Symbols: edit_note */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M160-400v-80h280v80H160Zm0-160v-80h440v80H160Zm0-160v-80h440v80H160Zm360 560v-123l221-220q9-9 20-13t22-4q12 0 23 4.5t20 13.5l37 37q8 9 12.5 20t4.5 22q0 11-4 22.5T863-380L643-160H520Zm300-263-37-37 37 37ZM580-220h38l121-122-18-19-19-18-122 121v38Zm141-141-19-18 37 37-18-19Z" />
        </svg>
      );
    case 'stylus':
      /* Material Symbols: stylus */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="m200-120-80-80 340-520 160-160q35-35 85-35t85 35q35 35 35 85t-35 85L630-550 200-120Zm80-80 296-296-64-64-288 440 56-80Zm348-348 106-106q12-12 12-28t-12-28q-12-12-28-12t-28 12L572-604l56 56Z" />
        </svg>
      );
    case 'stylusNote':
      /* Material Symbols: stylus_note */
      return (
        <svg {...props} viewBox="0 0 24 24" stroke="none" fill="currentColor">
          <path d="M12.48,16.83l8.38-8.38l-1.3-1.3l-8.38,8.38l1.3,1.3ZM5.95,19q-2.5-0.13-3.73-1.05T1,15.28q0-1.63 1.34-2.64t3.71-1.21q0.97-0.07 1.46-0.31Q8,10.88 8,10.45Q8,9.8 7.26,9.48T4.83,9L5,7Q7.58,7.2 8.79,8.04T10,10.45q0,1.32-0.96,2.07q-0.96,0.75-2.84,0.9q-1.6,0.13-2.4,0.59T3,15.28q0,0.87 0.7,1.26T6.05,17l-0.1,2Zm7,0.18L8.83,15.05L18.38,5.5Q18.88,5 19.56,5t1.19,0.5L22.5,7.25Q23,7.75 23,8.44T22.5,9.63l-9.55,9.55ZM8.98,20q-0.42,0.1-0.75-0.23T8,19.02l0.83-3.97l4.13,4.13L8.98,20Z" />
        </svg>
      );
    case 'penSize1':
      /* Material Symbols: pen_size_1 */
      return (
        <svg {...props} viewBox="0 -960 960 960" fill="none" stroke="currentColor" stroke-width={54} stroke-linecap="round">
          <line x1="200" y1="-200" x2="760" y2="-760" />
        </svg>
      );
    case 'penSize3':
      /* Material Symbols: pen_size_3 */
      return (
        <svg {...props} viewBox="0 -960 960 960" fill="none" stroke="currentColor" stroke-width={112} stroke-linecap="round">
          <line x1="200" y1="-200" x2="760" y2="-760" />
        </svg>
      );
    case 'penSize5':
      /* Material Symbols: pen_size_5 */
      return (
        <svg {...props} viewBox="0 -960 960 960" fill="none" stroke="currentColor" stroke-width={182} stroke-linecap="round">
          <line x1="200" y1="-200" x2="760" y2="-760" />
        </svg>
      );
    case 'flag':
      /* Material Symbols: flag */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M200-120v-680h360l16 80h224v400H520l-16-80H280v280h-80Zm300-440Zm86 160h134v-240H510l-16-80H280v240h290l16 80Z" />
        </svg>
      );
    case 'flagFill':
      /* Material Symbols: flag (filled) */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M200-120v-680h360l16 80h224v400H520l-16-80H280v280h-80Z" />
        </svg>
      );
    case 'lightbulb':
      /* Material Symbols: lightbulb */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M480-80q-33 0-56.5-23.5T400-160h160q0 33-23.5 56.5T480-80ZM320-200v-80h320v80H320Zm10-120q-69-41-109.5-110T180-580q0-125 87.5-212.5T480-880q125 0 212.5 87.5T780-580q0 81-40.5 150T630-320H330Zm24-80h252q45-32 69.5-79T700-580q0-92-64-156t-156-64q-92 0-156 64t-64 156q0 54 24.5 101t69.5 79Zm126 0Z" />
        </svg>
      );
    case 'factCheck':
      /* Material Symbols: fact_check */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M160-120q-33 0-56.5-23.5T80-200v-560q0-33 23.5-56.5T160-840h640q33 0 56.5 23.5T880-760v560q0 33-23.5 56.5T800-120H160Zm0-80h640v-560H160v560Zm40-120h200v-80H200v80Zm382-80 198-198-57-57-141 142-57-57-56 57 113 113Zm-382-80h200v-80H200v80Zm0-160h200v-80H200v80Zm-40 440v-560 560Z" />
        </svg>
      );
    case 'taskAlt':
      /* Material Symbols: task_alt */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="m424-296 282-282-56-56-226 226-114-114-56 56 170 170Zm56 216q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z" />
        </svg>
      );
    case 'contentCopy':
      /* Material Symbols: content_copy */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M360-240q-33 0-56.5-23.5T280-320v-480q0-33 23.5-56.5T360-880h360q33 0 56.5 23.5T800-800v480q0 33-23.5 56.5T720-240H360Zm0-80h360v-480H360v480ZM200-80q-33 0-56.5-23.5T120-160v-560h80v560h440v80H200Zm160-240v-480 480Z" />
        </svg>
      );
    case 'settings':
      /* Material Symbols: settings */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="m370-80-16-128q-13-5-24.5-12T307-235l-119 50L78-375l103-78q-1-7-1-13.5v-27q0-6.5 1-13.5L78-585l110-190 119 50q11-8 23-15t24-12l16-128h220l16 128q13 5 24.5 12t22.5 15l119-50 110 190-103 78q1 7 1 13.5v27q0 6.5-2 13.5l103 78-110 190-118-50q-11 8-23 15t-24 12L590-80H370Zm70-80h79l14-106q31-8 57.5-23.5T639-327l99 41 39-68-86-65q5-14 7-29.5t2-31.5q0-16-2-31.5t-7-29.5l86-65-39-68-99 42q-22-23-48.5-38.5T533-694l-13-106h-79l-14 106q-31 8-57.5 23.5T321-633l-99-41-39 68 86 64q-5 15-7 30t-2 32q0 16 2 31t7 30l-86 65 39 68 99-42q22 23 48.5 38.5T427-266l13 106Zm42-180q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Zm-2-140Z" />
        </svg>
      );
    case 'image':
      /* Material Symbols: image */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm40-80h480L570-480 450-320l-90-120-120 160Zm-40 80v-560 560Z" />
        </svg>
      );
    case 'checkCircle':
      /* Material Symbols: check_circle */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="m424-296 282-282-56-56-226 226-114-114-56 56 170 170Zm56 216q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z" />
        </svg>
      );
    case 'cancel':
      /* Material Symbols: cancel */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="m336-280 144-144 144 144 56-56-144-144 144-144-56-56-144 144-144-144-56 56 144 144-144 144 56 56ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z" />
        </svg>
      );
    case 'radioButtonUnchecked':
      /* Material Symbols: radio_button_unchecked */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z" />
        </svg>
      );
    case 'save':
      /* Material Symbols: save */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M840-680v480q0 33-23.5 56.5T760-120H200q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h480l160 160Zm-80 34L646-760H200v560h560v-446ZM480-240q50 0 85-35t35-85q0-50-35-85t-85-35q-50 0-85 35t-35 85q0 50 35 85t85 35ZM240-560h360v-160H240v160Zm-40-86v446-560 114Z" />
        </svg>
      );
    case 'cloudDone':
      /* Material Symbols: cloud_done */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M260-160q-91 0-155.5-63T40-377q0-78 47-139t123-78q25-92 100-149t170-57q117 0 198.5 81.5T760-520q69 8 114.5 59.5T920-340q0 75-52.5 127.5T740-160H260Zm0-80h480q42 0 71-29t29-71q0-42-29-71t-71-29h-60v-80q0-83-58.5-141.5T480-720q-83 0-141.5 58.5T280-520h-20q-58 0-99 41t-41 99q0 58 41 99t99 41Zm178-102 226-226-57-57-169 169-85-85-57 57 142 142Zm42-138Z" />
        </svg>
      );
    case 'help':
      /* Material Symbols: help */
      return (
        <svg {...props} viewBox="0 -960 960 960" stroke="none" fill="currentColor">
          <path d="M478-240q21 0 35.5-14.5T528-290q0-21-14.5-35.5T478-340q-21 0-35.5 14.5T428-290q0 21 14.5 35.5T478-240Zm-36-154h74q0-33 7.5-52t42.5-52q26-26 41-49.5t15-56.5q0-56-41-86t-97-30q-57 0-92.5 30T342-618l66 26q5-18 22.5-39t53.5-21q32 0 48 17.5t16 38.5q0 20-12 37.5T506-526q-44 39-54 59t-10 73Zm38 314q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z" />
        </svg>
      );
  }
}
