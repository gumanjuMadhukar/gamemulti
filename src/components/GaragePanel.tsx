import { Icon } from './Icon';

export interface GarageUpgrades {
  engineLevel: number; // 1..3
  gripLevel: number;   // 1..3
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
  onUpgrade,
  onColor,
  onClose
}: {
  npr: number;
  upgrades: GarageUpgrades;
  onUpgrade: (kind: 'engine' | 'grip', cost: number) => void;
  onColor: (color: string) => void;
  onClose: () => void;
}) {
  const engineCost = upgrades.engineLevel * 180;
  const gripCost = upgrades.gripLevel * 140;

  return (
    <aside className="panel garage-drawer" aria-label="Garage">
      <div className="rd-head">
        <div>
          <h3>Bullet Garage</h3>
          <small>Wallet: <b>NPR {npr}</b></small>
        </div>
        <button className="x" aria-label="Close garage" onClick={onClose}><Icon name="close" /></button>
      </div>

      <div className="g-item">
        <div>
          <b>Engine Tune</b>
          <small>Level {upgrades.engineLevel} / 3 · Higher top speed</small>
        </div>
        <button
          disabled={upgrades.engineLevel >= 3 || npr < engineCost}
          onClick={() => onUpgrade('engine', engineCost)}
        >
          {upgrades.engineLevel >= 3 ? 'MAX' : `NPR ${engineCost}`}
        </button>
      </div>

      <div className="g-item">
        <div>
          <b>Tires &amp; Brake Grip</b>
          <small>Level {upgrades.gripLevel} / 3 · Tighter handling</small>
        </div>
        <button
          disabled={upgrades.gripLevel >= 3 || npr < gripCost}
          onClick={() => onUpgrade('grip', gripCost)}
        >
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
              aria-pressed={upgrades.bikeColor === p.color}
              onClick={() => onColor(p.color)}
            />
          ))}
        </div>
      </div>
    </aside>
  );
}
