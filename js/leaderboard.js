'use strict';
/* =========================================================
   LEADERBOARD — global top 10, stored in a shared JSON bin.
   Read/written only at Game Over (no fetch on page load).
   ========================================================= */

const LEADERBOARD_URL = 'https://dhf-leaderboards.dhfm91.workers.dev/v1/skyline-snackers'; // shared leaderboard service (Cloudflare Worker): GET = top 10, POST = submit one score
const lbReadJson = async r => { const t = await r.text(), i = t.search(/<!doctype|<html/i); return JSON.parse(i < 0 ? t : t.slice(0, i)); }; // the score host sometimes tacks a web page onto its reply; read only the JSON part
const LEADERBOARD_SIZE = 10;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
// Blocked initials: refused at entry so the player can pick something else. Same list in every game and on the server.
const BLOCKED_INITIALS = new Set(("ASS AZZ BCH CNT COK CLT CUM DCK DIC DIK DIX FAG FAP FCK FGT FKN FKU FUC FUK FUQ FUX GAY HOE JAP JIZ JZZ " +
  "KKK KNT KYK KYS NGA NGR NIG NIP NZI PNS POS SEX SHT SUK SUX TIT TTS VAG WOP WTF XXX").split(" "));

function cleanBoard(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter(e => e && typeof e.n === 'string' && Number.isFinite(+e.s))
    .map(e => ({
      n: e.n.toUpperCase().replace(/[^A-Z*]/g, '').slice(0, 3).padEnd(3, '-'), // * = initials masked by the leaderboard service
      s: Math.max(0, Math.floor(+e.s)),
      m: String(e.m || '').slice(0, 16),
      c: String(e.c || '').slice(0, 24),
      t: Number.isFinite(+e.t) ? +e.t : 0,
    }))
    .sort((a, b) => b.s - a.s)
    .slice(0, LEADERBOARD_SIZE);
}

const Leaderboard = {
  list: [], offline: false, tooSoon: false,   // tooSoon: score turned away, too soon after the last one
  refused: false,                             // refused: the service turned the initials away as inappropriate
  async fetchList() {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch(LEADERBOARD_URL, { cache: 'no-store', signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      this.list = cleanBoard(await lbReadJson(r));
      this.offline = false; this.tooSoon = false;
    } catch (e) {
      this.offline = true;   // keep the last known list
    } finally {
      clearTimeout(timer);
    }
    return this.list;
  },
  qualifies(score) {
    if (score <= 0) return false;
    return this.list.length < LEADERBOARD_SIZE || score > this.list[this.list.length - 1].s;
  },
  // The leaderboard service checks and saves this one entry, then replies with the new top 10.
  async submit(entry) {
    const before = this.list; this.tooSoon = false; this.refused = false;
    this.list = cleanBoard([...this.list, entry]);   // shown right away; replaced by the saved top 10 below
    try {
      const r = await fetch(LEADERBOARD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry) });
      if (r.status === 422) { this.list = before; this.refused = true; this.offline = false; return false; } // initials refused: caller returns to initials entry
      if (r.status === 429) { this.list = before; this.tooSoon = true; this.offline = false; return false; } // not saved: too soon after the last score
      if (!r.ok) throw new Error('HTTP ' + r.status);
      this.list = cleanBoard(await lbReadJson(r));
      this.offline = false;
      return true;
    } catch (e) { this.offline = true; return false; }
  },
};
