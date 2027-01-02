import { useState } from 'react';
import { shareUrl } from '../net/server';
import { invite, MODE_NAMES, whereabouts } from '../net/rooms';
import type { ChatMessage, RemotePlayer, RoomInfo } from '../net/multiplayer';
import { Icon } from './Icon';

export function RoomPanel({ room, myId, online, place, localX, localZ, players, chat, onClose, onKick, onPromote, onToggleMute, onLeave, onRooms, onOpen, onReady, onSay, onGoTo, onGather, onJoinMatch }: {
  room: RoomInfo;
  myId: string | null;
  online: boolean;
  /** Where this player is, as the others are told */
  place: string;
  localX: number;
  localZ: number;
  /** The others, with their newest positions */
  players: Map<string, RemotePlayer>;
  chat: ChatMessage[];
  onClose: () => void;
  onKick: (id: string) => void;
  onPromote: (id: string) => void;
  onToggleMute: (id: string) => void;
  onLeave: () => void;
  onRooms: () => void;
  onOpen: (open: boolean) => void;
  onReady: (on: boolean) => void;
  onSay: (text: string) => void;
  onGoTo: (p: RemotePlayer) => void;
  onGather: () => void;
  /** Set while a squad match runs that this player is not in */
  onJoinMatch?: () => void;
}) {
  const [note, setNote] = useState('');
  const [text, setText] = useState('');
  const isHost = online && myId === room.hostId;
  const me = room.players.find((p) => p.id === myId);
  const host = room.players.find((p) => p.id === room.hostId);
  const inCity = !/^(lobby|arena|classic|sky)/.test(place);
  const share = async () => { setNote(await invite(room.code, me?.name ?? 'A friend')); window.setTimeout(() => setNote(''), 2500); };

  return (
    <aside className="panel room-drawer" aria-label="Room">
      <div className="rd-head">
        <div>
          <h3>{room.name}</h3>
          <small>Code: <b>{room.code}</b> · {room.count}/{room.maxPlayers} · {room.open === false ? 'Private' : 'Public'}</small>
        </div>
        <button className="x" aria-label="Close room panel" onClick={onClose}><Icon name="close" /></button>
      </div>

      {online ? (
        <>
          <div className="rd-share">
            <input readOnly aria-label="Invite link" value={shareUrl(room.code)} onFocus={(e) => e.currentTarget.select()} />
            <button onClick={share}><Icon name="copy" size={15} />{note || 'Invite'}</button>
          </div>
          {onJoinMatch && <button className="rd-main" onClick={onJoinMatch}>Join the squad match ({MODE_NAMES[room.match!.mode]})</button>}
          <div className="rd-tools">
            <button onClick={onRooms}>Find rooms</button>
            {isHost && <button onClick={() => onOpen(room.open === false)}>{room.open === false ? 'Make public' : 'Make private'}</button>}
            {isHost && room.count > 1 && !/^(arena|classic|sky)/.test(place) && <button onClick={onGather}>Call everyone here</button>}
            {!isHost && place === 'lobby' && <button onClick={() => onReady(!me?.ready)}>{me?.ready ? 'Not ready' : 'Ready'}</button>}
          </div>
        </>
      ) : (
        <p className="rd-offline">You are playing alone: the game server cannot be reached. The room comes back by itself when it can.</p>
      )}

      <div className="rd-list">
        {room.players.map((p) => {
          const isMe = p.id === myId, now = players.get(p.id) ?? p, near = !isMe && inCity && now.place === place;
          const where = isMe ? whereabouts({ place }) : near ? `${Math.round(Math.hypot(now.x - localX, now.z - localZ))} m away` : whereabouts(now);
          return (
            <div key={p.id} className="rd-player">
              <div className="rd-info">
                <span className="rd-color" style={{ background: p.team === 'bravo' ? '#1d4ed8' : '#991b1b' }} title={p.team === 'bravo' ? 'Bravo' : 'Alpha'} />
                <div>
                  <b>
                    {p.name}{isMe ? ' (you)' : ''} {p.id === room.hostId && <span className="host"><Icon name="crown" size={13} />Host</span>}
                  </b>
                  <small>{where}{p.ready ? ' · Ready' : ''}{p.muted ? ' · Muted' : ''}</small>
                </div>
              </div>
              {!isMe && (
                <div className="rd-actions">
                  {now.place && !/^(lobby|arena|classic|sky)/.test(now.place) && !place.startsWith('arena') && place !== 'classic' && <button onClick={() => onGoTo(now)}>Go to</button>}
                  {isHost && (
                    <>
                      <button onClick={() => onToggleMute(p.id)}>{p.muted ? 'Unmute' : 'Mute'}</button>
                      <button onClick={() => onPromote(p.id)}>Make host</button>
                      <button className="danger" onClick={() => onKick(p.id)}>Remove</button>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {online && (
        <div className="rd-chat">
          <div aria-live="polite">{chat.slice(-6).map((m) => <p key={m.id}><b>{m.name}</b> {m.text}</p>)}{!chat.length && <p className="none">Messages here reach everyone in the room{host ? `, wherever they are` : ''}.</p>}</div>
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) onSay(text.trim()); setText(''); }}>
            <input aria-label="Message to the room" maxLength={140} placeholder="Message to the room" value={text} onChange={(e) => setText(e.target.value)} />
            <button type="submit" aria-label="Send"><Icon name="send" size={16} /></button>
          </form>
        </div>
      )}
      {online && room.count > 1 && <button className="rd-leave" onClick={onLeave}>Leave room</button>}
    </aside>
  );
}
