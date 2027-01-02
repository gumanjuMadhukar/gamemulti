import { apiUrl } from '../net/server';
import { useEffect, useState } from 'react';
import { VICE_MISSIONS, ViceMission } from '../data/missions';
import { LeaderboardRow, PlayerProfile } from '../types';
import { nextRankTierOf, rankTierOf, SEASON_TASKS, SeasonTask } from '../utils/ranks';
import { viceState } from '../utils/viceState';
import { Icon } from './Icon';

export function MissionBoard({
  profile,
  initialTab = 'seasons',
  onClaimReward,
  onStartMission,
  onCancelMission,
  onClose
}: {
  profile?: PlayerProfile;
  initialTab?: 'seasons' | 'history' | 'story';
  onClaimReward?: (task: SeasonTask) => void;
  onStartMission: (m: ViceMission) => void;
  onCancelMission: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'seasons' | 'leaderboard' | 'history' | 'story'>(profile ? initialTab : 'story');
  const [leaders, setLeaders] = useState<LeaderboardRow[]>([]);

  useEffect(() => {
    if (tab !== 'leaderboard') return;
    fetch(apiUrl('/api/leaderboards.php?mode=ranked'))
      .then((r) => (r.ok && (r.headers.get('content-type') || '').includes('json') ? r.json() : null))
      .then((d) => { if (Array.isArray(d?.rows)) setLeaders(d.rows); })
      .catch(() => {});
  }, [tab]);
  const tier = rankTierOf(profile?.rankPoints ?? 1200);
  const nextTier = nextRankTierOf(profile?.rankPoints ?? 1200);
  const rp = profile?.rankPoints ?? 1200;
  const pct = nextTier ? Math.min(100, Math.round(((rp - tier.minRp) / Math.max(1, nextTier.minRp - tier.minRp)) * 100)) : 100;

  return (
    <div className="buy-backdrop" onClick={onClose} style={{ zIndex: 250 }}>
      <div className="vice-modal" onClick={(e) => e.stopPropagation()}>
        <header className="buy-head">
          <div>
            <span className="vice-badge">SEASON {profile?.seasonId ?? 'S01'} · RANK, HISTORY &amp; STORY</span>
            <h3>Command Center</h3>
          </div>
          <button type="button" className="x" aria-label="Close panel" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>

        <div className="settings-tabs" style={{ marginBottom: 14 }}>
          {profile && <button type="button" className={tab === 'seasons' ? 'active' : ''} onClick={() => setTab('seasons')}>SEASONS &amp; RANK</button>}
          {profile && <button type="button" className={tab === 'leaderboard' ? 'active' : ''} onClick={() => setTab('leaderboard')}>LEADERBOARDS</button>}
          {profile && <button type="button" className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>MATCH HISTORY ({profile.matchHistory.length})</button>}
          <button type="button" className={tab === 'story' ? 'active' : ''} onClick={() => setTab('story')}>VICE MISSIONS ({viceState.completedIds.size}/{VICE_MISSIONS.length})</button>
        </div>

        {tab === 'leaderboard' && profile && (
          <div className="mvp-board" style={{ width: '100%', boxShadow: 'none', padding: 0, background: 'transparent', border: 0 }}>
            <table>
              <thead><tr><th>#</th><th>OPERATOR</th><th>RANK</th><th>RP</th><th>WINS</th><th>KILLS</th></tr></thead>
              <tbody>
                {(leaders.length > 0 ? leaders : [{ username: profile.username, level: profile.level, rank_tier: profile.rankTier, rank_points: profile.rankPoints, total_wins: profile.stats.wins, total_kills: profile.stats.kills, total_damage: profile.stats.damage }]).map((row, idx) => (
                  <tr key={row.username} className={row.username === profile.username ? 'you' : ''}>
                    <td><b>#{idx + 1}</b></td>
                    <td>{row.username}</td>
                    <td>{row.rank_tier}</td>
                    <td>{row.rank_points}</td>
                    <td>{row.total_wins}</td>
                    <td>{row.total_kills}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'seasons' && profile && (
          <div>
            <div className="rank-banner">
              <div>
                <small>CURRENT RANK TIER</small>
                <b style={{ color: tier.color }}>{tier.name}</b>
                <span>{rp} RP {nextTier ? `→ ${nextTier.name} (${nextTier.minRp} RP)` : '(MAX TIER)'}</span>
              </div>
              <div className="rank-stats">
                <span><b>{profile.stats.matches}</b> Matches</span>
                <span><b>{profile.stats.wins}</b> Wins</span>
                <span><b>{profile.stats.kills}</b> Kills</span>
                <span><b>{profile.stats.damage}</b> DMG</span>
              </div>
            </div>
            <div className="bl-track" style={{ margin: '10px 0 16px' }}><i style={{ width: `${pct}%`, background: tier.color }} /></div>

            <div className="mission-grid">
              {SEASON_TASKS.map((t) => {
                const cur = profile.stats[t.metric];
                const done = cur >= t.target;
                const claimed = profile.claimedRewards.includes(t.id);
                return (
                  <div key={t.id} className={`mission-card ${claimed ? 'done' : ''}`} style={{ '--mcol': '#f97316' } as React.CSSProperties}>
                    <div className="mc-top">
                      <span>SEASON TASK</span>
                      <em>{Math.min(cur, t.target)}/{t.target}</em>
                    </div>
                    <h4>{t.title}</h4>
                    <p>{t.desc}</p>
                    <div className="mc-foot">
                      <b>+{t.bpReward} BP · +{t.xpReward} XP</b>
                      <button
                        type="button"
                        className="mc-btn"
                        disabled={!done || claimed}
                        onClick={() => onClaimReward?.(t)}
                      >
                        {claimed ? 'Claimed' : done ? 'Claim' : 'Locked'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'history' && profile && (
          <div className="mvp-board" style={{ width: '100%', boxShadow: 'none', padding: 0, background: 'transparent', border: 0 }}>
            {profile.matchHistory.length === 0 ? (
              <p style={{ color: '#94a3b8', padding: '16px 0' }}>No matches recorded yet. Deploy into Classic, Ranked, or Arcade CS to log history!</p>
            ) : (
              <table>
                <thead>
                  <tr><th>MODE</th><th>MAP</th><th>RANK #</th><th>K</th><th>HS</th><th>DMG</th><th>RP</th><th>BP</th></tr>
                </thead>
                <tbody>
                  {profile.matchHistory.map((h) => (
                    <tr key={h.id}>
                      <td>{h.mode.toUpperCase()}</td>
                      <td>{h.map_id}</td>
                      <td><b>#{h.placement}</b>/{h.total_players}</td>
                      <td>{h.kills}</td>
                      <td>{h.headshots}</td>
                      <td>{h.damage}</td>
                      <td style={{ color: h.rp_delta >= 0 ? '#4ade80' : '#f87171' }}>{h.rp_delta >= 0 ? `+${h.rp_delta}` : h.rp_delta}</td>
                      <td style={{ color: '#fde047' }}>+{h.bp_earned}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === 'story' && (
          <div className="mission-grid">
            {VICE_MISSIONS.map((m) => {
              const done = viceState.completedIds.has(m.id);
              const active = viceState.activeMissionId === m.id;
              return (
                <div key={m.id} className={`mission-card ${done ? 'done' : ''} ${active ? 'active' : ''}`} style={{ '--mcol': m.accent } as React.CSSProperties}>
                  <div className="mc-top">
                    <span>{m.code}</span>
                    <em>{done ? 'PASSED ✓' : active ? 'ACTIVE' : `${m.timeLimitSec}s`}</em>
                  </div>
                  <h4>{m.title}</h4>
                  <small className="mc-giver">From: {m.giver}</small>
                  <p>{m.briefing}</p>
                  <div className="mc-foot">
                    <b>+NPR {m.rewardNpr} · +{m.rewardXp} XP</b>
                    {active ? (
                      <button type="button" className="mc-btn cancel" onClick={() => { onCancelMission(); onClose(); }}>Cancel</button>
                    ) : (
                      <button type="button" className="mc-btn" onClick={() => { onStartMission(m); onClose(); }}>{done ? 'Replay' : 'Start'}</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
