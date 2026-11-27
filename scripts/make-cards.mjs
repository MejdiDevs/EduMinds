/** Rewrites the cards/ folder from the card catalogue: npm run cards  (also runs before dev, test and build). */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', 'cards');
// the catalogue is TypeScript: load it through Vite's module loader
const vite = await createServer({ configFile: false, root: join(here, '..'), logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
let files;
try { files = await (await vite.ssrLoadModule('/scripts/cards-lib.mjs')).buildCardsFolder(); } finally { await vite.close(); }

mkdirSync(root, { recursive: true });
let written = 0, removed = 0;
for (const [name, content] of files) {
  const path = join(root, name);
  if (!existsSync(path) || readFileSync(path, 'utf8') !== content) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, content); written++; }
}
const walk = (dir, rel = '') => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { walk(join(dir, e.name), r); if (!readdirSync(join(dir, e.name)).length) rmSync(join(dir, e.name), { recursive: true }); }
    else if (!files.has(r) && !r.endsWith('.pdf')) { rmSync(join(dir, e.name)); removed++; } // the PDF is made by cards:pdf and kept
  }
};
walk(root);
// the app shows the same cards: keep a copy of the SVGs in public/cards
const pub = join(here, '..', 'public', 'cards');
mkdirSync(pub, { recursive: true });
for (const [name, content] of files) if (name.endsWith('.svg') && (!existsSync(join(pub, name)) || readFileSync(join(pub, name), 'utf8') !== content)) { mkdirSync(dirname(join(pub, name)), { recursive: true }); writeFileSync(join(pub, name), content); }
for (const f of readdirSync(pub, { recursive: true })) if (!files.has(f) && !readdirSync(pub, { recursive: true }).some((g) => g.startsWith(`${f}/`))) rmSync(join(pub, f));
console.log(`cards/: ${files.size} files up to date (${written} written, ${removed} removed)`);
