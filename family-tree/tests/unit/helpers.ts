import { parseDate } from '../../src/model/dates';
import { emptyTree, type ChildLink, type EventType, type Person, type Sex, type Tree } from '../../src/model/types';

/** Builds small trees for tests. All names are made up. */
export function person(tree: Tree, id: string, name: string, sex: Sex = 'U', facts: Partial<Record<EventType, string>> = {}): Person {
  const [given, surname] = name.split('/').map((s) => s.trim());
  const p: Person = {
    id, sex, names: [{ given, ...(surname && { surname }) }],
    events: Object.entries(facts).map(([type, date], i) => ({ id: `${id}e${i}`, type: type as EventType, date: parseDate(date) })),
  };
  tree.people[id] = p;
  return p;
}

export function family(tree: Tree, id: string, partners: string[], children: (string | ChildLink)[] = []) {
  tree.families[id] = { id, partners, children: children.map((c) => (typeof c === 'string' ? { id: c } : c)), events: [] };
  return tree.families[id];
}

export function threeGenerations(): Tree {
  const t = emptyTree('Test');
  person(t, 'me', 'Robin/Hale');
  person(t, 'dad', 'Peter/Hale', 'M', { birth: '1950' });
  person(t, 'mom', 'Anna/Hale', 'F', { birth: '1952' });
  person(t, 'ff', 'Lars/Hale', 'M', { birth: '1920', death: '1990' });
  person(t, 'fm', 'Karin/Hale', 'F', { birth: '1922' });
  person(t, 'mf', 'Viktor/Moss', 'M');
  person(t, 'mm', 'Selma/Moss', 'F');
  family(t, 'f1', ['dad', 'mom'], ['me']);
  family(t, 'f2', ['ff', 'fm'], ['dad']);
  family(t, 'f3', ['mm', 'mf'], [{ id: 'mom', unsure: ['mf'] }]);
  t.meta.tree.rootId = 'me';
  return t;
}
