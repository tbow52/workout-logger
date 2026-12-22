import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';
import type { PDFDocumentProxy } from 'pdfjs-dist';

/** pdf.js is large, so it loads the first time a PDF is opened. */
let library: Promise<typeof import('pdfjs-dist')> | undefined;
const load = () => (library ??= import('pdfjs-dist').then((pdf) => {
  pdf.GlobalWorkerOptions.workerPort = new PdfWorker();
  return pdf;
}));

export async function openPdf(blob: Blob): Promise<PDFDocumentProxy> {
  const pdf = await load();
  return pdf.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), wasmUrl: new URL(`${import.meta.env.BASE_URL}pdf/`, document.baseURI).href, isEvalSupported: false } as Parameters<typeof pdf.getDocument>[0]).promise;
}

/** Draws one page. `width` is in pixels. */
export async function drawPage(doc: PDFDocumentProxy, page: number, width: number): Promise<HTMLCanvasElement> {
  const p = await doc.getPage(page);
  const base = p.getViewport({ scale: 1 });
  // Phones refuse canvases over about 16 million pixels.
  const scale = Math.min(width / base.width, Math.sqrt(15e6 / (base.width * base.height)));
  const viewport = p.getViewport({ scale });
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(viewport.width), Math.round(viewport.height)];
  await p.render({ canvas, viewport, background: '#fff' }).promise;
  p.cleanup();
  return canvas;
}

/** The text already inside a PDF, line by line. Empty for a plain scan. */
export async function pageText(doc: PDFDocumentProxy, page: number): Promise<string> {
  const content = await (await doc.getPage(page)).getTextContent();
  let out = '';
  for (const item of content.items) if ('str' in item) out += item.str + (item.hasEOL ? '\n' : '');
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
