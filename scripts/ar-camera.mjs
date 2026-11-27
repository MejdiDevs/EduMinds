/** The real getUserMedia path with Chrome's fake camera (no markers in view), plus a phone-sized layout. */
import assert from 'node:assert/strict';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots';
const { browser, page, errors } = await launch(390, 844, ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']);
await page.emulate({ viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36' });
await page.goto(URL_BASE + '#/ar', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__ar, { timeout: 20000 });
await page.screenshot({ path: `${out}/ar-phone-start.png` });
const btn = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Démarrer la caméra')));
await btn.asElement().click();
await page.waitForFunction(() => window.__ar.useAr.getState().status === 'running', { timeout: 15000 });
await page.waitForFunction(() => document.querySelector('.ar-hint'), { timeout: 60000 });
const s = await page.evaluate(() => { const st = window.__ar.useAr.getState(); const v = document.querySelector('video'); return { status: st.status, kind: st.sourceKind, mat: st.tracked > 0, cards: st.cardIds.length, video: [v.videoWidth, v.videoHeight, v.readyState], hint: document.querySelector('.ar-hint')?.textContent }; });
console.log(JSON.stringify(s));
assert.equal(s.status, 'running');
assert.equal(s.kind, 'camera');
assert.ok(s.video[0] > 0 && s.video[2] >= 2, 'the video element receives frames');
assert.ok(/cartes/.test(s.hint ?? ''), 'asks to point the camera at the cards when none is visible');
console.log('ok   getUserMedia -> <video> -> detection loop runs; with no card in view the page asks to point at the cards');
await page.screenshot({ path: `${out}/ar-phone-running.png` });
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)));
await browser.close();
