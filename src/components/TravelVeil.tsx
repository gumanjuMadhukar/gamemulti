import { useSyncExternalStore } from 'react';
import { onTravel, travelName } from '../utils/travel';

/** Covers the jump to a marked place until the streets there are built */
export function TravelVeil() {
  const to = useSyncExternalStore(onTravel, travelName);
  return <div className={`travel-veil ${to ? 'on' : ''}`} role="status">{to && <><span>Teleporting to</span><b>{to}</b></>}</div>;
}
