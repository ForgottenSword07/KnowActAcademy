import { useEffect, useState } from 'preact/hooks';

export interface ParsedRoute {
  path: string;
  query: URLSearchParams;
  raw: string;
}

export function parseHash(hash: string = typeof location !== 'undefined' ? location.hash : ''): ParsedRoute {
  const raw = hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : '/' + pathPart;
  return {
    path: path === '/' ? '/' : path.replace(/\/+$/, ''),
    query: new URLSearchParams(queryPart),
    raw,
  };
}

export function navigateTo(href: string) {
  const target = href.startsWith('#') ? href : '#' + (href.startsWith('/') ? href : '/' + href);
  if (location.hash === target) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = target;
  }
}

export function useHashRoute(): ParsedRoute {
  const [route, setRoute] = useState<ParsedRoute>(() => parseHash());
  useEffect(() => {
    const onChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
