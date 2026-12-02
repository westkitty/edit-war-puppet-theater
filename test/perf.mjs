// Playwright performance check: replays the recorded stream at 10x (≈ busy-stream simulation)
// at desktop and phone sizes, measuring frame times, long tasks and console errors.
import { chromium } from 'playwright';
import fs from 'node:fs';
const base = process.env.BASE || 'http://localhost:8765/';
const outDir = process.env.OUT || 'perf-results';
fs.mkdirSync(outDir, { recursive: true });
const sizes = { desktop: { width: 1440, height: 900, dsf: 1 }, phone: { width: 390, height: 844, dsf: 3, mobile: true } };
const MEASURE_MS = Number(process.env.MEASURE_MS || 20000);
const results = {};
const browser = await chromium.launch();
for (const [name, s] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dsf, isMobile: !!s.mobile, hasTouch: !!s.mobile });
  // Don't load real Wikimedia pages from the test: answer diff URLs with a stub.
  await ctx.route(/\/w\/index\.php\?/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>stub diff</title>' }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    window.__long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(e.duration); }).observe({ type: 'longtask', buffered: true });
  });
  await page.goto(base + '?source=replay&rate=10&wiki=all');
  await page.waitForTimeout(4000);
  const m = await page.evaluate(async (ms) => {
    window.__long = [];
    const t0 = performance.now(); const r0 = window.__ewpt.state.received; const agg0 = Object.values(window.__ewpt.theater.aggregated).reduce((a, b) => a + b, 0);
    const frames = []; let last = performance.now(); let maxActors = 0;
    await new Promise((res) => { function f(t) { frames.push(t - last); last = t; maxActors = Math.max(maxActors, window.__ewpt.theater.actors.length); if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
    const el = (performance.now() - t0) / 1000;
    frames.sort((a, b) => a - b);
    const pct = (p) => frames[Math.min(frames.length - 1, Math.floor(frames.length * p))];
    const agg1 = Object.values(window.__ewpt.theater.aggregated).reduce((a, b) => a + b, 0);
    return {
      seconds: +el.toFixed(1), frames: frames.length, avgFps: +(frames.length / el).toFixed(1),
      p50FrameMs: +pct(0.5).toFixed(1), p95FrameMs: +pct(0.95).toFixed(1), p99FrameMs: +pct(0.99).toFixed(1), framesOver50ms: frames.filter((x) => x > 50).length,
      longTasks: window.__long.length, longestTaskMs: +(Math.max(0, ...window.__long)).toFixed(1),
      streamEventsPerSec: +((window.__ewpt.state.received - r0) / el).toFixed(1), sampledOutPerSec: +((agg1 - agg0) / el).toFixed(1),
      maxActorsOnStage: maxActors, actorCap: window.__ewpt.theater.maxActors, counts: { ...window.__ewpt.counts },
      tickerItems: document.querySelectorAll('#ticker li').length,
      tickerLinksOk: [...document.querySelectorAll('#ticker a')].every((a) => /^https:\/\/[^/]+\/w\/index\.php\?(diff=\d+&oldid=\d+|oldid=\d+)$/.test(a.href)),
    };
  }, MEASURE_MS);
  await page.screenshot({ path: `${outDir}/busy-${name}.png` });
  // Slow-motion replay of the last brawl
  const replayed = await page.evaluate(() => { const b = document.getElementById('replay'); if (b.disabled) return false; b.click(); return true; });
  if (replayed) { await page.waitForTimeout(3500); await page.screenshot({ path: `${outDir}/slowmo-${name}.png` }); }
  // Clicking an actor opens its edit
  const pick = await page.evaluate(() => { const t = window.__ewpt.theater; t.replayActor = null; const a = t.actors.find((x) => x.box); if (!a) return null; const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.left + a.box[0] + a.box[2] / 2, y: r.top + a.box[1] + a.box[3] * 0.6, url: a.url }; });
  let clickOpened = null;
  if (pick) {
    const popupP = ctx.waitForEvent('page', { timeout: 4000 }).catch(() => null);
    await page.evaluate(({ x, y }) => { window.__ewpt.theater.paused = true; }, pick);
    const target = await page.evaluate(({ x, y }) => { const r = document.getElementById('stage').getBoundingClientRect(); const a = window.__ewpt.theater.pick(x - r.left, y - r.top); return a ? a.url : null; }, pick);
    await page.mouse.click(pick.x, pick.y);
    const pop = await popupP;
    clickOpened = { expected: target, opened: pop ? pop.url() : null };
    if (pop) await pop.close();
  }
  results[name] = { viewport: `${s.width}x${s.height}@${s.dsf}x`, ...m, slowMoReplayRan: replayed, clickOpened, consoleErrors: errors };
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${outDir}/perf.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
