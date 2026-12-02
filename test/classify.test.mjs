import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Classifier, normalize, userKind, diffUrl, isRevertComment } from '../site/js/classify.js';

const rc = (o) => ({ meta: { stream: 'mediawiki.recentchange', domain: 'en.wikipedia.org' }, type: 'edit', wiki: 'enwiki', server_url: 'https://en.wikipedia.org', server_script_path: '/w', title: 'Foo', bot: false, comment: '', user: 'Alice', revision: { old: 1, new: 2 }, ...o });

test('canary events are dropped', () => { assert.equal(normalize(rc({ meta: { domain: 'canary', stream: 'mediawiki.recentchange' } })), null); });
test('diff url', () => {
  assert.equal(normalize(rc({})).url, 'https://en.wikipedia.org/w/index.php?diff=2&oldid=1');
  assert.equal(diffUrl('https://x.org', '/w', 'new', { new: 9 }), 'https://x.org/w/index.php?oldid=9');
});
test('usernames never survive normalization', () => { const n = normalize(rc({ user: '192.168.0.1' })); assert.equal(n.user, undefined); assert.equal(n.userKind, 'ip'); assert.ok(!JSON.stringify(n).includes('192.168')); });
test('user kinds', () => { assert.equal(userKind('2001:db8::1'), 'ip'); assert.equal(userKind('~2025-12345-67'), 'temp'); assert.equal(userKind('Alice'), 'registered'); });
test('revert comments', () => { for (const c of ['Reverted edits by X', 'Undid revision 123', 'rv vandalism', 'Änderungen rückgängig gemacht', '-- revertir']) assert.ok(isRevertComment(c), c); assert.ok(!isRevertComment('fixed typo in convertible')); });

function run(events) { const cues = []; const c = new Classifier({ onCue: (x) => cues.push(x) }); let t = 0; for (const e of events) { c.push(normalize(e), t); t += 100; c.tick(t); } c.tick(t + 5000); return cues; }
test('bot, new and ordinary edits', () => {
  const cues = run([rc({ bot: true, title: 'A', revision: { old: 1, new: 2 } }), rc({ type: 'new', title: 'B', revision: { new: 3 } }), rc({ title: 'C', revision: { old: 3, new: 4 } })]);
  assert.deepEqual(cues.map((c) => c.cue), ['bot', 'new', 'edit']);
});
test('revert by tag join (tag arrives after edit)', () => {
  const cues = run([rc({ title: 'D', revision: { old: 5, new: 6 } }), { meta: { stream: 'mediawiki.revision-tags-change', domain: 'en.wikipedia.org' }, database: 'enwiki', rev_id: 6, tags: ['mw-undo'], prior_state: { tags: [] } }]);
  assert.equal(cues[0].cue, 'revert');
});
test('busy page brawl after 3 edits', () => {
  const cues = run([1, 2, 3].map((i) => rc({ title: 'Hot', revision: { old: i, new: i + 1 } })));
  assert.ok(cues.some((c) => c.cue === 'brawl' && c.count === 3));
});
test('recorded fixture yields every cue type', () => {
  const lines = fs.readFileSync(new URL('../site/fixtures/recording.ndjson', import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const cues = []; const c = new Classifier({ onCue: (x) => cues.push(x) });
  for (const r of lines) { c.push(normalize(r), r.t); c.tick(r.t); } c.tick(1e9);
  const k = {}; cues.forEach((x) => (k[x.cue] = (k[x.cue] || 0) + 1));
  console.log('fixture cues', k);
  for (const t of ['edit', 'bot', 'revert', 'new', 'brawl']) assert.ok(k[t] > 0, t);
  assert.ok(cues.every((x) => /^https:\/\//.test(x.ev.url)));
  assert.ok(!lines.some((l) => 'user' in l || 'performer' in l || 'comment' in l), 'fixture has no usernames or edit summaries');
  assert.ok(!lines.some((l) => (l.ns === 2 || l.ns === 3) && !/name hidden/.test(l.title)), 'user-page titles masked');
});

test('user and user-talk page titles are masked (they contain names or IPs)', () => {
  const a = normalize(rc({ namespace: 2, title: 'Benutzer:Alice/Sandbox' }));
  const b = normalize(rc({ namespace: 3, title: 'User talk:203.0.113.7' }));
  assert.equal(a.title, 'User page (name hidden)'); assert.equal(b.title, 'User talk page (name hidden)');
  assert.ok(!a.url.includes('Alice') && !b.url.includes('203.0'));
});
