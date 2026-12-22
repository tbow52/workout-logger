import { X } from 'lucide-react';
import { go, useRoute } from '../app/route';
import { showInChart } from '../fan/FanView';
import { lifespan, livingState, parentsOf, relationLabel } from '../model/kinship';
import { displayName } from '../model/names';
import type { ID } from '../model/types';
import { useTree } from '../store/store';
import { Avatar, Button, IconButton, openPerson } from '../ui/kit';

/** On a phone, a short card for the person just tapped, so the chart or map stays in view. */
export function Peek({ id }: { id: ID }) {
  const tree = useTree();
  const { view, center } = useRoute();
  const p = tree.people[id];
  const root = tree.meta.tree.rootId;
  const facts = [relationLabel(tree, id), lifespan(p) || (livingState(p) === 'yes' ? 'living' : '')].filter(Boolean).join(' · ');
  const up = parentsOf(tree, id);
  return (
    <div className="peek">
      <button type="button" className="peek-who" onClick={() => openPerson(id)}>
        <Avatar id={id} size={48} />
        <span><b>{displayName(p)}</b><span className="quiet">{facts}</span></span>
      </button>
      <IconButton label="Close" icon={X} onClick={() => go({ person: undefined })} />
      <div className="row">
        <Button kind="solid" onClick={() => openPerson(id)}>Open profile</Button>
        {view !== 'tree' ? <Button onClick={() => showInChart(id)}>Show in the chart</Button>
          : id !== (center ?? root) && (up.father || up.mother) && <Button onClick={() => go({ center: id === root ? undefined : id })}>Center here</Button>}
      </div>
    </div>
  );
}
