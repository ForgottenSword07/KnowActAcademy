import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import './styles/tokens.css';
import { bootstrapApp, useAppState } from './state/store';
import { matchFeature } from './registry';
import type { FeaturePageProps } from './registry/types';
import { AppShell } from './shell/AppShell';
import { navigateTo, useHashRoute } from './shell/router';
import { Card } from './design-system/components';

const componentCache = new Map<string, ComponentType<FeaturePageProps>>();

function App() {
  const appState = useAppState();
  const route = useHashRoute();
  const feature = matchFeature(route.path);
  const [Page, setPage] = useState<ComponentType<FeaturePageProps> | null>(() => componentCache.get(feature.id) ?? null);
  const [loadErr, setLoadErr] = useState('');

  useEffect(() => {
    void bootstrapApp();
  }, []);

  useEffect(() => {
    setLoadErr('');
    const cached = componentCache.get(feature.id);
    if (cached) {
      setPage(() => cached);
      return;
    }
    let cancelled = false;
    setPage(null);
    feature
      .load()
      .then(mod => {
        componentCache.set(feature.id, mod.default);
        if (!cancelled) setPage(() => mod.default);
      })
      .catch(err => {
        if (!cancelled) setLoadErr(err?.message || '页面加载失败');
      });
    return () => {
      cancelled = true;
    };
  }, [feature.id]);

  if (!appState.ready) {
    return (
      <div class="min-h-dvh bg-surface text-on-surface flex flex-col items-center justify-center gap-4 p-6">
        <div class="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-on-primary text-[26px] font-bold">
          知
        </div>
        <p class="text-[14px] text-on-surface-variant">正在加载知行学习题库…</p>
      </div>
    );
  }

  let content;
  if (feature.requiresBank && appState.bankError) {
    content = (
      <Card>
        <h2 class="text-[16px] font-semibold text-error">题库加载失败</h2>
        <p class="mt-2 text-[14px] text-on-surface-variant">{appState.bankError.message}</p>
      </Card>
    );
  } else if (loadErr) {
    content = (
      <Card>
        <p class="text-[14px] text-error">{loadErr}</p>
      </Card>
    );
  } else if (!Page) {
    content = (
      <div class="py-12 text-center text-[14px] text-on-surface-variant">页面加载中…</div>
    );
  } else {
    content = <Page path={route.path} query={route.query} navigate={navigateTo} />;
  }

  return (
    <AppShell appState={appState} routePath={route.path}>
      {content}
    </AppShell>
  );
}

const mount = document.getElementById('app');
if (mount) render(<App />, mount);
