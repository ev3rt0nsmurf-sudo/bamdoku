/* This file connects the game to the iPhone: saving, vibration, reminders and ads. The game itself is in game/index.html. */
import { Preferences } from '@capacitor/preferences';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style, Animation } from '@capacitor/status-bar';
import { App } from '@capacitor/app';
import { AdMob } from '@capacitor-community/admob';
import { signIn, account, onAccount } from './online.js';
import { open as openPage } from './friends.js';
import CFG from '../settings.json';
const AD = CFG.useRealAds === true ? CFG.realAds : CFG.testAds;

const quiet = p => Promise.resolve(p).catch(() => {});
const later = (ms, v) => new Promise(r => setTimeout(() => r(v), ms));

/* ---- saving: the phone's own storage is the real copy, so progress is not forgotten ---- */
async function restore() {
  const { keys } = await Preferences.keys();
  for (const k of keys) if (/^pp/.test(k)) { const { value } = await Preferences.get({ key: k }); if (value !== null) try { localStorage.setItem(k, value); } catch (e) {} }
}
const wait = {};
let saving = Promise.resolve();
window.BamStore = { set(k, v) { const first = !(k in wait); wait[k] = v; if (first) saving = saving.then(() => { const x = wait[k]; delete wait[k]; return quiet(Preferences.set({ key: k, value: x })); }); } };

/* ---- vibration: the game asks for it in the same way as on Android phones ---- */
try {
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value(n) {
    if (Array.isArray(n)) quiet(Haptics.notification({ type: n.length > 3 ? NotificationType.Success : NotificationType.Warning }));
    else quiet(Haptics.impact({ style: n > 25 ? ImpactStyle.Medium : ImpactStyle.Light }));
    return true; } });
} catch (e) {}

/* ---- the line with the time and the battery is only hidden while a puzzle is open ---- */
let calm = false;
window.BamPuzzle = on => { if (on === calm) return; calm = on; quiet(on ? StatusBar.hide({ animation: Animation.Fade }) : StatusBar.show({ animation: Animation.Fade })); };

/* ---- ads ---- */
let ready = null, want = false, banner = 0, privacy = false, haveReward = false, haveFull = false;
function begin() {
  return ready || (ready = (async () => {
    let c = await AdMob.requestConsentInfo();
    if (!c.canRequestAds && c.isConsentFormAvailable) c = await AdMob.showConsentForm();
    privacy = c.privacyOptionsRequirementStatus === 'REQUIRED';
    if (!c.canRequestAds) throw new Error('no consent');
    /* the game does not ask to track players in other apps */
    await AdMob.initialize();
    quiet(loadReward()); quiet(loadFull());
  })().catch(e => { ready = null; throw e; }));
}
let rl = null, fl = null;
const loadReward = () => rl || (rl = AdMob.prepareRewardVideoAd({ adId: AD.rewardVideoAdId }).then(() => { haveReward = true; }).finally(() => { rl = null; })), loadFull = () => fl || (fl = AdMob.prepareInterstitial({ adId: AD.fullScreenAdId }).then(() => { haveFull = true; }).finally(() => { fl = null; }));
/* starts an ad and answers when it is closed */
function run(show, names) {
  return new Promise((ok, no) => {
    let got = false; const hs = [], end = f => { hs.forEach(h => quiet(Promise.resolve(h).then(x => x.remove()))); f(); };
    if (names.reward) hs.push(AdMob.addListener(names.reward, () => { got = true; }));
    hs.push(AdMob.addListener(names.closed, () => setTimeout(() => end(() => ok(got)), 60)));
    hs.push(AdMob.addListener(names.failed, () => end(no)));
    Promise.all(hs).then(show).catch(() => end(no));
  });
}
window.BamAds = {
  async reward() {
    try {
      if (!haveReward) await Promise.race([begin().then(() => haveReward || loadReward()), later(15000).then(() => { throw 0; })]);
      haveReward = false;
      const got = await run(() => AdMob.showRewardVideoAd(), { reward: 'onRewardedVideoAdReward', closed: 'onRewardedVideoAdDismissed', failed: 'onRewardedVideoAdFailedToShow' });
      quiet(loadReward()); return got;
    } catch (e) {
      if (ready) quiet(loadReward());
      if (window.popup) window.popup({ t: 'No video right now', p: 'Check your internet and try again in a moment.', b: 'OK' });
      return false;
    }
  },
  /* never makes the player wait: without a loaded ad the game simply goes on */
  async full() {
    if (!haveFull) { quiet(begin().then(() => haveFull || loadFull())); return true; }
    haveFull = false;
    try { await run(() => AdMob.showInterstitial(), { closed: 'interstitialAdDismissed', failed: 'interstitialAdFailedToShow' }); } catch (e) {}
    quiet(loadFull()); return true;
  },
  async banner(on) {
    want = on;
    try {
      if (on) { await begin(); if (!want) return;
        if (banner === 2) return await AdMob.resumeBanner();
        if (!banner) { banner = 1; await AdMob.showBanner({ adId: AD.bannerAdId, adSize: 'BANNER', position: 'BOTTOM_CENTER', margin: 0 }); }
      } else if (banner === 2) await AdMob.hideBanner();
    } catch (e) { banner = 0; }
  }
};
quiet(AdMob.addListener('bannerAdLoaded', () => { banner = 2; if (!want) quiet(AdMob.hideBanner()); }));
quiet(AdMob.addListener('bannerAdFailedToLoad', () => { if (banner === 1) banner = 0; }));

