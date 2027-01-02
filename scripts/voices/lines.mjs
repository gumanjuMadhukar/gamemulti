// Lists every line spoken in the game and who says it, for speak.py:  node scripts/voices/lines.mjs > lines.json
import { build } from 'esbuild';
const r = await build({ stdin: { contents: `export { SHOPS, goodsOf, pricesOf } from './src/data/shops'; export * from './src/data/townTalk'; export * from './src/data/voiceCharacters'; export * from './src/data/streetCalls';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const d = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].contents).toString('base64'));
const out = new Map(), say = (voice, ne) => { if (ne?.trim()) { if (!out.has(voice)) out.set(voice, new Set()); out.get(voice).add(ne.trim()); } };

// Shopkeepers and the player
const keepers = ['Kanchhi Didi', 'Dipika', 'Asan Sauji', 'Surya Sauji', 'Yomari Bajyai'];
for (const s of d.SHOPS) {
  const who = keepers.includes(s.voice) ? [s.voice] : s.woman ? ['Kanchhi Didi'] : ['Asan Sauji'], goods = d.goodsOf(s);
  for (const k of who) {
    say(k, s.greeting); say(k, d.pricesOf(goods).ne);
    for (const p of goods) { say(k, `हुन्छ। ${p.price} रुपैयाँ।`); if (p.price > 100) say(k, `यसको ${p.price} रुपैयाँ पर्छ, पैसा पुगेन नि।`); if (p.id === 'room') say(k, 'यो चाबी लिनुस्, माथिको कोठा हो। राम्ररी सुत्नुस्!'); }
    say(k, 'धन्यवाद! फेरि आउनुहोला।'); say(k, 'लिनुस्। अरू केही?'); say(k, 'बुझिनँ, फेरि भन्नुस् न?'); if (s.eatery) say(k, 'टेबलमा बस्नुस्, मिठो मानेर खानुस्!');
  }
  for (const p of goods) say('Bibek', `${p.ne} दिनुस् न।`);
}
for (const t of d.TOPICS) say('Bibek', t.ask.ne);
// Everybody in the squares has a voice of their own
for (const n of [...Object.values(d.NAMES), 'Mina Phupu', 'Nabin Kaka']) for (const l of [...d.HELLO, ...d.BYE, ...d.TOPICS.flatMap((t) => t.replies), ...Object.values(d.ABOUT).flat(), { ne: 'आउनुस्, सँगै खाऔं।' }]) say(n, l.ne);
const pools = { man: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'], woman: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8'], elderMan: ['em1', 'em2', 'em3'], elderWoman: ['ew1', 'ew2', 'ew3'], child: ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'] };
let turn = 0; const some = (kind, n) => Array.from({ length: n }, () => pools[kind][turn++ % pools[kind].length]);
const MEN = new Set(['combat', 'police', 'taxi_driver', 'traffic']);
for (const [bank, n] of [[d.NEPALI_PHRASES, 2], [d.NEWARI_PHRASES, 1]]) for (const [cat, list] of Object.entries(bank)) for (const p of list) { for (const v of some('man', MEN.has(cat) ? n + 1 : n)) say(v, p.ne); for (const v of some('woman', MEN.has(cat) ? 1 : n)) say(v, p.ne); if (/greeting|jatra/.test(cat)) { say(some('elderMan', 1)[0], p.ne); say(some('elderWoman', 1)[0], p.ne); } }
for (const [kind, list] of Object.entries(d.CALLS)) for (const l of list) for (const by of l.by) for (const v of some(by, by === 'child' ? 3 : 1)) say(v, l.ne);
for (const v of pools.man) say(v, 'ए! मेरो गाडी!');
console.log(JSON.stringify(Object.fromEntries([...out].map(([k, v]) => [k, [...v]]))));
