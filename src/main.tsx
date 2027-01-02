import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './mobile.css';
import { reportErrors } from './net/telemetry';
import { IS_APP } from './net/server';
import './touch/back';

// Two separate downloads: players never fetch the admin panel, and the panel never loads the 3D engine
const isAdmin = /^\/admin(\/|$)/.test(window.location.pathname);
const Root = isAdmin ? lazy(() => import('./admin/AdminApp.tsx')) : lazy(() => import('./App.tsx'));
if (!isAdmin) reportErrors();
if (!isAdmin && !IS_APP && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Root />
    </Suspense>
  </StrictMode>
);
