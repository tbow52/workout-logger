import { useEffect } from 'react';
import { fold } from '../model/names';
import { useStore, store } from '../store/store';
import { places } from './index';

const tried = new Set<string>();

/**
 * Puts places on the map as they're added, whether typed, imported or read from a document. Places it
 * can't find stay in the list on the map, ready for a pin.
 */
export function useLocateEverything(): void {
  const { tree, phase, confirmed } = useStore();
  const { canEdit } = store().backend;
  useEffect(() => {
    if (phase !== 'ready' || !confirmed || !canEdit) return;
    const lost = Object.values(tree.places).filter((p) => p.lat === undefined && !tried.has(`${p.id}${p.name}`));
    if (!lost.length) return;
    const mine = store();
    const t = setTimeout(async () => {
      lost.forEach((p) => tried.add(`${p.id}${p.name}`));
      const hits = await places().then((f) => f.locate(lost.map((p) => p.name))).catch(() => undefined);
      if (!hits?.some(Boolean)) return;
      mine.tidy((d) => {
        lost.forEach((p, i) => {
          const hit = hits[i], row = d.places[p.id];
          if (!hit || !row || row.lat !== undefined || row.name !== p.name) return;
          Object.assign(row, { lat: hit.lat, lon: hit.lon, via: hit.via });
          if (hit.guess) row.guess = true;
          if (fold(hit.label) !== fold(p.name)) row.now = hit.label;
        });
      });
    }, 700);
    return () => clearTimeout(t);
  }, [tree.places, phase, confirmed, canEdit]);
}
