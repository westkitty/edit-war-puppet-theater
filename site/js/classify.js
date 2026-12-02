// Pure classification logic: turns raw (or sanitized) Wikimedia events into stage cues.
// No DOM access, so it is unit-testable in Node.

export const REVERT_TAGS = new Set(['mw-undo', 'mw-rollback', 'mw-manual-revert']);

// Edit-summary patterns used for reverts on many wikis (English + common localized forms).
export const REVERT_COMMENT = new RegExp([
  '\\brevert(?:ed|ing|s)?\\b', '\\brvv?\\b', '\\bundid\\b', '\\bundo(?:ne)?\\b', '\\brollback\\b', '\\brolled back\\b',
  'rückgängig', 'zurückgesetzt', 'révoqu', 'annulation', 'revertid', 'revertir', 'reversión', 'deshech',
  'ripristin', 'annullat', 'ongedaan', 'teruggedraaid', 'отмен', 'откат', '取り消', '差し戻', '撤销', '撤銷', '回退', '还原', '還原'
].join('|'), 'i');

const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-f]{0,4}(:[0-9a-f]{0,4}){2,7}$/i;
export function userKind(u) {
  if (!u) return 'none';
  if (IPV4.test(u) || IPV6.test(u)) return 'ip';
  if (u.startsWith('~')) return 'temp';
  return 'registered';
}

export function isCanary(e) { return e?.meta?.domain === 'canary'; }

// Normalize a live event OR a sanitized fixture record into a single shape.
// Usernames are intentionally dropped here: nothing downstream can display them.
export function normalize(e) {
  if (!e || isCanary(e)) return null;
  const stream = e.s || (e.meta && e.meta.stream);
  if (stream === 'tags' || stream === 'mediawiki.revision-tags-change') {
    return { kind: 'tags', wiki: e.wiki || e.database, rev: e.rev || e.rev_id, tags: e.tags || [], prior: e.prior || e.prior_state?.tags || [] };
  }
  if (!(stream === 'rc' || stream === 'mediawiki.recentchange')) return null;
  if (e.type !== 'edit' && e.type !== 'new') return null;
  const server = e.server_url || '';
  const script = e.server_script_path || '/w';
  const rev = e.revision || {};
  const ns = e.namespace ?? e.ns ?? 0;
  return {
    kind: 'rc', type: e.type, wiki: e.wiki, server, title: displayTitle(e.title, ns), ns,
    bot: !!e.bot, comment: e.comment != null ? e.comment : (e.rv ? 'revert' : ''), userKind: e.userKind || userKind(e.user),
    revNew: rev.new, revOld: rev.old,
    delta: e.length ? (e.length.new || 0) - (e.length.old || 0) : 0,
    url: diffUrl(server, script, e.type, rev, null),
  };
}

// User (2) and User talk (3) page titles contain a username, IP address or temporary-account name,
// so they are never shown. The link still points to the revision, which carries no name in its URL.
export const USER_NAMESPACES = new Set([2, 3]);
export function displayTitle(title, ns) {
  if (ns === 2) return 'User page (name hidden)';
  if (ns === 3) return 'User talk page (name hidden)';
  return title || '';
}

export function diffUrl(server, script, type, rev, title) {
  if (!server) return null;
  if (type === 'edit' && rev && rev.new && rev.old) return `${server}${script}/index.php?diff=${rev.new}&oldid=${rev.old}`;
  if (rev && rev.new) return `${server}${script}/index.php?oldid=${rev.new}`;
  return `${server}/wiki/${encodeURIComponent((title || '').replace(/ /g, '_'))}`;
}

export function pageUrl(server, title) {
  return `${server}/wiki/${encodeURIComponent((title || '').replace(/ /g, '_'))}`;
}

