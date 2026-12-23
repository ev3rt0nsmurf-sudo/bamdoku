/* Real players through Apple's Game Center. The game asks for lists here, and this file asks the iPhone. */
import { registerPlugin } from '@capacitor/core';
const GC = registerPlugin('GameCenter');
const DAY_LIST = 'bamdoku.today', LEAGUE = t => 'bamdoku.league' + t;
/* when a list started: rounds of 12 hours from 06:00 and 18:00 UTC, days from 23:00 UTC. The same sums as in the game */
const roundStart = k => k * 432e5 + 216e5, dayStart = k => k * 864e5 - 36e5;

let state = 'idle'; /* idle, asking, on, off */
const listeners = [];
let myName = '';
/* for the line in Settings */
export const account = () => ({ state, name: myName }), openFriends = () => GC.show({ page: 'friends' }), addFriend = () => GC.show({ page: 'add' });
export const onAccount = f => { onChange = f; };
let onChange = () => {};
export function signIn() {
  if (state !== 'idle') return;
  state = 'asking';
  const set = (on, name) => { const was = state; state = on ? 'on' : 'off'; myName = on ? cleanName(name) : ''; onChange(); if (on && was !== 'on') { asked = {}; listeners.forEach(f => f()); } redraw(); };
  Promise.resolve(GC.addListener('state', e => set(!!e.on, e.name))).catch(() => {});
  GC.signIn().then(e => set(!!e.on, e.name), () => set(false));
}
const redraw = () => { try { window.LBO.render(); window.COMP.render(); } catch (e) {} };

/* names of other people: no strange spaces, and a clearly bad word is not shown */
const PART = ['fuck', 'nigger', 'nigga', 'faggot', 'whore', 'cunt', 'bitch', 'hitler', 'pussy', 'asshole', 'motherf', 'jizz', 'penis', 'vagina', 'porn', 'rapist', 'childmol', 'pedofil', 'paedo', 'fitte', 'jævla', 'jaevla', 'knull', 'kukhode', 'negerh', 'rævhål', 'puling'],
  WORD = ['kuk', 'hore', 'neger', 'sex', 'cock', 'dick', 'shit', 'slut', 'nazi', 'rape', 'fag', 'tits', 'cum', 'anal', 'pikk', 'pedo', 'kkk', 'ræv', 'faen', 'retard', 'bastard'];
export function cleanName(n) {
  n = String(n == null ? '' : n).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  const plain = n.toLowerCase().normalize('NFKC').replace(/[0@134$5!7]/g, c => ({ 0: 'o', '@': 'a', 1: 'i', 3: 'e', 4: 'a', $: 's', 5: 's', '!': 'i', 7: 't' }[c]));
  const joined = plain.replace(/[^\p{L}]/gu, ''), words = plain.split(/[^\p{L}]+/u);
  if (PART.some(w => joined.includes(w)) || WORD.some(w => words.includes(w) || joined === w)) return 'Panda player';
  return n || 'Panda player';
}
/* the avatar and the flag travel along with the score as one number */
export const pack = (c, a) => { const m = /^[A-Z]{2}$/.exec(c || ''), n = m ? (c.charCodeAt(0) - 64) * 27 + c.charCodeAt(1) - 64 : 0; return n * 32 + (a >= 0 && a < 32 ? Math.floor(a) : 0); };
export const unpack = x => { x = Number.isSafeInteger(x) && x >= 0 ? x : 0; const n = Math.floor(x / 32), a = Math.floor(n / 27), b = n % 27; return { av: x % 32, country: a > 0 && a < 27 && b > 0 ? String.fromCharCode(64 + a, 64 + b) : '' }; };
const shape = rows => (rows || []).filter(r => !r.me && r.score > 0).map(r => ({ at: r.at, score: r.score, name: cleanName(r.name), ...unpack(r.context) }));

