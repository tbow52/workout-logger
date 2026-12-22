/** Archives often hand out TIFF scans, which browsers can't show. Each page becomes a picture. */
export async function openTiff(blob: Blob): Promise<HTMLCanvasElement[]> {
  const UTIF = await import('utif2');
  const buffer = await blob.arrayBuffer();
  const out: HTMLCanvasElement[] = [];
  for (const page of UTIF.decode(buffer)) {
    UTIF.decodeImage(buffer, page);
    // Files often carry a small preview as an extra page.
    if (!page.width || page.width < 200) continue;
    const c = document.createElement('canvas');
    [c.width, c.height] = [page.width, page.height];
    const data = new Uint8ClampedArray(UTIF.toRGBA8(page));
    c.getContext('2d')!.putImageData(new ImageData(data, page.width, page.height), 0, 0);
    out.push(c);
  }
  return out;
}
