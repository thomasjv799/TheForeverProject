import { defineConfig, loadEnv, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/**
 * API mode (VITE_DATA_SOURCE=api) calls /api/v1 on this origin. This proxy
 * forwards it to FOREVER_API_URL and signs the requests in with
 * FOREVER_SESSION, a `forever_session` cookie copied from a browser signed in
 * there. Both stay in this Node process: neither is VITE_-prefixed, so
 * neither reaches the browser bundle. Origin is rewritten to the API's own,
 * which its cross-site write check allows. With FOREVER_SESSION unset or
 * empty the browser's own cookies go through, so Google sign-in works as on
 * the Worker. /privacy is the API's page too (ADR 0005), so the sign-in
 * screen's link works here as well.
 */
function apiProxy(env: Record<string, string>): Record<string, ProxyOptions> | undefined {
  const target = env.FOREVER_API_URL;
  if (!target) return undefined;
  const origin = new URL(target).origin;
  const forward: ProxyOptions = {
    target: origin,
    changeOrigin: true,
    secure: true,
    configure: proxy => {
      proxy.on('proxyReq', req => {
        req.setHeader('origin', origin);
        req.setHeader('user-agent', 'forever-variant-a');
        if (env.FOREVER_SESSION) req.setHeader('cookie', `forever_session=${env.FOREVER_SESSION}`);
      });
    },
  };
  return { '/api': forward, '/privacy': forward };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxy = apiProxy(env);
  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@mock': path.resolve(import.meta.dirname, '../../shared/mock'),
        '@api': path.resolve(import.meta.dirname, '../../shared/api'),
        '@data': path.resolve(import.meta.dirname, '../../shared/data'),
      },
    },
    server: { fs: { allow: [path.resolve(import.meta.dirname, '../..')] }, proxy },
    preview: { proxy },
    build: { chunkSizeWarningLimit: 1500 },
  };
});
