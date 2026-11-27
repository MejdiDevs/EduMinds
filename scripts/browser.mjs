/** Scripted browser checks with the system Chrome (software WebGL), no browser download. */
import puppeteer from 'puppeteer-core';

export const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome';
export const URL_BASE = process.env.APP_URL ?? 'http://127.0.0.1:5180/';

export async function launch(width = 1500, height = 900, extraArgs = []) {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    protocolTimeout: 1_800_000,
    headless: 'new',
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${width},${height}`, ...extraArgs],
    defaultViewport: { width, height },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return { browser, page, errors };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function open(page, query = '') {
  await page.goto(URL_BASE + query, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.__edu?.store?.getState().snapshot, { timeout: 20000 });
}

export const state = (page) => page.evaluate(() => {
  const s = window.__edu.store.getState();
  return { parts: Object.values(s.layout.parts).map((p) => ({ id: p.id, type: p.type, col: p.col, row: p.row, rot: p.rot })), wires: Object.keys(s.layout.wires), snap: s.snapshot ? { parts: s.snapshot.parts, supply: s.snapshot.supply, messages: s.snapshot.messages.map((m) => m.text) } : null };
});

export const project = (page, id) => page.evaluate((i) => window.__edu.project(i), id);
