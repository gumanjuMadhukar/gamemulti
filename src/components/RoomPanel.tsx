import { shareUrl } from '../net/server';
import { useState } from 'react';
import { Icon } from './Icon';
import { RoomInfo } from '../net/multiplayer';

export function RoomPanel({
  room,
  myId,
  localX,
  localZ,
  onClose,
  onKick,
  onPromote,
  onToggleMute,
  onLeave
}: {
  room: RoomInfo;
  myId: string | null;
  localX: number;
  localZ: number;
  onClose: () => void;
  onKick: (id: string) => void;
  onPromote: (id: string) => void;
  onToggleMute: (id: string) => void;
  onLeave: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const isHost = myId === room.hostId;
  const link = shareUrl(room.code);

  const copyLink = () => {
    navigator.clipboard?.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <aside className="panel room-drawer" aria-label="Room">
      <div className="rd-head">
        <div>
          <h3>{room.name}</h3>
          <small>
            Code: <b>{room.code}</b> · {room.mode} · {room.count}/{room.maxPlayers}
          </small>
        </div>
        <button className="x" aria-label="Close room panel" onClick={onClose}><Icon name="close" /></button>
      </div>

      <div className="rd-share">
        <input readOnly aria-label="Invite link" value={link} onFocus={(e) => e.currentTarget.select()} />
        <button onClick={copyLink}><Icon name="copy" size={15} />{copied ? 'Copied' : 'Copy link'}</button>
      </div>

      <div className="rd-list">
        {room.players.map((p) => {
          const isMe = p.id === myId;
          const dist = isMe ? 0 : Math.round(Math.hypot(p.x - localX, p.z - localZ));
          return (
            <div key={p.id} className="rd-player">
              <div className="rd-info">
                <span className="rd-color" style={{ background: p.color }} />
                <div>
                  <b>
                    {p.name}{isMe ? ' (you)' : ''} {p.id === room.hostId && <span className="host"><Icon name="crown" size={13} />Host</span>}
                  </b>
                  <small>
                    {isMe ? 'Riding now' : `${dist} m away`}
                    {p.muted ? ' · Muted' : ''}
                  </small>
                </div>
              </div>
              {isHost && !isMe && (
                <div className="rd-actions">
                  <button title={p.muted ? 'Unmute' : 'Mute'} onClick={() => onToggleMute(p.id)}>
                    {p.muted ? 'Unmute' : 'Mute'}
                  </button>
                  <button title="Make Host" onClick={() => onPromote(p.id)}>Make host</button>
                  <button className="danger" title="Kick Player" onClick={() => onKick(p.id)}>Kick</button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button className="rd-leave" onClick={onLeave}>Leave room</button>
    </aside>
  );
}
