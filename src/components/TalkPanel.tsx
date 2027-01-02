import { useEffect, useSyncExternalStore } from 'react';
import { askAbout, endTalk, onTalk, talk, talkVersion, TOPICS } from '../utils/talkState';

/** A chat with somebody in the square, or across the table while eating */
export function TalkPanel() {
  useSyncExternalStore(onTalk, talkVersion);
  const { who, lines, busy, meal, left, seat } = talk;
  useEffect(() => { document.body.classList.toggle('in-talk', !!who); return () => document.body.classList.remove('in-talk'); }, [who]);
  useEffect(() => {
    if (!who) return;
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'e') { e.preventDefault(); endTalk(); } else if (TOPICS[Number(k) - 1]) askAbout(TOPICS[Number(k) - 1]);
      e.stopPropagation();
    };
    // Before the game sees the key
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [who]);
  if (!who) return null;
  const last = lines[lines.length - 1];
  return (
    <div className="shop-talk" role="dialog" aria-label={`Talking to ${who.name}`}>
      {last && (
        <div className={`shop-line ${last.mine ? 'you' : 'keeper'}`} aria-live="polite">
          <small>{last.mine ? 'You' : who.name}</small>
          <b lang="ne">{last.say.ne}</b>
          <span>{last.say.en}</span>
        </div>
      )}
      <div className="shop-side">
        <h3>{who.name}</h3>
        {meal && <p>{meal.en}<progress value={1 - left} max={1} aria-label="Eaten" /></p>}
        <div className="shop-goods">
          {TOPICS.map((t, i) => (
            <button key={t.id} type="button" disabled={busy} onClick={() => askAbout(t)}>
              <kbd>{i + 1}</kbd>
              <span><b lang="ne">{t.ask.ne}</b><small>{t.ask.en}</small></span>
            </button>
          ))}
        </div>
        <form className="shop-say" onSubmit={(e) => e.preventDefault()}><button type="button" onClick={endTalk}>{seat ? 'Stand up' : 'Say goodbye'}</button></form>
      </div>
    </div>
  );
}