/* a finished puzzle: sent at once when possible, and again later when there was no internet */
const open = {}, sent = {};
let sending = false;
async function flush() {
  if (state !== 'on' || sending) return;
  sending = true;
  for (const id of Object.keys(open)) { const o = open[id];
    try { const r = await GC.submit({ id, score: o.score, context: o.context, start: o.start }); if (r.sent) sent[id] = o.start + ':' + o.score; if (open[id] === o) delete open[id]; } catch (e) {} }
  sending = false;
}
function send(id, start, score, country, av) { if (sent[id] === start + ':' + score || !(score >= 0)) return; open[id] = { start, score, context: pack(country, av) }; if (state === 'idle') signIn(); flush(); }
/* the trophies are never lost, so this list never starts again. It is used for the page with friends */
const TROPHIES = 'bamdoku.trophies';
function trophies() { try { if (state === 'on' && window.L) send(TROPHIES, 0, Math.floor(+window.L.tr) || 0, window.S.country, window.S.av); } catch (e) {} }
export async function friends() {
  const r = await GC.load({ id: TROPHIES, friends: true }), mine = { me: true, at: 0, score: Math.floor(+window.L.tr) || 0, name: window.S.name, country: window.S.country || '', av: window.S.av };
  return (r.rows || []).filter(q => !q.me && q.score >= 0).map(q => ({ at: q.at, score: q.score, name: cleanName(q.name), ...unpack(q.context) })).concat([mine]).sort((a, b) => b.score - a.score || (b.me ? 1 : 0) - (a.me ? 1 : 0));
}
/* a player who has not chosen a name gets the name from Game Center; a name that was typed in the game always stays */
function autoName() {
  try { if (state !== 'on' || !myName || myName === 'Panda player' || window.load('pp_own', 0)) return;
    const now = window.S.name; if (!/^Panda\d{3}$/.test(now) && now !== window.load('pp_gcn', '')) { window.save('pp_own', 1); return; }
    const n = [...myName].slice(0, 14).join('').trim(); if (!n) return; window.S.name = n; window.save('pp_name', n); window.save('pp_gcn', n); window.SETS.card(); redraw(); } catch (e) {}
}
listeners.push(autoName, trophies, () => { try { window.submit(); window.sendL(); } catch (e) {} }, flush); setInterval(flush, 30000);

/* the lists: at most once in 30 seconds each */
let asked = {};
async function pull(kind, k, t, before) {
  const id = kind === 'day' ? DAY_LIST : LEAGUE(t), start = kind === 'day' ? dayStart(k) : roundStart(k);
  const r = await GC.load({ id, previous: !!before });
  if (Math.abs(r.start - start) > 12e4) return false; /* another day or round */
  window.bamRows(kind, k, t, shape(r.rows)); return true;
}
const finals = {};
window.BamOnline = {
  day(k, score, country, av) { trophies(); send(DAY_LIST, dayStart(k), score, country, av); },
  league(k, t, score, country, av) { trophies(); send(LEAGUE(t), roundStart(k), score, country, av); },
  want(kind, k, t) { if (state === 'idle') { signIn(); return; } if (state !== 'on') return; const key = kind + k + '-' + t, now = Date.now(); if (now - (asked[key] || 0) < 30000) return; asked[key] = now; pull(kind, k, t).catch(() => {}); },
  /* the last list of a round that is over. The game waits for it, but never longer than 12 seconds */
  final(k, t) {
    const key = k + '-' + t, f = finals[key] || (finals[key] = { at: Date.now(), done: false, busy: false });
    if (state === 'idle') signIn();
    if (state === 'off' || f.done || Date.now() - f.at > 12000) return true;
    if (state === 'on' && !f.busy) { f.busy = true; pull('league', k, t, true).then(ok => { if (ok) f.done = true; else setTimeout(() => { f.busy = false; }, 2000); }, () => { setTimeout(() => { f.busy = false; }, 2000); }); }
    return false;
  },
  note() { return state === 'off' ? 'Connect Game Center in Settings to play with other people.' : ''; }
};
