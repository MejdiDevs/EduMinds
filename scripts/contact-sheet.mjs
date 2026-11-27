/** Lays the screenshots of a folder out on contact sheets (6 phones each). usage: node scripts/contact-sheet.mjs [dir] */
import { readdirSync, readFileSync } from 'node:fs';
import { launch, sleep } from './browser.mjs';

const dir = process.argv[2] ?? 'shots/all';
const all = readdirSync(dir).filter((f) => /^\d\d-.*\.png$/.test(f)).sort();
const files = all.filter((f) => !f.includes('-land'));
const lands = all.filter((f) => f.includes('-land'));
const label = (f) => f.replace(/^\d+-/, '').replace(/\.png$/, '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const { browser, page } = await launch(1100, 1200);
const per = 6;
for (let k = 0; k * per < files.length; k++) {
  const chunk = files.slice(k * per, k * per + per);
  const html = `<body style="margin:0;background:#efe3cf;font-family:system-ui,sans-serif;display:grid;grid-template-columns:repeat(${per / 2},300px);gap:26px;padding:28px;width:max-content">${chunk.map((f) => `<figure style="margin:0"><img src="data:image/png;base64,${readFileSync(`${dir}/${f}`).toString('base64')}" style="width:300px;border-radius:30px;box-shadow:0 14px 34px rgba(60,30,0,.3);display:block"><figcaption style="text-align:center;margin-top:12px;font-weight:600;color:#0b132b;font-size:15px">${label(f)}</figcaption></figure>`).join('')}</body>`;
  await page.setContent(html); await sleep(500);
  await (await page.$('body')).screenshot({ path: `${dir}/sheet-${k + 1}.png` });
  console.log('sheet', k + 1);
}
if (lands.length) { // landscape screens (VR) get wider frames, two per row
  const html = `<body style="margin:0;background:#efe3cf;font-family:system-ui,sans-serif;display:grid;grid-template-columns:repeat(2,560px);gap:26px;padding:28px;width:max-content">${lands.map((f) => `<figure style="margin:0"><img src="data:image/png;base64,${readFileSync(`${dir}/${f}`).toString('base64')}" style="width:560px;border-radius:26px;box-shadow:0 14px 34px rgba(60,30,0,.3);display:block"><figcaption style="text-align:center;margin-top:12px;font-weight:600;color:#0b132b;font-size:15px">${label(f)}</figcaption></figure>`).join('')}</body>`;
  await page.setViewport({ width: 1300, height: 1200 }); await page.setContent(html); await sleep(500);
  await (await page.$('body')).screenshot({ path: `${dir}/sheet-paysage.png` }); console.log('sheet paysage');
}
await browser.close();
