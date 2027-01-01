import { useEffect, useState } from 'react';
import { getAuthToken } from '../net/apiClient';
import { PlayerProfile, StoreItemDef } from '../types';
import { Icon } from './Icon';

const FALLBACK_STORE: StoreItemDef[] = [
  { id: 'outfit-crimson', name: 'Gurkha Crimson Guard', category: 'outfit', rarity: 'legendary', price_bp: 1200, price_uc: 180, discount_pct: 10, color_hex: '#5e2426', accent_hex: '#c2410c', description: 'Ceremonial matte-armored combat fatigues.' },
  { id: 'outfit-desert', name: 'Mustang Sand Viper', category: 'outfit', rarity: 'epic', price_bp: 750, price_uc: 110, discount_pct: 0, color_hex: '#7a6346', accent_hex: '#b09169', description: 'High-altitude desert camo tactical suit.' },
  { id: 'skin-m4-arctic', name: 'M416 Glacier Blueprint', category: 'weapon_skin', rarity: 'legendary', price_bp: 900, price_uc: 150, discount_pct: 15, color_hex: '#3b5c73', accent_hex: '#a5f3fc', description: 'Frosted anodized receiver with ice-blue accents.' },
  { id: 'skin-m4-gold', name: 'M416 Royal Brass', category: 'weapon_skin', rarity: 'epic', price_bp: 650, price_uc: 95, discount_pct: 0, color_hex: '#383024', accent_hex: '#facc15', description: 'Matte charcoal rifle with brushed brass rail.' },
  { id: 'skin-karambit-fade', name: 'Karambit Tiger Tooth', category: 'weapon_skin', rarity: 'legendary', price_bp: 800, price_uc: 120, discount_pct: 0, color_hex: '#ca8a04', accent_hex: '#fde047', description: 'Forged golden edge tactical blade.' },
  { id: 'veh-vice-coupe', name: 'Ocean Drive V8 Coupe', category: 'vehicle', rarity: 'legendary', price_bp: 1800, price_uc: 260, discount_pct: 20, color_hex: '#9d174d', accent_hex: '#00f5d4', description: 'Turbo nitro twin-exhaust street supercar.' },
  { id: 'bp-season-01', name: 'Season 01 Elite Battle Pass', category: 'battle_pass', rarity: 'legendary', price_bp: 0, price_uc: 120, discount_pct: 0, color_hex: '#f59e0b', accent_hex: '#ef4444', description: 'Unlocks all Elite Season 01 tiers & bonus BP.' }
];

const UC_PACKS = [
  { id: 'pack-60', uc: 60, usd: '$0.99' },
  { id: 'pack-325', uc: 325, usd: '$4.99' },
  { id: 'pack-660', uc: 660, usd: '$9.99' },
  { id: 'pack-1800', uc: 1800, usd: '$24.99' }
];

