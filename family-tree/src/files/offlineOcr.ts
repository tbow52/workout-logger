import { shrink, type Picture } from './images';

/**
 * Reads printed text without sending anything anywhere. English and German models come with the site.
 * It can't read handwriting, and does poorly with old newspaper scans.
 */
export async function readPrinted(picture: Picture, signal: AbortSignal): Promise<string> {
  if (__PAGE__) return '';
  const { createWorker } = await import('tesseract.js');
  const here = new URL(`${import.meta.env.BASE_URL}ocr/`, document.baseURI).href;
  const worker = await createWorker(['eng', 'deu'], 1, { workerPath: `${here}worker.min.js`, corePath: here, langPath: here, workerBlobURL: false });
  const stop = () => void worker.terminate();
  signal.addEventListener('abort', stop);
  try {
    const { data } = await worker.recognize(await shrink(picture, 3200, 0.95));
    // Below about 40, the result is noise more often than words.
    return data.confidence < 40 ? '' : data.text.trim();
  } catch (e) {
    if (signal.aborted) return '';
    throw e;
  } finally {
    signal.removeEventListener('abort', stop);
    void worker.terminate();
  }
}
