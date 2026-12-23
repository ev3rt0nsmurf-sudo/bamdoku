/* Puts the game and the iPhone parts together in the folder "www", and writes the ad app number into the iPhone project. */
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync } from 'node:fs';
import { build } from 'esbuild';
const cfg = JSON.parse(readFileSync('settings.json', 'utf8'));
rmSync('www', { recursive: true, force: true }); mkdirSync('www');
let h = readFileSync('game/index.html', 'utf8');
const swap = (a, b, what) => { if (!a.test(h)) throw new Error('Not found in the game: ' + what); h = h.replace(a, () => b); };
const a = h.indexOf('<script>'), z = h.lastIndexOf('</script>'); if (a < 0) throw new Error('No game script');
writeFileSync('www/game.js', h.slice(a + 8, z));
h = h.slice(0, a) + '<script src="native.js"></script>' + h.slice(z + 9);
swap(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, `<style>@font-face{font-family:Nunito;font-weight:200 1000;font-display:block;src:url(fonts/nunito-latin.woff2) format('woff2');unicode-range:U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+304,U+308,U+329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}@font-face{font-family:Nunito;font-weight:200 1000;font-display:block;src:url(fonts/nunito-latin-ext.woff2) format('woff2');unicode-range:U+100-2BA,U+2BD-2C5,U+2C7-2CC,U+1E00-1E9F,U+1EF2-1EFF}</style>`, 'the font');
swap(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">', 'viewport');
/* the iPhone puts the ad above the line at the bottom of the screen, so the empty room has to be there too */
swap(/<\/head>/, '<style>:root{padding-bottom:env(safe-area-inset-bottom,0px)}*{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}input{-webkit-user-select:text;user-select:text}</style></head>', 'head');
h = h.replace(/<meta name="claude:[^>]*>\n?/g, '');
writeFileSync('www/index.html', h);
cpSync('game/p', 'www/p', { recursive: true }); mkdirSync('www/fonts');
for (const f of ['latin', 'latin-ext']) cpSync(`app/nunito-${f}-wght-normal.woff2`, `www/fonts/nunito-${f}.woff2`);
await build({ entryPoints: ['app/native.js'], bundle: true, minify: true, target: 'safari15', outfile: 'www/native.js', loader: { '.json': 'json' } });
const ads = cfg.useRealAds === true ? cfg.realAds : cfg.testAds;
for (const k of ['admobAppId', 'bannerAdId', 'fullScreenAdId', 'rewardVideoAdId']) if (!/^ca-app-pub-\d{16}[~/]\d{10}$/.test(ads[k])) throw new Error('This ad number looks wrong: ' + k);
const pl = 'ios/App/App/Info.plist', t = readFileSync(pl, 'utf8');
writeFileSync(pl, t.replace(/(<key>GADApplicationIdentifier<\/key>\s*<string>)[^<]*/, (_, k) => k + ads.admobAppId));
if (/https?:\/\/fonts\./.test(h)) throw new Error('The font still comes from the internet');
console.log(cfg.useRealAds === true ? 'Ads: your own REAL ads' : 'Ads: test ads');
console.log('Ready:', readdirSync('www').join(', '));
