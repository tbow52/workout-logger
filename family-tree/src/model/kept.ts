import type { ID } from './types';

/**
 * Record numbers only mean something inside one file. So kept lines point to this app's own ids,
 * written @{id}@, and get the right numbers when they are exported.
 */
export const linkTo = (id: ID): string => `@{${id}}@`;
const LINK = / @\{([^{}]+)\}@$/;
export const linkIn = (line: string): ID | undefined => line.match(LINK)?.[1];
export const relink = (lines: string[] | undefined, to: (id: ID) => ID): string[] | undefined =>
  lines?.map((l) => l.replace(LINK, (_, id: ID) => ` ${linkTo(to(id))}`));

/** Adds kept lines to others, a whole record at a time, leaving out those already there. */
export function joinKept(a: string[] | undefined, b: string[] | undefined): string[] | undefined {
  const records = (lines: string[] = []) => lines.join('\n').split(/\n(?=1 )/).filter(Boolean);
  const all = [...new Set([...records(a), ...records(b)])];
  return all.length ? all.flatMap((r) => r.split('\n')) : undefined;
}
