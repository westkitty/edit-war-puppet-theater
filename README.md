# 🎭 Edit War Puppet Theater

**Live:** https://westkitty.github.io/edit-war-puppet-theater/

Wikipedia's real-time public edit stream, performed as a puppet show. Every figure on stage is a real,
public change to a Wikimedia wiki, and every figure, booth, banner and ticker line links to the actual edit.

| On stage | What it means | How it's detected |
| --- | --- | --- |
| Marionette crossing the stage | Ordinary edit | `type: "edit"`, not a bot, not a revert |
| Clockwork figure with a wind-up key | Bot edit | the stream's `bot` flag |
| Sword duel (one puppet falls) | Revert | `mw-undo` / `mw-rollback` / `mw-manual-revert` tag on the new revision (joined from `mediawiki.revision-tags-change`), or a revert-style edit summary (English + common localized forms) |
| Little booth whose curtains open | New page | `type: "new"` |
| Dust-cloud brawl with a title banner | Busy page | 3+ edits to the same page within 2 minutes (45 s cooldown per page) |

Controls: edition picker (client-side wiki filter), animation speed (¼× to 4×), live stream or recorded sample
(with replay rate up to 10×), pause, sound on/off (off by default), **slow-motion replay of the last brawl**, and calm motion
(also turned on automatically for `prefers-reduced-motion`).

URL parameters: `?wiki=enwiki`, `?source=replay&rate=10`.

## Wikimedia EventStreams compliance

Checked on 2026-12-02 against the
[EventStreams docs](https://wikitech.wikimedia.org/wiki/Event_Platform/EventStreams_HTTP_Service),
the [User-Agent policy](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy),
[API:Etiquette](https://www.mediawiki.org/wiki/API:Etiquette) and
[Wikimedia APIs/Rate limits](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits).

- **Endpoint:** `https://stream.wikimedia.org/v2/stream/mediawiki.recentchange,mediawiki.revision-tags-change`
  (two streams composed into **one** SSE connection per tab; `recentchange` events carry no tags, so revert tags come from
  `revision-tags-change`).
- **Read-only:** only `GET` via `EventSource`. Nothing is written to any wiki, and no Action API calls are made.
- **User-Agent:** browsers can't set `User-Agent` or custom headers on `EventSource`. The service's CORS preflight
  allows only `accept, x-requested-with, content-type`, so `Api-User-Agent` can't be sent either. The browser's own
  User-Agent goes out, which the User-Agent policy explicitly accepts for browser JavaScript.
  The Node fixture recorder (`tools/record.mjs`) sends a descriptive UA with a contact URL.
- **Be gentle:** a single connection per tab (EventStreams limits concurrent connections per client IP and answers 429);
  the connection is closed while the tab is hidden or the show is paused. The native EventSource auto-resumes with
  `Last-Event-ID` (the server cuts connections after 15 min); if it gives up, reconnects back off exponentially (2 s to 60 s).
- **Canary events** (`meta.domain === "canary"`) are discarded, as the docs require. Server-side filtering isn't supported,
  so the edition picker filters client-side.

## Privacy

- **No usernames are displayed, ever.** Normalization drops the `user` field before anything reaches the stage or ticker,
  so IP addresses and temporary-account (`~…`) names can't be shown.
- **User and User talk page titles are masked** ("User page (name hidden)"), because those titles contain a username, IP or
  temporary-account name. Their links still go to the revision. Edit summaries are never displayed.
- The recorded fixture (`site/fixtures/recording.ndjson`, 3 minutes recorded 2026-12-02) keeps only titles (User/User talk masked), wiki, type, bot flag,
  revision ids, byte lengths, a revert-like-summary boolean and tag lists. It has **no** user names, performer data or edit summaries (verified by a unit test).

## Throttling and sampling

The full stream runs at about 25–30 events/s. The stage admits at most 3 actors/s (2 on phones), with a cap of 22 on-stage actors (12 on phones)
and per-type caps (brawls 2, booths 3, duels 4; phones 1/1/2). Reverts, new pages and brawls have priority and can bump an ordinary walker.
Everything else is counted **backstage** (shown bottom-right), and backstage volume makes the audience silhouettes restless. The ticker
writes at most 4 ordinary lines/s (8 for important ones) and keeps 40 lines. The static set is pre-rendered to an offscreen canvas.

## Art and sound

All puppets, sets and effects are drawn procedurally on a 2D canvas, and all sounds are synthesized with Web Audio
(footsteps, clockwork ticks, sword clanks, curtain swoosh, brawl thumps, a replay fanfare). There are no third-party assets.
Page titles and edit summaries belong to the Wikimedia contributors (CC BY-SA). This project is not affiliated with the Wikimedia Foundation.

## Tests

```sh
npm install                # playwright (dev only)
npm run serve              # http://localhost:8765
npm test                   # classifier unit tests incl. the recorded fixture
npm run perf               # Playwright busy-stream perf check (replay at 10x), desktop + phone
node test/live.mjs         # short live-session check against the real stream
npm run record             # re-record the sanitized fixture (180 s)
```

Busy-stream perf check, run 2026-12-02 (recorded stream replayed at 10×, 20 s measurement after 4 s warm-up, headless Chromium):

| size | viewport | avg fps | p95 frame ms | p99 frame ms | frames >50 ms | long tasks | stream events/s | sampled out/s | max actors/cap | console errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| desktop | 1440x900@1x | 60 | 16.8 | 16.8 | 0 | 0 (max 0 ms) | 262.9 | 153.4 | 22/22 | 0 |
| phone | 390x844@3x | 59.7 | 16.8 | 16.8 | 1 | 1 (max 93 ms) | 263.2 | 155.2 | 12/12 | 0 |

Both runs also verified that the slow-motion replay runs, that clicking an actor opens its exact diff URL, and that every
ticker link has the form `…/w/index.php?diff=NEW&oldid=OLD` (or `?oldid=NEW` for new pages).

## License

MIT for the code. See [LICENSE](LICENSE).

Caveat: the headless runs see an occasional single 60–100 ms long task (0–1 per 20 s run, likely first-use font fallback for a new script, or GC).
Numbers are from headless Chromium on a Linux box, not a real phone.