// Wiki filters for the language/edition picker. Server-side filtering is not supported by
// EventStreams, so filtering happens here.
export const WIKI_FILTERS = {
  allwikipedias: { label: 'All Wikipedias', test: (ev) => /\.wikipedia\.org$/.test(ev.server) },
  all: { label: 'Every Wikimedia project', test: () => true },
  enwiki: { label: 'English Wikipedia' }, dewiki: { label: 'Deutsch' }, frwiki: { label: 'Français' },
  eswiki: { label: 'Español' }, itwiki: { label: 'Italiano' }, jawiki: { label: '日本語' }, ruwiki: { label: 'Русский' },
  zhwiki: { label: '中文' }, ptwiki: { label: 'Português' }, plwiki: { label: 'Polski' }, nlwiki: { label: 'Nederlands' },
  arwiki: { label: 'العربية' }, fawiki: { label: 'فارسی' }, ukwiki: { label: 'Українська' }, hewiki: { label: 'עברית' },
  kowiki: { label: '한국어' }, svwiki: { label: 'Svenska' }, trwiki: { label: 'Türkçe' },
  wikidatawiki: { label: 'Wikidata' }, commonswiki: { label: 'Wikimedia Commons' },
};
export function wikiMatches(filterKey, ev) {
  const f = WIKI_FILTERS[filterKey];
  if (!f) return true;
  return f.test ? f.test(ev) : ev.wiki === filterKey;
}

export function isRevertComment(c) { return REVERT_COMMENT.test(c || ''); }

/**
 * Classifier with state: joins tag events to edits and tracks busy pages.
 * Feed it with push(normalizedEvent, nowMs); it calls onCue(cue) for stage cues.
 * Cues: {cue:'edit'|'bot'|'revert'|'new'|'brawl', ev, ...}
 */
export class Classifier {
  constructor({ onCue, joinMs = 1500, busyWindowMs = 120000, busyCount = 3, brawlCooldownMs = 45000 } = {}) {
    this.onCue = onCue; this.joinMs = joinMs; this.busyWindowMs = busyWindowMs; this.busyCount = busyCount;
    this.brawlCooldownMs = brawlCooldownMs;
    this.pending = new Map();   // wiki:rev -> {ev, due}
    this.tagRevert = new Map(); // wiki:rev -> expiry (tags arrived before the edit)
    this.pages = new Map();     // wiki:title -> [timestamps]
    this.lastBrawl = new Map(); // wiki:title -> ms
    this.stats = { edit: 0, bot: 0, revert: 0, new: 0, brawl: 0 };
  }
  push(ev, now) {
    if (!ev) return;
    if (ev.kind === 'tags') {
      const added = ev.tags.filter((t) => !ev.prior.includes(t));
      if (added.some((t) => REVERT_TAGS.has(t))) {
        const k = ev.wiki + ':' + ev.rev;
        const p = this.pending.get(k);
        if (p) p.ev.revertByTag = true; else this.tagRevert.set(k, now + 10000);
      }
      return;
    }
    const k = ev.wiki + ':' + ev.revNew;
    if (ev.revNew && this.tagRevert.has(k)) { ev.revertByTag = true; this.tagRevert.delete(k); }
    if (ev.revNew) this.pending.set(k, { ev, due: now + this.joinMs });
    else this.emit(ev, now);
  }
  tick(now) {
    for (const [k, p] of this.pending) {
      if (p.due <= now) { this.pending.delete(k); this.emit(p.ev, now); }
    }
    if (this.tagRevert.size > 5000) this.tagRevert.clear();
    for (const [k, exp] of this.tagRevert) if (exp < now) this.tagRevert.delete(k);
  }
  emit(ev, now) {
    const pk = ev.wiki + ':' + ev.title;
    let arr = this.pages.get(pk);
    if (!arr) { arr = []; this.pages.set(pk, arr); }
    arr.push(now);
    while (arr.length && arr[0] < now - this.busyWindowMs) arr.shift();
    if (this.pages.size > 20000) this.prunePages(now);
    let cue;
    if (ev.type === 'new') cue = 'new';
    else if (ev.revertByTag || isRevertComment(ev.comment)) cue = 'revert';
    else if (ev.bot) cue = 'bot';
    else cue = 'edit';
    this.stats[cue]++;
    this.onCue({ cue, ev });
    if (arr.length >= this.busyCount && ev.type !== 'new' && !USER_NAMESPACES.has(ev.ns)) {
      const lb = this.lastBrawl.get(pk) || -Infinity;
      if (now - lb > this.brawlCooldownMs) {
        this.lastBrawl.set(pk, now); this.stats.brawl++;
        this.onCue({ cue: 'brawl', ev, count: arr.length });
      }
    }
  }
  prunePages(now) {
    for (const [k, arr] of this.pages) if (!arr.length || arr[arr.length - 1] < now - this.busyWindowMs) this.pages.delete(k);
  }
}
