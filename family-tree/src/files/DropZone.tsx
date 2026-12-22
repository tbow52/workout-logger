import { useEffect, useState } from 'react';
import { store } from '../store/store';
import { takeFiles } from './take';

/** The whole page accepts files. This shows only while something is being dragged over it. */
export function DropZone() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const files = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      depth++;
      setOver(true);
    };
    const move = (e: DragEvent) => {
      if (files(e)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (files(e) && --depth <= 0) setOver(false);
    };
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      void takeFiles([...(e.dataTransfer?.files ?? [])]);
    };
    // Pasting a picture works the same way.
    const paste = (e: ClipboardEvent) => {
      const pasted = [...(e.clipboardData?.files ?? [])];
      if (pasted.length && !(e.target as HTMLElement).closest?.('input, textarea')) {
        e.preventDefault();
        void takeFiles(pasted);
      }
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', move);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', move);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
    };
  }, []);
  if (!over) return null;
  return (
    <div className="drop" aria-hidden>
      <div>{store().backend.canEdit ? <><b>Drop to add</b><span>Scans, photos, PDFs, a GEDCOM file or a backup</span></> : <b>You can't add files to this tree</b>}</div>
    </div>
  );
}