/* ---- a reminder for the Daily Challenge, only when the player turns it on in Settings ---- */
const read = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
const keep = (k, v) => { const j = JSON.stringify(v); try { localStorage.setItem(k, j); } catch (e) {} window.BamStore.set(k, j); };
const IDS = Array.from({ length: 14 }, (_, i) => ({ id: 100 + i }));
async function remind() {
  await quiet(LocalNotifications.cancel({ notifications: IDS }));
  if (!read('pp_remind', false)) return;
  const free = +(read('pp_league', {}).doneAt || 0) + 864e5, list = [];
  for (let i = 0; i < 14; i++) { const at = new Date(); at.setDate(at.getDate() + i); at.setHours(CFG.reminderHour, CFG.reminderMinute, 0, 0);
    if (at > Date.now() + 6e4 && at >= free) list.push({ id: 100 + i, title: 'Bamdoku', body: (window.tr || (x => x))('Your Daily Challenge is ready. The pandas are waiting!'), schedule: { at } }); }
  if (list.length) await quiet(LocalNotifications.schedule({ notifications: list }));
}

/* ---- extra lines in the Settings of the game ---- */
const SHIELD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7.500 2.500v6q0 6-7.500 9.500-7.500-3.500-7.500-9.500v-6z"/><path d="M8.800 12l2.300 2.300 4.200-4.600"/></svg>';
const PEOPLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8.500" r="3.500" fill="currentColor"/><path d="M2.500 19.500q.5-5.500 6.500-5.500t6.500 5.500"/><circle cx="17" cy="9.500" r="2.500"/><path d="M18.500 14.500q2.800.6 3 4"/></svg>';
const BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 17h14l-1.800-3V10a5.200 5.200 0 0 0-10.400 0v4z" fill="currentColor"/><path d="M10 20.500h4"/></svg>',
  LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.500" fill="currentColor"/><path d="M8.500 11V8a3.500 3.500 0 0 1 7 0v3"/></svg>',
  GO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
