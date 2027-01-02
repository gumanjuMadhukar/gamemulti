import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { TouchGlyph } from '../touch/Glyphs';
import { onTouchChange, touchOn } from '../touch/input';
import { Control, Place, Spot, spotsFor, unit } from '../touch/layout';
import { TouchPad } from '../touch/pad';
import { prefs } from '../utils/controls';

const EDGE = { l: 'left', r: 'right', t: 'top', b: 'bottom' } as const;
/** Where a button goes: measured from its corner, inside the notch and the rounded edges of the screen */
export function spotStyle(ctl: Control, s: Spot, u: number): React.CSSProperties {
  const size = ctl.size * u * s.scale;
  return {
    width: size, height: size, opacity: s.opacity,
    [EDGE[s.h]]: `calc(${(s.x * u - size / 2).toFixed(1)}px + env(safe-area-inset-${EDGE[s.h]}, 0px))`,
    [EDGE[s.v]]: `calc(${(s.y * u - size / 2).toFixed(1)}px + env(safe-area-inset-${EDGE[s.v]}, 0px) * 0.6)`
  };
}
export function Button({ ctl, spot, u, children, ...rest }: { ctl: Control; spot: Spot; u: number } & React.HTMLAttributes<HTMLDivElement>) {
  return ctl.act === 'stick' ? (
    <div {...rest} className={`tp-stick ${rest.className ?? ''}`} data-tc={ctl.id} data-side={spot.h} style={{ ...spotStyle(ctl, spot, u), ...rest.style }}><i className="tp-run"><TouchGlyph name="run" /></i><i className="tp-knob" />{children}</div>
  ) : (
    <div {...rest} className={`tp-btn ${ctl.tint ?? ''} ${rest.className ?? ''}`} data-tc={ctl.id} role="button" aria-label={ctl.name} style={{ ...spotStyle(ctl, spot, u), ...rest.style }}><TouchGlyph name={ctl.icon} />{children}</div>
  );
}

/**
 * The buttons over the picture on a touch screen. React only draws them; fingers go straight to TouchPad, which
 * hands them to the game without a redraw.
 */
export const TouchControls = memo(function TouchControls({ place, vice = false, free = false }: { place: Place; vice?: boolean; free?: boolean }) {
  const on = useSyncExternalStore(onTouchChange, touchOn);
  const ref = useRef<HTMLDivElement>(null);
  const [shape, setShape] = useState(0);
  useEffect(() => {
    const sync = () => setShape((n) => n + 1);
    window.addEventListener('empire:touch-layout-changed', sync);
    window.addEventListener('resize', sync);
    return () => { window.removeEventListener('empire:touch-layout-changed', sync); window.removeEventListener('resize', sync); };
  }, []);
  const u = unit();
  const shown = useMemo(() => spotsFor(place).filter(({ ctl, spot }) => spot.on && !(ctl.id === 'fireL' && !prefs.leftFire) &&
    (!ctl.when || (ctl.when === 'vice' ? vice : ctl.when === 'free' ? free : ctl.when === prefs.touchDrive))), [place, vice, free, shape, on]);
  useEffect(() => {
    if (!on || !ref.current) return;
    const pad = new TouchPad(ref.current, place, new Map(shown.map(({ ctl }) => [ctl.id, ctl])));
    return () => pad.close();
  }, [on, place, shown]);
  if (!on) return null;
  return (
    <div className="touch-pad" ref={ref} style={{ ['--tp-o' as string]: prefs.touchOpacity }}>
      {shown.map(({ ctl, spot }) => <Button key={ctl.id} ctl={ctl} spot={spot} u={u} />)}
    </div>
  );
});
