import { Gazetteer, type PlaceFiles } from './gazetteer';

let index: Gazetteer | undefined;

self.onmessage = (e: MessageEvent<{ id: number; op: 'load' | 'search' | 'locate'; files?: PlaceFiles; text?: string; texts?: string[] }>) => {
  const { id, op, files, text, texts } = e.data;
  try {
    if (op === 'load') {
      index = new Gazetteer(files!);
      self.postMessage({ id, result: true });
    } else if (op === 'search') self.postMessage({ id, result: index!.search(text!) });
    else self.postMessage({ id, result: texts!.map((t) => index!.locate(t) ?? null) });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
