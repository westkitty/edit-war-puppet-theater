// Short live-session check against the real Wikimedia stream (read-only, one connection).
import { chromium } from 'playwright';
import fs from 'node:fs';
const url = process.env.URL || 'http://localhost:8765/';
const outDir = process.env.OUT || 'perf-results'; fs.mkdirSync(outDir, { recursive: true });
const SECS = Number(process.env.SECS || 30);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route(/\/w\/index\.php\?/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'stub' }));
const p = await ctx.newPage();
const errors = []; p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('pageerror', (e) => errors.push(String(e)));
const t0 = Date.now(); await p.goto(url);
await p.waitForSelector('#ticker li a', { timeout: 30000 });
const firstEditSec = (Date.now() - t0) / 1000;
await p.waitForTimeout(SECS * 1000);
await p.screenshot({ path: `${outDir}/live-desktop.png` });
const r = await p.evaluate(() => ({ status: document.getElementById('status').textContent, received: window.__ewpt.state.received, counts: window.__ewpt.counts,
  fps: window.__ewpt.theater.fps(), links: [...document.querySelectorAll('#ticker a')].slice(0, 5).map((a) => ({ title: a.textContent, href: a.href })) }));
console.log(JSON.stringify({ firstEditSec, ...r, errors }, null, 2));
fs.writeFileSync(`${outDir}/live.json`, JSON.stringify({ url, firstEditSec, ...r, errors }, null, 2));
await b.close();