function rows() {
  const snd = document.querySelector('#sets #snd'); if (!snd || document.getElementById('app_rem')) return;
  const r = document.createElement('button'); r.id = 'app_rem'; r.className = 'y-row'; r.setAttribute('role', 'switch'); r.setAttribute('aria-checked', !!read('pp_remind', false));
  r.innerHTML = '<i class="y-ic">' + BELL + '</i><b>Daily reminder</b><span class="sw"></span>';
  r.onclick = async e => { e.stopPropagation(); let on = !read('pp_remind', false);
    if (on) { const p = await LocalNotifications.requestPermissions().catch(() => ({})); if (p.display !== 'granted') { on = false; if (window.popup) window.popup({ t: 'Reminders are off', p: 'Turn on notifications for Bamdoku in the Settings app of your iPhone.', b: 'OK' }); } }
    keep('pp_remind', on); r.setAttribute('aria-checked', on); remind(); };
  (document.getElementById('y_lg') || snd).after(r);
  /* Game Center connects by itself; this line shows if it worked and under which name */
  const g = document.createElement('button'); g.id = 'app_gc'; g.className = 'y-row'; g.innerHTML = '<i class="y-ic pu">' + PEOPLE + '</i><b>Game Center</b><span class="y-v"></span><i class="y-go">' + GO + '</i>';
  g.onclick = async e => { e.stopPropagation(); if (account().state === 'idle') { signIn(); return; }
    if (account().state === 'on') { openPage(); return; }
    if (account().state === 'off' && window.popup) window.popup({ t: 'Connect Game Center', p: 'Open the Settings app of your iPhone, find Game Center, turn it on and sign in. Then come back to Bamdoku.', b: 'OK' }); };
  r.after(g); showAccount();
  if (privacy) { const a = document.createElement('button'); a.id = 'app_priv'; a.className = 'y-row'; a.innerHTML = '<i class="y-ic">' + LOCK + '</i><b>Ad choices</b><i class="y-go">' + GO + '</i>'; a.onclick = e => { e.stopPropagation(); quiet(AdMob.showPrivacyOptionsForm()); }; g.after(a); }
  const box = snd.parentNode, l = document.createElement('button'); l.id = 'app_pol'; l.className = 'y-row'; l.innerHTML = '<i class="y-ic bl">' + SHIELD + '</i><b>Privacy policy</b><i class="y-go">' + GO + '</i>'; l.onclick = e => { e.stopPropagation(); window.open(CFG.privacyPage, '_blank'); }; box.appendChild(l);
}
function showAccount() { const v = document.querySelector('#app_gc .y-v'); if (v) { const a = account(); v.textContent = a.state === 'on' ? a.name : a.state === 'asking' ? '…' : 'Connect'; } }
onAccount(showAccount);

/* the picture of the launch screen stands still; the same picture in the game takes over at once and its bamboo starts to grow */
const grow = p => { const e = document.getElementById('boot'); if (e) e.style.setProperty('--p', p); };
(async () => {
  /* the iPhone ignores "hide" while the launch picture is still being put up, so it is asked again until the picture is surely gone */
  let shown = false;
  const uncover = () => { if (shown) return; shown = true; grow(.12); let n = 0; const ask = () => { quiet(SplashScreen.hide({ fadeOutDuration: 120 })); if (++n < 16) setTimeout(ask, n < 6 ? 300 : 1000); }; ask(); };
  requestAnimationFrame(() => requestAnimationFrame(uncover)); setTimeout(uncover, 400);
  console.log('bamdoku: start');
  await Promise.race([restore().catch(() => {}), later(3000)]);
  grow(.25);
  await new Promise(done => { const s = document.createElement('script'); s.src = 'game.js'; s.onload = s.onerror = done; document.body.appendChild(s); });
  quiet(StatusBar.setStyle({ style: Style.Light }));
  new MutationObserver(rows).observe(document.getElementById('sets'), { childList: true, subtree: true });
  console.log('bamdoku: game ready, level ' + read('pp_level', 1) + ', loading screen ' + (document.getElementById('boot') ? 'open' : 'gone'));
  setTimeout(() => console.log('bamdoku: after 3 s, loading screen ' + (document.getElementById('boot') ? 'open' : 'gone') + ', tutorial ' + (document.getElementById('tut').classList.contains('on') ? 'open' : 'closed') + ', screen ' + innerWidth + 'x' + innerHeight), 3000);
  remind();
  App.addListener('appStateChange', s => { if (!s.isActive) remind(); });
  /* someone who has played before goes straight to Game Center; new players first see the tutorial */
  if (read('pp_level', 1) >= 2 || read('pp_league', {}).joined) setTimeout(signIn, 1500);
  /* new players first get to know the game: ads are only made ready from level 5 */
  if (read('pp_level', 1) >= 5) setTimeout(() => quiet(begin()), 1500);
})();
