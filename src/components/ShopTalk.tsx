import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { goodsOf, pricesOf, understand } from '../data/shops';
import { leaveShop, onShop, order, reply, shopState, shopVersion, takeSeat } from '../utils/shopState';

interface Recognition { lang: string; interimResults: boolean; onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start(): void; stop(): void }
const SpeechIn = (window as unknown as Record<string, new () => Recognition>).SpeechRecognition ?? (window as unknown as Record<string, new () => Recognition>).webkitSpeechRecognition;

/** The conversation at a shop counter: pick something, type it, or say it */
export function ShopTalk({ npr, onPay }: { npr: number; onPay: (amount: number, label: string) => void }) {
  useSyncExternalStore(onShop, shopVersion);
  const [text, setText] = useState('');
  const [hearing, setHearing] = useState(false);
  const money = useRef(npr);
  money.current = npr;
  const mic = useRef<Recognition | null>(null);
  const { shop, step, lines, bag } = shopState;

  const goods = shop ? goodsOf(shop) : [];
  const ask = (said: string) => {
    const m = understand(said, goods);
    if (m === 'bye') leaveShop();
    else if (m === 'price') {
      const q = pricesOf(goods);
      reply(q.ne, q.en);
    } else if (m) order(m, money.current, onPay);
    else reply('बुझिनँ, फेरि भन्नुस् न?', "Sorry, I didn't catch that. Could you say it again?");
  };
  const askRef = useRef(ask);
  askRef.current = ask;

  useEffect(() => { document.body.classList.toggle('in-shop', !!shop); return () => document.body.classList.remove('in-shop'); }, [shop]);
  useEffect(() => {
    if (!shop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leaveShop(); return; }
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const p = goodsOf(shop)[Number(e.key) - 1];
      if (p) order(p, money.current, onPay);
      else if (e.key.toLowerCase() === 'e') leaveShop();
      e.stopPropagation();
    };
    // Before the game sees the key
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); mic.current?.stop(); };
  }, [shop, onPay]);

  if (!shop) return null;
  const listen = () => {
    if (hearing) { mic.current?.stop(); return; }
    const r = new SpeechIn();
    r.lang = 'en-IN';
    r.interimResults = false;
    r.onresult = (e) => askRef.current(e.results[0][0].transcript);
    r.onend = r.onerror = () => setHearing(false);
    mic.current = r;
    setHearing(true);
    r.start();
  };
  const last = lines[lines.length - 1];
  return (
    <div className="shop-talk" role="dialog" aria-label={shop.name}>
      <div className={`sleep-veil ${shopState.asleep ? 'on' : ''}`} aria-hidden="true" />
      {last && (
        <div className={`shop-line ${last.who}`} aria-live="polite">
          <small>{last.who === 'you' ? 'You' : shop.name}</small>
          <b lang="ne">{last.ne}</b>
          <span>{last.en}</span>
        </div>
      )}
      <div className={`shop-side ${step === 'busy' ? 'away' : ''}`}>
        <h3>{shop.name}<span>Rs {npr}</span></h3>
        <div className="shop-goods">
          {goods.map((p, i) => (
            <button key={p.id} type="button" disabled={step !== 'choosing'} className={npr < p.price ? 'dear' : ''} onClick={() => order(p, npr, onPay)}>
              <kbd>{i + 1}</kbd>
              <span><b lang="ne">{p.ne}</b><small>{p.en}{bag[p.id] ? `, you have ${bag[p.id]}` : ''}</small></span>
              <em>Rs {p.price}</em>
            </button>
          ))}
        </div>
        <form className="shop-say" onSubmit={(e) => { e.preventDefault(); if (text.trim()) ask(text); setText(''); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Or say: ${goods[0].ask.toLowerCase()}`} aria-label="Say something to the shopkeeper" maxLength={60} disabled={step !== 'choosing'} />
          <button type="submit" disabled={step !== 'choosing' || !text.trim()}>Ask</button>
          {SpeechIn && <button type="button" className={hearing ? 'on' : ''} onClick={listen} disabled={step !== 'choosing'} title="Your browser turns your speech into text, which may use its maker's online service">{hearing ? 'Listening' : 'Speak'}</button>}
          {shop.eatery && <button type="button" onClick={() => takeSeat()} disabled={step !== 'choosing'}>Just sit</button>}
          <button type="button" onClick={leaveShop}>Leave</button>
        </form>
        {shop.eatery ? <p>Meals are eaten at the table, with company. A room takes you to the next morning with full health.</p> : goods.some((p) => p.hp) ? <p>Food goes in your bag. Press <kbd>Z</kbd> on foot to eat it and get health back.{goods.some((p) => p.id === 'room') && ' A room takes you to the next morning with full health.'}</p> : <p>What you buy is kept in your bag.</p>}
      </div>
    </div>
  );
}
