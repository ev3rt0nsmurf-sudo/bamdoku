/* Makes the lists for Game Center in App Store Connect, with the same key that sends the app to TestFlight.
   It only adds what is missing, so it can run every time. */
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
const { APP_STORE_CONNECT_KEY_IDENTIFIER: KID, APP_STORE_CONNECT_ISSUER_ID: ISS, BUNDLE_ID } = process.env;
let PEM = process.env.APP_STORE_CONNECT_PRIVATE_KEY || '';
if (PEM.startsWith('@file:')) PEM = readFileSync(PEM.slice(6), 'utf8');
if (!KID || !ISS || !PEM || !BUNDLE_ID) throw new Error('The Apple key is missing in this build');
const BASE = process.env.ASC_BASE || 'https://api.appstoreconnect.apple.com';
const key = createPrivateKey(PEM.replace(/\\n/g, '\n')), b64 = x => Buffer.from(x).toString('base64url');
function token() { const now = Math.floor(Date.now() / 1000), a = b64(JSON.stringify({ alg: 'ES256', kid: KID, typ: 'JWT' })) + '.' + b64(JSON.stringify({ iss: ISS, iat: now - 30, exp: now + 900, aud: 'appstoreconnect-v1' })); return a + '.' + b64(sign('sha256', Buffer.from(a), { key, dsaEncoding: 'ieee-p1363' })); }
async function api(method, path, body, okay = []) {
  for (let n = 0; ; n++) {
    const r = await fetch(BASE + path, { method, headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), text = await r.text();
    if (r.ok) return text ? JSON.parse(text) : {};
    if (okay.includes(r.status)) return null;
    if ((r.status === 429 || r.status >= 500) && n < 4) { await new Promise(f => setTimeout(f, 3000 * (n + 1))); continue; }
    let why = text; try { why = JSON.parse(text).errors.map(e => e.title + ' - ' + e.detail).join('\n  '); } catch {}
    throw new Error(`Apple said no (${r.status}) to ${method} ${path}\n  ${why}`);
  }
}
const link = (type, id) => ({ data: { type, id } }), first = r => r && (Array.isArray(r.data) ? r.data[0] : r.data);

/* 1. the app may use Game Center */
const ids = (await api('GET', `/v1/bundleIds?filter[identifier]=${BUNDLE_ID}&limit=200`)).data, bundle = ids.find(b => b.attributes.identifier === BUNDLE_ID);
if (!bundle) throw new Error('The ID ' + BUNDLE_ID + ' was not found');
const caps = (await api('GET', `/v1/bundleIds/${bundle.id}/bundleIdCapabilities`)).data;
if (caps.some(c => c.attributes.capabilityType === 'GAME_CENTER')) console.log('Game Center is on for the app ID');
else { await api('POST', '/v1/bundleIdCapabilities', { data: { type: 'bundleIdCapabilities', attributes: { capabilityType: 'GAME_CENTER' }, relationships: { bundleId: link('bundleIds', bundle.id) } } }, [409]); console.log('Turned on Game Center for the app ID'); }

/* 2. Game Center for this app in App Store Connect */
const app = (await api('GET', `/v1/apps?filter[bundleId]=${BUNDLE_ID}`)).data.find(a => a.attributes.bundleId === BUNDLE_ID);
if (!app) throw new Error('The app ' + BUNDLE_ID + ' was not found in App Store Connect');
let detail = first(await api('GET', `/v1/apps/${app.id}/gameCenterDetail`, null, [404]));
if (!detail) { detail = (await api('POST', '/v1/gameCenterDetails', { data: { type: 'gameCenterDetails', relationships: { app: link('apps', app.id) } } })).data; console.log('Started Game Center for the app'); }

/* 3. the lists: today's ranking, ten leagues and the trophies. They change at the same hours as in the game */
const names = ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald', 'Diamond', 'Master', 'Epic', 'Challenger'];
const starts = (hour, hours) => { const h = 36e5, len = hours * h, last = Math.floor((Date.now() - hour * h) / len) * len + hour * h; return [last + len, last + 2 * len, last + 3 * len].filter(x => x > Date.now() + 5 * 6e4).map(x => new Date(x).toISOString().slice(0, 19) + 'Z'); };
const lists = [{ id: 'bamdoku.today', name: 'Today’s Ranking', ref: 'Today ranking', hours: 24, hour: 23 }, ...names.map((n, t) => ({ id: 'bamdoku.league' + t, name: n + ' League', ref: 'League ' + t + ' ' + n, hours: 12, hour: 6 })), { id: 'bamdoku.trophies', name: 'Trophies', ref: 'Trophies', unit: ['trophy', 'trophies'] }];
const have = []; let next = `/v1/gameCenterDetails/${detail.id}/gameCenterLeaderboardsV2?limit=200`;
while (next) { const r = await api('GET', next); have.push(...r.data); next = r.links && r.links.next ? r.links.next.replace(/^https?:\/\/[^/]+/, '') : ''; }
/* Apple only accepts a start in the future, so a new list opens at the next change of round */
async function make(l) {
  let last; for (const start of l.hours ? starts(l.hour, l.hours) : ['']) { try {
    return (await api('POST', '/v2/gameCenterLeaderboards', { data: { type: 'gameCenterLeaderboards', attributes: { defaultFormatter: 'INTEGER', referenceName: l.ref, vendorIdentifier: l.id, submissionType: 'BEST_SCORE', scoreSortType: 'DESC', scoreRangeStart: '0', scoreRangeEnd: '100000', ...(start ? { recurrenceStartDate: start, recurrenceDuration: `PT${l.hours}H`, recurrenceRule: `FREQ=HOURLY;INTERVAL=${l.hours}` } : {}) }, relationships: { gameCenterDetail: link('gameCenterDetails', detail.id), versions: { data: [{ type: 'gameCenterLeaderboardVersions', id: '${version}' }] } } }, included: [{ type: 'gameCenterLeaderboardVersions', id: '${version}' }] })).data;
  } catch (e) { last = e; if (!/past|start|date/i.test(e.message)) throw e; } } throw last;
}
for (const l of lists) {
  let b = have.find(x => x.attributes.vendorIdentifier === l.id), made = !b;
  if (!b) b = await make(l);
  const v = first(await api('GET', `/v2/gameCenterLeaderboards/${b.id}/versions`));
  const loc = v ? (await api('GET', `/v2/gameCenterLeaderboardVersions/${v.id}/localizations`)).data : [];
  if (v && !loc.length) await api('POST', '/v2/gameCenterLeaderboardLocalizations', { data: { type: 'gameCenterLeaderboardLocalizations', attributes: { locale: 'en-US', name: l.name, formatterSuffix: ' ' + (l.unit || ['bamboo', 'bamboos'])[1], formatterSuffixSingular: ' ' + (l.unit || ['bamboo', 'bamboos'])[0] }, relationships: { version: link('gameCenterLeaderboardVersions', v.id) } } });
  console.log((made ? 'Made: ' : 'Already there: ') + l.name + (made && b.attributes ? ', opens ' + (b.attributes.recurrenceStartDate || '') : ''));
}

/* 4. Game Center for the version that is being prepared */
const versions = (await api('GET', `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=5`)).data;
const ready = versions.find(v => (v.attributes.appVersionState || v.attributes.appStoreState) === 'PREPARE_FOR_SUBMISSION');
if (ready) { await api('POST', '/v1/gameCenterAppVersions', { data: { type: 'gameCenterAppVersions', relationships: { appStoreVersion: link('appStoreVersions', ready.id) } } }, [409]); console.log('Game Center is on for version ' + ready.attributes.versionString); }
console.log('Game Center is ready');