export function StoreModal({
  profile,
  onProfileUpdate,
  onToast,
  onClose
}: {
  profile: PlayerProfile;
  onProfileUpdate: (p: PlayerProfile) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'featured' | 'gems'>('featured');
  const [items, setItems] = useState<StoreItemDef[]>(FALLBACK_STORE);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    fetch('/api/store.php')
      .then((r) => (r.ok && (r.headers.get('content-type') || '').includes('json') ? r.json() : null))
      .then((d) => { if (Array.isArray(d?.items) && d.items.length > 0) setItems(d.items); })
      .catch(() => {});
  }, []);

  const owned = new Set(profile.ownedInventory.map((i) => i.itemId));

  const buy = async (item: StoreItemDef, currency: 'bp' | 'uc') => {
    const rawCost = currency === 'uc' ? item.price_uc : item.price_bp;
    const cost = Math.max(1, Math.round(rawCost * (1 - (item.discount_pct || 0) / 100)));
    const bal = currency === 'uc' ? profile.currencies.uc : profile.currencies.bp;
    if (bal < cost) { onToast(`Need ${cost} ${currency.toUpperCase()}!`); return; }

    setBusy(item.id);
    const token = getAuthToken();
    if (!profile.isGuest && token) {
      try {
        const res = await fetch('/api/store.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ itemId: item.id, currency })
        });
        const data = await res.json();
        setBusy('');
        if (res.ok && data?.ok && data.profile) {
          onProfileUpdate(data.profile);
          onToast(`Purchased ${item.name}!`);
          return;
        }
        onToast(data?.error || 'Purchase failed.');
        return;
      } catch {}
    }

    // Local guest demo purchase
    const next: PlayerProfile = {
      ...profile,
      currencies: {
        ...profile.currencies,
        bp: currency === 'bp' ? bal - cost : profile.currencies.bp,
        uc: currency === 'uc' ? bal - cost : profile.currencies.uc
      },
      ownedInventory: [...profile.ownedInventory, { itemId: item.id, category: item.category }]
    };
    onProfileUpdate(next);
    setBusy('');
    onToast(`Unlocked ${item.name}!`);
  };

  const claimRewardedAd = async () => {
    const token = getAuthToken();
    if (!profile.isGuest && token) {
      try {
        const res = await fetch('/api/payments.php?action=rewarded_ad', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        });
        const d = await res.json();
        if (res.ok && d?.ok && d.profile) {
          onProfileUpdate(d.profile);
          onToast(`Rewarded Crate Claimed: +${d.bpGranted} BP!`);
          return;
        }
        onToast(d?.error || 'Rewarded crate cooldown active.');
        return;
      } catch {}
    }
    onProfileUpdate({ ...profile, currencies: { ...profile.currencies, bp: profile.currencies.bp + 250 } });
    onToast('Free Daily Crate: +250 BP!');
  };

  const startTopUp = async (packId: string) => {
    const token = getAuthToken();
    if (profile.isGuest || !token) {
      onToast('Sign in with an account to use payment gateway checkout.');
      return;
    }
    try {
      const res = await fetch('/api/payments.php?action=create_intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ packId, provider: 'stripe' })
      });
      const d = await res.json();
      onToast(d?.message || 'Payment intent initialized.');
    } catch {
      onToast('Payment gateway unreachable.');
    }
  };

  return (
    <div className="buy-backdrop" onClick={onClose} style={{ zIndex: 270 }}>
      <div className="vice-modal" onClick={(e) => e.stopPropagation()}>
        <header className="buy-head">
          <div>
            <span className="cs-badge">EMPIRE RULE STORE · LIVE-OPS &amp; PASS</span>
            <h3>Armory &amp; Cosmetics</h3>
          </div>
          <div className="buy-cash">
            <span style={{ color: '#fde047', fontWeight: 700, fontSize: 13 }}>BP {profile.currencies.bp}</span>
            <span style={{ color: '#38bdf8', fontWeight: 700, fontSize: 13 }}>UC {profile.currencies.uc}</span>
            <button type="button" className="x" onClick={onClose}><Icon name="close" /></button>
          </div>
        </header>

        <div className="settings-tabs" style={{ marginBottom: 14 }}>
          <button type="button" className={tab === 'featured' ? 'active' : ''} onClick={() => setTab('featured')}>FEATURED &amp; PASS</button>
          <button type="button" className={tab === 'gems' ? 'active' : ''} onClick={() => setTab('gems')}>UC GEMS &amp; FREE CRATE</button>
        </div>

        {tab === 'featured' ? (
          <div className="mission-grid">
            {items.map((it) => {
              const has = owned.has(it.id);
              const bpCost = it.price_bp > 0 ? Math.max(1, Math.round(it.price_bp * (1 - it.discount_pct / 100))) : 0;
              const ucCost = it.price_uc > 0 ? Math.max(1, Math.round(it.price_uc * (1 - it.discount_pct / 100))) : 0;
              return (
                <div key={it.id} className="mission-card" style={{ '--mcol': it.accent_hex } as React.CSSProperties}>
                  <div className="mc-top">
                    <span>{it.rarity.toUpperCase()} · {it.category.replace('_', ' ')}</span>
                    {it.discount_pct > 0 && <em>-{it.discount_pct}%</em>}
                  </div>
                  <div style={{ height: 42, borderRadius: 8, background: `linear-gradient(135deg, ${it.color_hex}, ${it.accent_hex})`, marginBottom: 4 }} />
                  <h4>{it.name}</h4>
                  <p>{it.description}</p>
                  <div className="mc-foot" style={{ gap: 6 }}>
                    {has ? (
                      <span style={{ color: '#4ade80', fontWeight: 800, fontSize: 12 }}>OWNED ✓</span>
                    ) : (
                      <>
                        {bpCost > 0 && (
                          <button type="button" className="mc-btn" disabled={busy === it.id} onClick={() => buy(it, 'bp')}>
                            {bpCost} BP
                          </button>
                        )}
                        {ucCost > 0 && (
                          <button type="button" className="mc-btn" style={{ background: '#0ea5e9' }} disabled={busy === it.id} onClick={() => buy(it, 'uc')}>
                            {ucCost} UC
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div>
            <div className="rank-banner" style={{ marginBottom: 14 }}>
              <div>
                <small>DAILY REWARDED VIDEO CRATE</small>
                <b style={{ color: '#4ade80', fontSize: 20 }}>+250 Free BP Cash</b>
                <span>Available every 4 hours via server-verified callback.</span>
              </div>
              <button type="button" className="tdm-start" onClick={claimRewardedAd}>Claim Free Crate</button>
            </div>
            <div className="mission-grid">
              {UC_PACKS.map((pk) => (
                <div key={pk.id} className="mission-card" style={{ '--mcol': '#38bdf8' } as React.CSSProperties}>
                  <div className="mc-top"><span>HARD CURRENCY</span><em>{pk.usd}</em></div>
                  <h4>{pk.uc} UC Gems</h4>
                  <p>Server-side idempotent webhook ledger ready for Stripe, PayPal, Razorpay &amp; eSewa.</p>
                  <button type="button" className="mc-btn" style={{ background: '#0ea5e9' }} onClick={() => startTopUp(pk.id)}>
                    Checkout {pk.usd}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
