import { eventLabel } from './events';
import type { EventType, LifeEvent } from './types';

const PAST: Partial<Record<EventType, string>> = {
  birth: 'was born', christening: 'was christened', baptism: 'was baptized', adoption: 'was adopted',
  communion: 'received first communion', confirmation: 'was confirmed', graduation: 'graduated',
  emigration: 'emigrated', immigration: 'arrived', naturalization: 'became a citizen', military: 'served in the military',
  engagement: 'got engaged', banns: 'had their marriage banns read', license: 'got a marriage license', marriage: 'married',
  residence: 'lived here', census: 'was counted in a census', property: 'held property', separation: 'separated', divorce: 'divorced',
  annulment: 'had their marriage annulled', retirement: 'retired', will: 'made a will', death: 'died', burial: 'was buried', cremation: 'was cremated',
};

export const lowerFirst = (s: string): string => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
export const asA = (work: string): string => (/^(a|an|the) /i.test(work) ? work : `${/^[aeiou]/i.test(work) ? 'an' : 'a'} ${lowerFirst(work)}`);

/**
 * An event as words that follow a name, such as "was born" or "worked as a weaver". `rest` is
 * whatever the wording leaves out. Events with no wording of their own give a label to stand alone.
 */
export function happened(e: LifeEvent): { words?: string; label: string; rest?: string } {
  const label = eventLabel(e), detail = e.detail?.trim() || undefined;
  if (e.type === 'occupation' && detail) return { words: `worked as ${asA(detail)}`, label };
  if (e.type === 'education') return { words: `went to school${detail ? ` at ${detail}` : ''}`, label };
  const words = PAST[e.type];
  return { ...(words && { words }), label, ...(detail && { rest: detail }) };
}
