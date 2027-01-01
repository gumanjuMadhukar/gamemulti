import { ARENA_WEAPONS, arenaState } from '../utils/arenaState';
import { Icon } from './Icon';

export function ArenaBuyMenu({
  npr,
  onSpend,
  onClose
}: {
  npr: number;
  onSpend: (cost: number, label: string) => boolean;
  onClose: () => void;
}) {
  const buyWeapon = (idx: number) => {
    const w = ARENA_WEAPONS[idx];
    if (w.price === 0 || arenaState.weaponIdx === idx) {
      arenaState.weaponIdx = idx;
      arenaState.ammo[idx] = w.magSize;
      arenaState.reloading = false;
      return;
    }
    if (onSpend(w.price, `Equipped ${w.label} (-NPR ${w.price})`)) {
      arenaState.weaponIdx = idx;
      arenaState.ammo[idx] = w.magSize;
      arenaState.reloading = false;
    }
  };

  const items: { id: string; title: string; desc: string; cost: number; disabled?: boolean; action: () => void }[] = [
    {
      id: 'kevlar',
      title: 'Kevlar Vest + Armor',
      desc: `Absorbs 50% body damage (${arenaState.armor}/100)`,
      cost: 180,
      disabled: arenaState.armor >= 100,
      action: () => {
        if (onSpend(180, 'Kevlar Armor Refilled (100/100)')) arenaState.armor = 100;
      }
    },
    {
      id: 'helmet',
      title: 'Tactical Helmet',
      desc: arenaState.helmet ? 'Equipped (cuts headshot damage)' : 'Missing — buy protection!',
      cost: 140,
      disabled: arenaState.helmet,
      action: () => {
        if (onSpend(140, 'Tactical Helmet Equipped!')) arenaState.helmet = true;
      }
    },
    {
      id: 'frag',
      title: 'Frag Grenade [G]',
      desc: `Owned: ${arenaState.grenades} · High-explosive splash`,
      cost: 120,
      action: () => {
        if (onSpend(120, '+1 Frag Grenade [G]')) arenaState.grenades += 1;
      }
    },
    {
      id: 'flash',
      title: 'Flashbang [X]',
      desc: `Owned: ${arenaState.flashbangs} · Blinds nearby enemies`,
      cost: 90,
      action: () => {
        if (onSpend(90, '+1 Flashbang [X]')) arenaState.flashbangs += 1;
      }
    },
    {
      id: 'medkit',
      title: 'First-Aid Medkit [H]',
      desc: `Owned: ${arenaState.medkits} · Restores +50 HP`,
      cost: 100,
      action: () => {
        if (onSpend(100, '+1 First-Aid Medkit [H]')) arenaState.medkits += 1;
      }
    }
  ];

  return (
    <div className="buy-backdrop" onClick={onClose}>
      <div className="buy-modal" onClick={(e) => e.stopPropagation()}>
        <header className="buy-head">
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <img
              src="/assets/arena/loot_crate.jpg"
              alt="Tactical supply crate"
              style={{ width: 68, height: 52, objectFit: 'cover', borderRadius: 8, border: '1px solid rgba(56,189,248,0.4)' }}
            />
            <div>
              <span className="cs-badge">TACTICAL ARMORY · PRESS [F2] TO CLOSE</span>
              <h3>Buy Equipment</h3>
            </div>
          </div>
          <div className="buy-cash">
            <small>CASH / NPR</small>
            <b>NPR {npr.toLocaleString('en-IN')}</b>
            <button type="button" className="x" onClick={onClose}><Icon name="close" /></button>
          </div>
        </header>

        <div className="buy-grid">
          <section>
            <h4>Primary &amp; Sidearms</h4>
            {ARENA_WEAPONS.filter((w) => w.id !== 'knife').map((w, idx) => (
              <button
                key={w.id}
                type="button"
                className={`buy-row ${arenaState.weaponIdx === idx ? 'active' : ''}`}
                disabled={w.price > 0 && npr < w.price}
                onClick={() => buyWeapon(idx)}
              >
                <div>
                  <b>[{w.key}] {w.label}</b>
                  <small>DMG {w.damage}{w.pellets > 1 ? `×${w.pellets}` : ''} · Mag {w.magSize}</small>
                </div>
                <span>{w.price === 0 ? 'FREE' : `NPR ${w.price}`}</span>
              </button>
            ))}
          </section>

          <section>
            <h4>Gear &amp; Utilities</h4>
            {items.map((it) => (
              <button
                key={it.id}
                type="button"
                className="buy-row"
                disabled={it.disabled || npr < it.cost}
                onClick={it.action}
              >
                <div>
                  <b>{it.title}</b>
                  <small>{it.desc}</small>
                </div>
                <span>{it.disabled ? 'FULL' : `NPR ${it.cost}`}</span>
              </button>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
