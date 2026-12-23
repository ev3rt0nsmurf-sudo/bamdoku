/* The page behind "Game Center" in Settings: friends who play Bamdoku, the highest league first */
import { account, friends, openFriends, addFriend } from './online.js';
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H4M11 5l-7 7 7 7"/></svg>';
let R = null, turn = 0;
function make() {
  if (R) return;
  R = document.createElement('div'); R.id = 'gcf'; R.className = 'ov'; R.setAttribute('role', 'dialog'); R.setAttribute('aria-label', 'Friends');
  const st = document.createElement('style');
  st.textContent = '#gcf{padding:0;background:#F4F9F4;z-index:42}#gcf h2,#gcf h3,#gcf p{margin:0}#gcf .y-bk{width:44px;height:44px;border-radius:50%;background:#fff;display:grid;place-items:center;padding:0;color:#2F7A42}#gcf .y-bk svg{width:23px;height:23px}' +
    '#gcf .g-me{text-align:center;font-size:14.5px;font-weight:700;color:#4F6458;line-height:1.35;padding:0 8px}#gcf .g-me b{color:#2F4037}#gcf .y-box{padding:6px}#gcf .g-l{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:900;color:#2F4037;padding:9px 10px 3px}#gcf .g-l i{width:13px;height:13px;border-radius:50%}' +
    '#gcf .g-no{text-align:center;padding:20px 16px 18px;font-weight:700;color:#4F6458;font-size:15.5px;line-height:1.4}#gcf .g-no .avt{width:84px;height:84px;margin:0 auto 12px}#gcf .g-no b{display:block;font-size:19px;font-weight:900;color:#2F4037;margin-bottom:4px}' +
    '#gcf .g-b{display:flex;gap:10px;padding:4px 16px 0;flex:none}#gcf .g-b button{flex:1;height:54px;border-radius:27px;font-weight:900;font-size:16.5px;background:#fff;color:#2F4037;box-shadow:0 3px 0 #D3DED5}#gcf .g-b button:first-child{background:var(--ac);color:#fff;box-shadow:0 4px 0 var(--acd)}#gcf .t-b svg{width:20px;height:20px;flex:none}';
  document.head.appendChild(st); document.body.appendChild(R);
}
const row = (r, n) => '<div class="t-r' + (r.me ? ' me' : '') + '"><b class="t-p">' + n + '</b>' + window.avt(r.av) + '<span class="t-n"><strong>' + esc(r.name) + '</strong>' + (r.country ? ' <i class="y-e">' + window.flag(r.country) + '</i>' : '') + (r.me ? '<small>This is you</small>' : '') + '</span><span class="t-b">' + r.score + window.TROPHY + '</span></div>';
function list(rows) {
  const T = window.COMP.tiers, lg = v => window.rank(window.AT, v);
  if (rows.every(r => r.me)) return '<div class="y-box g-no">' + window.avt(3) + '<b>No friends here yet</b>Friends show up here when they play Bamdoku with Game Center.</div>';
  let h = '', last = -1;
  rows.forEach((r, i) => { const t = lg(r.score); if (t !== last) { h += (last < 0 ? '' : '</div>') + '<div class="y-box"><div class="g-l"><i style="background:' + T[t].c + '"></i>' + T[t].n + '</div>'; last = t; } h += row(r, i + 1); });
  return h + '</div>';
}
export function close() { turn++; if (R) { R.classList.remove('on'); R.innerHTML = ''; } }
export async function open() {
  make(); const my = ++turn, a = account();
  R.innerHTML = '<div class="y-pg"><div class="y-top"><button class="y-bk" aria-label="Back">' + BACK + '</button><h2>Friends</h2><i></i></div><div class="y-in"><p class="g-me">Your Game Center name is <b>' + esc(a.name) + '</b>. This is the name other players see.</p><h3>FRIENDS WHO PLAY BAMDOKU</h3><div class="g-x"><div class="y-box g-no">Looking for your friends…</div></div></div><div class="g-b"><button id="gf_add">Add a friend</button><button id="gf_all">All my friends</button></div></div>';
  R.classList.add('on'); R.querySelector('.y-bk').onclick = close;
  R.querySelector('#gf_add').onclick = () => { addFriend().catch(() => {}); }; R.querySelector('#gf_all').onclick = () => { openFriends().catch(() => {}); };
  const x = R.querySelector('.g-x'); x.style.cssText = 'display:flex;flex-direction:column;gap:10px';
  try { const rows = await friends(); if (my === turn) x.innerHTML = list(rows); }
  catch (e) { if (my === turn) x.innerHTML = '<div class="y-box g-no"><b>Can’t load your friends</b>Check your internet and try again in a moment.</div>'; }
}
