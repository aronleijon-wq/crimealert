import { useEffect, useState } from 'react';
import { knownPosition, onPositionChange, rememberPosition, type Spot } from '@/lib/nearMe';

let asked = false;

/**
 * Where the visitor is, when the browser already knows: a position from the map's locate button,
 * or a quiet look when location was allowed before. Never shows the permission question.
 */
export function useNearMe(): Spot | null {
  const [spot, setSpot] = useState<Spot | null>(() => knownPosition());

  useEffect(() => onPositionChange(() => setSpot(knownPosition())), []);

  useEffect(() => {
    if (spot || asked || typeof navigator === 'undefined' || !navigator.geolocation || !navigator.permissions?.query) return;
    asked = true;
    navigator.permissions.query({ name: 'geolocation' as PermissionName })
      .then((status) => {
        if (status.state !== 'granted') return;
        navigator.geolocation.getCurrentPosition(
          (p) => rememberPosition({ lat: p.coords.latitude, lng: p.coords.longitude }),
          () => {},
          { maximumAge: 5 * 60 * 1000, timeout: 10_000 },
        );
      })
      .catch(() => {});
  }, [spot]);

  return spot;
}
