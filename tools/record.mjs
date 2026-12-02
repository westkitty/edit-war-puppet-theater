// Records a sanitized sample of the public Wikimedia recentchange + revision-tags-change
// streams into an NDJSON fixture for offline replay. Read-only; one connection.
// Usage: node tools/record.mjs <seconds> <outfile>
import fs from 'node:fs';
import { isRevertComment, displayTitle } from '../site/js/classify.js';
const secs = Number(process.argv[2] || 120);
const out = process.argv[3] || 'site/fixtures/recording.ndjson';
const URL_ = 'https://stream.wikimedia.org/v2/stream/mediawiki.recentchange,mediawiki.revision-tags-change';
const UA = 'EditWarPuppetTheater-recorder/1.0 (https://github.com/westkitty/edit-war-puppet-theater) node-fetch';
const IP = /^(\d{1,3}\.){3}\d{1,3}$|^[0-9a-f:]+:[0-9a-f:]*$/i;
function userKind(u) { if (!u) return 'none'; if (IP.test(u)) return 'ip'; if (u.startsWith('~')) return 'temp'; return 'registered'; }
function sanitize(e) {
  if (e.meta?.domain === 'canary') return null;
  if (e.meta?.stream === 'mediawiki.revision-tags-change') {
    return { s: 'tags', wiki: e.database, rev: e.rev_id, tags: e.tags, prior: e.prior_state?.tags || [] };
  }
  if (e.meta?.stream !== 'mediawiki.recentchange') return null;
  // Edit summaries can contain names/IPs ("Reverted edits by …"), so only a revert-like boolean is kept;
  // User/User talk titles are masked.
  const o = { s: 'rc', type: e.type, wiki: e.wiki, server_url: e.server_url, title: displayTitle(e.title, e.namespace), ns: e.namespace, bot: !!e.bot,
    rv: isRevertComment(e.comment), userKind: userKind(e.user), ts: e.timestamp };
  // Registered usernames are public on-wiki, but the recording drops all names (safe default).
  if (e.revision) o.revision = e.revision;
  if (e.length) o.length = e.length;
  if (e.minor) o.minor = true;
  if (e.type !== 'edit' && e.type !== 'new') return null;
  return o;
}
const ws = fs.createWriteStream(out);
const t0 = Date.now(); let n = 0;
const ac = new AbortController(); setTimeout(() => ac.abort(), secs * 1000);
try {
  const res = await fetch(URL_, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ac.signal });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      let e; try { e = JSON.parse(line); } catch { continue; }
      const s = sanitize(e); if (!s) continue;
      s.t = Date.now() - t0; ws.write(JSON.stringify(s) + '\n'); n++;
    }
  }
} catch (err) { if (err.name !== 'AbortError') console.error(err); }
ws.end(); console.log('recorded', n, 'events in', (Date.now() - t0) / 1000, 's ->', out);
