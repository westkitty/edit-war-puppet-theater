// Event sources: the live Wikimedia EventStreams feed, or a recorded fixture replay.
import { normalize } from './classify.js';

export const STREAM_URL = 'https://stream.wikimedia.org/v2/stream/mediawiki.recentchange,mediawiki.revision-tags-change';

/**
 * Live source. One EventSource per tab (Wikimedia limits concurrent connections per IP).
 * Browsers cannot set User-Agent or Api-User-Agent on EventSource, and stream.wikimedia.org's
 * CORS policy does not allow an Api-User-Agent header, so the browser's own User-Agent is sent,
 * which the Wikimedia User-Agent policy explicitly accepts for browser-based JS.
 * The connection closes when the tab is hidden or the show is paused.
 */
export class LiveSource {
  constructor(onEvent, onStatus) {
    this.onEvent = onEvent; this.onStatus = onStatus; this.es = null; this.backoff = 2000; this.retryTimer = null;
    this.received = 0;
  }
  start() {
    if (this.es) return;
    clearTimeout(this.retryTimer);
    this.onStatus('connecting');
    const es = new EventSource(STREAM_URL);
    this.es = es;
    es.onopen = () => { this.backoff = 2000; this.onStatus('live'); };
    es.onmessage = (m) => {
      let data; try { data = JSON.parse(m.data); } catch { return; }
      const ev = normalize(data);
      this.received++;
      if (ev) this.onEvent(ev);
    };
    es.onerror = () => {
      // Native EventSource retries by itself (resuming with Last-Event-ID). If it gave up, back off.
      if (es.readyState === EventSource.CLOSED) {
        this.es = null; this.onStatus('retrying');
        this.retryTimer = setTimeout(() => this.start(), this.backoff);
        this.backoff = Math.min(this.backoff * 2, 60000);
      } else this.onStatus('reconnecting');
    };
  }
  stop() { clearTimeout(this.retryTimer); if (this.es) { this.es.close(); this.es = null; } this.onStatus('paused'); }
}

/** Replays a recorded, sanitized NDJSON fixture (site/fixtures/recording.ndjson) at a chosen rate, looping. */
export class ReplaySource {
  constructor(onEvent, onStatus, url = 'fixtures/recording.ndjson') {
    this.onEvent = onEvent; this.onStatus = onStatus; this.url = url; this.records = null; this.rate = 1;
    this.idx = 0; this.clock = 0; this.running = false; this.loops = 0; this.received = 0;
  }
  async load() {
    if (this.records) return;
    this.onStatus('loading recording');
    const txt = await (await fetch(this.url)).text();
    this.records = txt.split('\n').filter(Boolean).map((l) => JSON.parse(l));
    this.duration = this.records.length ? this.records[this.records.length - 1].t : 0;
  }
  async start() { await this.load(); this.running = true; this.onStatus(`replay ×${this.rate}`); }
  stop() { this.running = false; this.onStatus('paused'); }
  setRate(r) { this.rate = r; if (this.running) this.onStatus(`replay ×${r}`); }
  // Advance the replay clock by dt real milliseconds.
  advance(dt) {
    if (!this.running || !this.records || !this.records.length) return;
    this.clock += dt * this.rate;
    let guard = 0;
    while (guard++ < 5000) {
      if (this.idx >= this.records.length) { this.idx = 0; this.clock = 0; this.loops++; break; }
      const r = this.records[this.idx];
      if (r.t > this.clock) break;
      this.idx++; this.received++;
      const ev = normalize(r);
      if (ev) this.onEvent(ev);
    }
  }
}
