import type { Gazetteer, PlaceFiles, PlaceHit } from './gazetteer';

export type { PlaceHit } from './gazetteer';

interface Finder {
  search(text: string): Promise<PlaceHit[]>;
  locate(texts: string[]): Promise<(PlaceHit | null)[]>;
}

const url = (name: string) => `${import.meta.env.BASE_URL}data/${name}`;

async function read(name: string): Promise<string> {
  const res = await fetch(url(name));
  if (!res.ok) throw new Error(`Couldn't load ${name}`);
  return res.text();
}

let finder: Promise<Finder> | undefined;

/** Loads the place index the first time it's needed. It lives in a worker so typing never stutters. */
export function places(): Promise<Finder> {
  finder ??= start().catch((err) => {
    finder = undefined;
    throw err;
  });
  return finder;
}

async function start(): Promise<Finder> {
  const [us, europe, world, countries] = await Promise.all(['places-us.txt', 'places-europe.txt', 'places-world.txt', 'countries.txt'].map(read));
  const files: PlaceFiles = { us, europe, world, countries };
  try {
    return await inWorker(files);
  } catch {
    const { Gazetteer: Index } = await import('./gazetteer');
    const index: Gazetteer = new Index(files);
    return {
      search: async (text) => index.search(text),
      locate: async (texts) => texts.map((t) => index.locate(t) ?? null),
    };
  }
}

function inWorker(files: PlaceFiles): Promise<Finder> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const waiting = new Map<number, { ok: (v: never) => void; bad: (e: Error) => void }>();
    let next = 0;
    const ask = <T>(message: object): Promise<T> => new Promise<T>((ok, bad) => {
      const id = next++;
      waiting.set(id, { ok: ok as (v: never) => void, bad });
      worker.postMessage({ id, ...message });
    });
    worker.onmessage = (e: MessageEvent<{ id: number; result?: never; error?: string }>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.error) w?.bad(new Error(e.data.error));
      else w?.ok(e.data.result as never);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('worker'));
    };
    ask({ op: 'load', files }).then(() => resolve({
      search: (text) => ask({ op: 'search', text }),
      locate: (texts) => ask({ op: 'locate', texts }),
    }), reject);
  });
}
