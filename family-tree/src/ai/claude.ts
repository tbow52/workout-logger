import { useEffect, useState } from 'react';
import { inPage, service, type Sample } from '../app/host';

/**
 * One way to ask Claude, whichever way the app is running. Inside a Claude artifact the page uses the
 * viewer's own Claude account. On your own site it uses an API key you enter.
 *
 * Nothing here runs by itself: every call starts from someone pressing a button.
 */
export interface Claude {
  via: 'page' | 'key';
  /** Most pictures one request can carry, or 0 when pictures aren't allowed. */
  pictures: number;
  /** Pixels a picture is reduced to before Claude sees it. Larger pages are sent in overlapping parts. */
  pixels: number;
  text(prompt: string, options: AskOptions & { onText: (sofar: string) => void }): Promise<string>;
  json(prompt: string, options: AskOptions & { schema: object; images?: Blob[] }): Promise<unknown>;
}
interface AskOptions {
  signal: AbortSignal;
}

export type Problem = 'stopped' | 'denied' | 'limit' | 'refused' | 'offline' | 'format' | 'key' | 'picture' | 'cut' | 'blank';
const SAY: Record<Problem, string> = {
  stopped: 'Stopped.',
  denied: "Claude isn't switched on for this page, or you said no when it asked. Reload the page to be asked again.",
  limit: "You've reached your Claude usage limit for now. Try again later.",
  refused: 'Claude declined this one. Nothing was saved.',
  offline: "Claude couldn't be reached. Try again in a minute.",
  format: "Claude's answer came back garbled. Try again.",
  key: "That API key wasn't accepted. Check it and enter it again.",
  picture: "Claude couldn't open this picture. Try a JPEG or PNG copy.",
  blank: 'Claude found no writing on this page.',
  cut: 'There was too much on this page to read in one go. Split it into parts and add them separately.',
};
export class ClaudeError extends Error {
  constructor(readonly kind: Problem) {
    super(SAY[kind]);
  }
}

const PAGE_CODES: Record<string, Problem> = {
  cancelled: 'stopped', aborted: 'stopped', not_granted: 'denied', sampling_disabled: 'denied', not_declared: 'denied', images_unavailable: 'denied',
  rate_limited: 'limit', refused: 'refused', empty_completion: 'format', invalid_json: 'format', image_rejected: 'picture',
};

function fromPage(sample: Sample, pictures: number): Claude {
  const run = async <T>(signal: AbortSignal, ask: () => Promise<T>): Promise<T> => {
    try {
      return await ask();
    } catch (e) {
      if (signal.aborted) throw new ClaudeError('stopped');
      throw e instanceof ClaudeError ? e : new ClaudeError(PAGE_CODES[(e as { code?: string }).code ?? ''] ?? 'offline');
    }
  };
  return {
    via: 'page', pictures, pixels: 1_200_000,
    text: (prompt, { signal, onText }) => run(signal, async () => (await sample(prompt, { signal, onText: (e) => onText(e.text) })).text.trim()),
    json: (prompt, { signal, images }) => run(signal, () => sample.json(prompt, { signal, ...(images?.length && { images }) })),
  };
}

const KEY = 'family-tree.api-key';
let key = '';
export const savedKey = (): string => {
  if (key) return key;
  try {
    key = localStorage.getItem(KEY) ?? '';
  } catch {
    // Storage is off: the key lasts until the page closes.
  }
  return key;
};
export function setKey(value: string, remember: boolean): void {
  key = value.trim();
  ready = undefined;
  try {
    if (key && remember) localStorage.setItem(KEY, key);
    else localStorage.removeItem(KEY);
  } catch {
    // As above.
  }
  listeners.forEach((fn) => fn());
}

async function fromKey(apiKey: string): Promise<Claude> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // The key is typed in by the person whose browser this is and goes only to api.anthropic.com.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  type Content = NonNullable<Parameters<typeof client.beta.messages.stream>[0]['messages'][number]['content']>;
  const run = async (content: Content, signal: AbortSignal, effort: 'medium' | 'high', schema?: object, onText?: (s: string) => void) => {
    try {
      const stream = client.beta.messages.stream({
        model: 'claude-opus-5-6',
        max_tokens: 64000,
        thinking: { type: 'adaptive' },
        output_config: { effort, ...(schema && { format: { type: 'json_schema' as const, schema: schema as Record<string, unknown> } }) },
        // Old records mention illness, war and death. If a safety check trips on one, another model reads it.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        messages: [{ role: 'user', content }],
      }, { signal });
      if (onText) stream.on('text', (_, sofar) => onText(sofar));
      const message = await stream.finalMessage();
      const why: string | null = message.stop_reason;
      if (why === 'refusal') throw new ClaudeError('refused');
      if (why === 'max_tokens' || why === 'model_context_window_exceeded') throw new ClaudeError('cut');
      if (why === 'schema_enforcement_failed') throw new ClaudeError('format');
      return message.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
    } catch (e) {
      if (e instanceof ClaudeError) throw e;
      if (signal.aborted) throw new ClaudeError('stopped');
      const status = (e as { status?: number }).status;
      throw new ClaudeError(status === 401 || status === 403 ? 'key' : status === 429 ? 'limit' : status === 400 || status === 413 ? 'picture' : 'offline');
    }
  };
  return {
    via: 'key', pictures: 12, pixels: 3_600_000,
    text: (prompt, { signal, onText }) => run(prompt, signal, 'medium', undefined, onText),
    json: async (prompt, { signal, schema, images = [] }) => {
      const pictures = await Promise.all(images.map(async (b) => ({
        type: 'image' as const, source: { type: 'base64' as const, media_type: b.type as 'image/jpeg', data: await base64(b) },
      })));
      const text = await run([...pictures, { type: 'text', text: prompt }], signal, 'high', schema);
      try {
        return JSON.parse(text);
      } catch {
        throw new ClaudeError('format');
      }
    },
  };
}

const base64 = (b: Blob): Promise<string> => new Promise((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok((r.result as string).split(',')[1]);
  r.onerror = () => bad(r.error);
  r.readAsDataURL(b);
});

let ready: Promise<Claude | null> | undefined;
const listeners = new Set<() => void>();

/** Null when Claude isn't available: not allowed on this page, or no API key entered yet. */
export function getClaude(): Promise<Claude | null> {
  ready ??= (async () => {
    if (inPage()) {
      const sample = await service<Sample>('sample');
      if (!sample) return null;
      const limits = await sample.limits().catch(() => undefined);
      return fromPage(sample, limits?.images?.maxCount ?? 0);
    }
    if (__PAGE__) return null;
    const k = savedKey();
    return k ? fromKey(k) : null;
  })();
  return ready;
}

/** `undefined` while finding out. */
export function useClaude(): Claude | null | undefined {
  const [claude, set] = useState<Claude | null>();
  useEffect(() => {
    let live = true;
    const ask = () => void getClaude().then((c) => live && set(c));
    ask();
    listeners.add(ask);
    return () => {
      live = false;
      listeners.delete(ask);
    };
  }, []);
  return claude;
}
