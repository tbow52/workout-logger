import { useLayoutEffect, type RefObject } from 'react';

/**
 * Phones count a canvas's memory until they get round to clearing it away, and once they've counted
 * too much, new canvases stay blank. An emptied one gives its memory back at once.
 */
export const giveBack = (c: HTMLCanvasElement): void => void (c.width = c.height = 0);

/** The same for a canvas that React made, when it leaves the page. */
export function useGiveBack(canvas: RefObject<HTMLCanvasElement | null>): void {
  useLayoutEffect(() => {
    const c = canvas.current;
    return () => void (c && giveBack(c));
  }, [canvas]);
}
