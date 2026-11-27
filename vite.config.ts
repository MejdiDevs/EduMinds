import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Fills the service worker's version and precache list from what the build actually produced. */
function swPlugin() {
  return {
    name: 'eduminds-sw',
    apply: 'build' as const,
    closeBundle() {
      const dist = join(process.cwd(), 'dist');
      const files: string[] = [];
      const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push('/' + relative(dist, p).split('\\').join('/')); } };
      walk(dist);
      // not precached: the vision engine (13 MB, cached on first use or on request), source maps, the service worker itself,
      // and font subsets for scripts this French app never shows
      const list = ['/', ...files.filter((f) => !f.startsWith('/vendor/') && !f.endsWith('.map') && f !== '/sw.js' && !/-(cyrillic|cyrillic-ext|greek|vietnamese)-/.test(f))];
      const version = Date.now().toString(36);
      const path = join(dist, 'sw.js');
      writeFileSync(path, readFileSync(path, 'utf8').replaceAll("'__VERSION__'", JSON.stringify(version)).replaceAll('__PRECACHE__', JSON.stringify(list)));
    },
  };
}

/**
 * Phone diagnostics (dev and preview servers only, never in the built files): the workbench posts its tracking state to /__diag and
 * each report is appended to shots/phone-diag.log, so a problem seen on the phone can be read here.
 */
function diagPlugin() {
  const handler = (req: { method?: string; url?: string; on: (e: string, f: (c?: Buffer) => void) => void }, res: { statusCode: number; end: () => void }, next: () => void) => {
    if (req.url !== '/__diag' || req.method !== 'POST') return next();
    let body = '';
    req.on('data', (c) => { body += c?.toString() ?? ''; if (body.length > 20000) body = body.slice(0, 20000); });
    req.on('end', () => { try { mkdirSync('shots', { recursive: true }); appendFileSync('shots/phone-diag.log', `${new Date().toISOString()} ${body}\n`); } catch { /* ignore */ } res.statusCode = 204; res.end(); });
  };
  return {
    name: 'eduminds-diag',
    configureServer(s: { middlewares: { use: (f: typeof handler) => void } }) { s.middlewares.use(handler); },
    configurePreviewServer(s: { middlewares: { use: (f: typeof handler) => void } }) { s.middlewares.use(handler); },
  };
}

export default defineConfig({
  plugins: [react(), swPlugin(), diagPlugin()],
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0') },
  worker: { format: 'es' },
  // two separate entries: the AR app (index.html) and the standalone card table (table.html)
  build: { rollupOptions: { input: { main: 'index.html', table: 'table.html' } } },
  // reachable through an HTTPS tunnel for the phone camera
  server: { allowedHosts: ['.trycloudflare.com', '.loca.lt', '.ngrok-free.app'] },
  preview: { allowedHosts: ['.trycloudflare.com', '.loca.lt', '.ngrok-free.app'] },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as never);
