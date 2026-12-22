import { BookText, FileText, Globe, Mic, type LucideIcon } from 'lucide-react';
import type { Doc, DocKind } from '../model/types';
import { useFileUrl } from '../ui/kit';

const ICON: Partial<Record<DocKind, LucideIcon>> = { website: Globe, interview: Mic, book: BookText };

/** A document's first page, or an icon for a source without a scan. */
export function DocThumb({ doc }: { doc: Doc }) {
  const file = doc.files[0];
  const url = useFileUrl(file?.thumb ?? (file?.type.startsWith('image/') ? file.key : undefined));
  const I = ICON[doc.kind] ?? FileText;
  return <span className="doc-thumb">{url ? <img src={url} alt="" loading="lazy" decoding="async" /> : <I size={26} strokeWidth={1.5} aria-hidden />}</span>;
}
