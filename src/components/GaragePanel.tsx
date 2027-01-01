import { useState } from 'react';
import { EquippedLoadout, InventoryCategory, PlayerProfile } from '../types';
import { COSMETIC_CATALOG, CosmeticItem } from '../utils/ranks';
import { Icon } from './Icon';

export interface GarageUpgrades {
  engineLevel: number;
  gripLevel: number;
  bikeColor: string;
}

const PAINTS = [
  { label: 'Bullet Green', color: '#14532d' },
  { label: 'Royal Crimson', color: '#7f1d1d' },
  { label: 'Matte Black', color: '#18181b' },
  { label: 'Cobalt Blue', color: '#1e3a8a' }
];

export function GaragePanel({
  npr,
  upgrades,
  profile,
  onUpgrade,
  onColor,
  onEquipLoadout,
  onPurchaseItem,
  onClose
}: {
  npr: number;
  upgrades: GarageUpgrades;
  profile?: PlayerProfile;
  onUpgrade: (kind: 'engine' | 'grip', cost: number) => void;
  onColor: (color: string) => void;
  onEquipLoadout?: (next: EquippedLoadout, previewColor?: string) => void;
  onPurchaseItem?: (item: CosmeticItem) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'loadout' | 'bike'>(profile ? 'loadout' : 'bike');
  const [cat, setCat] = useState<InventoryCategory>('outfit');
  const engineCost = upgrades.engineLevel * 180;
  const gripCost = upgrades.gripLevel * 140;

  const ownedSet = new Set(profile?.ownedInventory.map((i) => i.itemId) || []);
  const items = COSMETIC_CATALOG.filter((c) => c.category === cat);

  const equip = (item: CosmeticItem) => {
    if (!profile || !onEquipLoadout) return;
    const cur = structuredClone(profile.equippedLoadout);
    if (item.category === 'outfit') {
      cur.outfitId = item.id;
      onEquipLoadout(cur, item.color);
      return;
    }
    if (item.category === 'helmet') cur.helmetId = item.id;
    else if (item.category === 'backpack') cur.backpackId = item.id;
    else if (item.category === 'weapon_skin' && item.weaponKey) cur.weaponSkins[item.weaponKey] = item.id;
    onEquipLoadout(cur);
  };

  const isEquipped = (item: CosmeticItem) => {
    if (!profile) return false;
    const eq = profile.equippedLoadout;
    if (item.category === 'outfit') return eq.outfitId === item.id;
    if (item.category === 'helmet') return eq.helmetId === item.id;
    if (item.category === 'backpack') return eq.backpackId === item.id;
    if (item.category === 'weapon_skin' && item.weaponKey) return eq.weaponSkins[item.weaponKey] === item.id;
    return false;
  };

  return (
    <aside className="panel garage-drawer" aria-label="Inventory and Garage">
      <div className="rd-head">
        <div>
          <h3>{tab === 'loadout' ? 'Inventory & Loadout' : 'Bullet Garage'}</h3>
          <small>
            BP: <b>{(profile?.currencies.bp ?? npr).toLocaleString('en-IN')}</b> · Wallet: <b>NPR {npr}</b>
          </small>
        </div>
        <button className="x" aria-label="Close panel" onClick={onClose}><Icon name="close" /></button>
      </div>

      {profile && (
        <div className="lobby-tabs" style={{ marginBottom: 10 }}>
          <button type="button" className={tab === 'loadout' ? 'active' : ''} onClick={() => setTab('loadout')}>Loadout</button>
          <button type="button" className={tab === 'bike' ? 'active' : ''} onClick={() => setTab('bike')}>Motorcycle</button>
        </div>
      )}

      {tab === 'loadout' && profile ? (
        <div>
          <div className="inv-cats">
            {([['outfit', 'Outfits'], ['helmet', 'Helmets'], ['backpack', 'Bags'], ['weapon_skin', 'Skins']] as [InventoryCategory, string][]).map(([id, lbl]) => (
              <button key={id} type="button" className={cat === id ? 'active' : ''} onClick={() => setCat(id)}>{lbl}</button>
            ))}
          </div>
          <div className="inv-list">
            {items.map((item) => {
              const owned = ownedSet.has(item.id) || item.costBp === 0;
              const eq = isEquipped(item);
              return (
                <div key={item.id} className={`inv-item ${eq ? 'eq' : ''}`}>
                  <span className="inv-swatch" style={{ background: `linear-gradient(135deg, ${item.color}, ${item.accent})` }} />
                  <div className="inv-meta">
                    <b>{item.name}</b>
                    <small className={`rar-${item.rarity}`}>{item.rarity.toUpperCase()}</small>
                  </div>
                  {owned ? (
                    <button type="button" disabled={eq} onClick={() => equip(item)}>
                      {eq ? 'Equipped' : 'Equip'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={profile.currencies.bp < item.costBp}
                      onClick={() => onPurchaseItem?.(item)}
                    >
                      {item.costBp} BP
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <div className="g-item">
            <div>
              <b>Engine Tune</b>
              <small>Level {upgrades.engineLevel} / 3 · Higher top speed</small>
            </div>
            <button disabled={upgrades.engineLevel >= 3 || npr < engineCost} onClick={() => onUpgrade('engine', engineCost)}>
              {upgrades.engineLevel >= 3 ? 'MAX' : `NPR ${engineCost}`}
            </button>
          </div>
          <div className="g-item">
            <div>
              <b>Tires &amp; Brake Grip</b>
              <small>Level {upgrades.gripLevel} / 3 · Tighter handling</small>
            </div>
            <button disabled={upgrades.gripLevel >= 3 || npr < gripCost} onClick={() => onUpgrade('grip', gripCost)}>
              {upgrades.gripLevel >= 3 ? 'MAX' : `NPR ${gripCost}`}
            </button>
          </div>
          <div className="g-paints">
            <small>Fuel Tank Paint</small>
            <div className="color-row">
              {PAINTS.map((p) => (
                <button
                  key={p.color}
                  type="button"
                  className={`color-dot ${upgrades.bikeColor === p.color ? 'active' : ''}`}
                  style={{ background: p.color }}
                  aria-label={p.label}
                  onClick={() => onColor(p.color)}
                />
              ))}
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
