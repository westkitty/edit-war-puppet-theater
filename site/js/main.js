import { Classifier, WIKI_FILTERS, wikiMatches } from './classify.js';
import { LiveSource, ReplaySource } from './source.js';
import { Theater, CUE_LABEL, truncate } from './theater.js';
import { Sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const sfx = new Sfx();
const theater = new Theater($('stage'), { sfx });
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  wiki: params.get('wiki') && WIKI_FILTERS[params.get('wiki')] ? params.get('wiki') : 'allwikipedias',
  source: params.get('source') === 'replay' ? 'replay' : 'live',
  paused: false, received: 0, shown: 0, firstCueAt: null, startedAt: performance.now(),
};

// ----- controls -----
const wikiSel = $('wiki');
for (const [k, f] of Object.entries(WIKI_FILTERS)) { const o = document.createElement('option'); o.value = k; o.textContent = f.label + (f.test ? '' : ` (${k})`); wikiSel.append(o); }
wikiSel.value = state.wiki;
wikiSel.onchange = () => { state.wiki = wikiSel.value; theater.queue.length = 0; };
$('speed').onchange = (e) => { theater.speed = Number(e.target.value); };
if (reduced) { theater.calm = true; theater.speed = 0.5; $('speed').value = '0.5'; $('calm').setAttribute('aria-pressed', 'true'); }
$('calm').onclick = (e) => { theater.calm = !theater.calm; e.currentTarget.setAttribute('aria-pressed', String(theater.calm)); };
$('mute').onclick = (e) => {
  const muted = !sfx.muted; sfx.setMuted(muted);
  e.currentTarget.setAttribute('aria-pressed', String(muted)); e.currentTarget.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
};
$('pause').onclick = (e) => {
  state.paused = !state.paused; theater.paused = state.paused;
  e.currentTarget.setAttribute('aria-pressed', String(state.paused)); e.currentTarget.textContent = state.paused ? '▶ Resume' : '⏸ Pause';
  if (state.paused) src.stop(); else src.start();
};
$('replay').onclick = () => theater.replayLastBrawl();
const rateSel = $('rate');
if (params.get('rate')) { const r = params.get('rate'); if (![...rateSel.options].some((o) => o.value === r)) rateSel.append(new Option(r + '×', r)); rateSel.value = r; }
rateSel.onchange = () => src.setRate && src.setRate(Number(rateSel.value));
const sourceSel = $('source'); sourceSel.value = state.source;
sourceSel.onchange = () => { state.source = sourceSel.value; switchSource(); };

// ----- status -----
function setStatus(s) { const el = $('status'); el.textContent = s; el.className = 'status' + (s === 'live' ? ' live' : ''); }

// ----- ticker (throttled DOM writes) -----
const ticker = $('ticker'); let tickTimes = [];
function addTicker(cue) {
  const now = performance.now();
  tickTimes = tickTimes.filter((t) => t > now - 1000);
  const important = cue.cue !== 'edit' && cue.cue !== 'bot';
  if (tickTimes.length >= (important ? 8 : 4)) return;
  tickTimes.push(now);
  const li = document.createElement('li');
  const k = document.createElement('span'); k.className = 'k ' + cue.cue; k.textContent = CUE_LABEL[cue.cue] + (cue.cue === 'brawl' ? ` ×${cue.count}` : '');
  const w = document.createElement('span'); w.className = 'w'; w.textContent = cue.ev.wiki;
  const a = document.createElement('a'); a.href = cue.ev.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = cue.ev.title;
  a.title = `${CUE_LABEL[cue.cue]}: ${cue.ev.title} (${cue.ev.wiki}); opens the actual edit`;
  li.append(k, w, a); ticker.prepend(li);
  while (ticker.childElementCount > 40) ticker.lastElementChild.remove();
}

// ----- pipeline -----
const counts = { edit: 0, bot: 0, revert: 0, new: 0, brawl: 0 };
const classifier = new Classifier({
  onCue(cue) {
    if (!cue.ev.url) return;
    counts[cue.cue]++; state.shown++;
    if (state.firstCueAt == null) state.firstCueAt = performance.now();
    theater.admit(cue, performance.now());
    addTicker(cue);
    if (cue.cue === 'brawl') $('replay').disabled = false;
  },
});
function onEvent(ev) {
  state.received++;
  if (ev.kind === 'rc' && !wikiMatches(state.wiki, ev)) return;
  classifier.push(ev, performance.now());
}

let src;
function switchSource() {
  if (src) src.stop();
  src = state.source === 'replay' ? new ReplaySource(onEvent, setStatus) : new LiveSource(onEvent, setStatus);
  if (src.setRate) src.setRate(Number(rateSel.value));
  $('rateWrap').hidden = state.source !== 'replay';
  if (!state.paused) src.start();
}
switchSource();

// Close the live connection while the tab is hidden (be kind to the shared service).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) src.stop(); else if (!state.paused) src.start();
});

// ----- pointer: hover tooltip + click to open the actual edit -----
const canvas = $('stage'), tip = $('tip');
function pos(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
canvas.addEventListener('pointermove', (e) => {
  const [x, y] = pos(e); const a = theater.pick(x, y); theater.hover = a;
  canvas.style.cursor = a ? 'pointer' : 'default';
  if (!a) { tip.hidden = true; return; }
  tip.hidden = false; tip.replaceChildren();
  const b = document.createElement('b'); b.textContent = CUE_LABEL[a.cue]; tip.append(b, ` · ${a.ev.wiki}`, document.createElement('br'), truncate(a.ev.title, 80), document.createElement('br'));
  const s = document.createElement('small'); s.textContent = 'Click to open the edit'; tip.append(s);
  const r = canvas.getBoundingClientRect();
  tip.style.left = Math.min(x + 14, r.width - 290) + 'px'; tip.style.top = Math.max(4, y - 70) + 'px';
});
canvas.addEventListener('pointerleave', () => { tip.hidden = true; theater.hover = null; });
canvas.addEventListener('click', (e) => {
  const [x, y] = pos(e); const a = theater.pick(x, y);
  if (a && a.url) window.open(a.url, '_blank', 'noopener');
});

// ----- main loop -----
let lastT = performance.now(), statT = 0;
function loop(t) {
  const dt = t - lastT; lastT = t;
  if (src && src.advance && !state.paused) src.advance(Math.min(dt, 250));
  classifier.tick(t);
  theater.frame(t);
  if (t - statT > 1000) {
    statT = t;
    const agg = Object.values(theater.aggregated).reduce((a, b) => a + b, 0);
    $('backstage').textContent = `backstage: ${agg.toLocaleString()}`;
    $('stats').textContent = `events received ${state.received.toLocaleString()} · cast ${state.shown.toLocaleString()} (edits ${counts.edit}, bots ${counts.bot}, reverts ${counts.revert}, new pages ${counts.new}, brawls ${counts.brawl}) · on stage ${theater.actors.length} · ${theater.fps().toFixed(0)} fps`;
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Test hook (read-only metrics for the Playwright checks).
window.__ewpt = { theater, state, counts, classifier, get source() { return src; } };
