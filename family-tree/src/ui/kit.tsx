import { X } from 'lucide-react';
import {
  useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ComponentType, type MouseEvent, type ReactNode,
} from 'react';
import { go, route, type Route } from '../app/route';
import { indexOf } from '../model/kinship';
import { displayName, initials } from '../model/names';
import type { ID, Tree } from '../model/types';
import { store, useStoreInstance, useTree } from '../store/store';
import { lineFill } from '../theme';

export type Icon = ComponentType<{ size?: number | string; strokeWidth?: number | string; 'aria-hidden'?: boolean }>;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: 'solid' | 'line' | 'plain' | 'bad';
  icon?: Icon;
}
export function Button({ kind = 'line', icon: I, children, className = '', type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} className={`btn ${kind} ${className}`} {...rest}>
      {I && <I size={18} strokeWidth={1.9} aria-hidden />}
      {children !== undefined && <span>{children}</span>}
    </button>
  );
}

export function IconButton({ label, icon: I, className = '', size = 20, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: Icon; size?: number }) {
  return (
    <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...rest}>
      <I size={size} strokeWidth={1.9} aria-hidden />
    </button>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: { value: T; label: string; icon?: Icon; hideLabel?: boolean }[]; value: T; onChange: (v: T) => void; label: string;
}) {
  const name = useId();
  return (
    <fieldset className="segmented">
      <legend className="sr">{label}</legend>
      {options.map(({ value: v, label: text, icon: I, hideLabel }) => (
        <label key={v} className={v === value ? 'on' : ''} title={hideLabel ? text : undefined}>
          <input type="radio" name={name} checked={v === value} onChange={() => onChange(v)} />
          {I && <I size={17} strokeWidth={1.9} aria-hidden />}
          <span className={hideLabel ? 'sr' : ''}>{text}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** A labelled control. The hint sits under it and says how the entry was understood. */
export function Field({ label, hint, bad, children, optional }: { label: string; hint?: ReactNode; bad?: boolean; children: ReactNode; optional?: boolean }) {
  return (
    <label className="field">
      <span className="field-label">{label}{optional && <span className="quiet"> (optional)</span>}</span>
      {children}
      {hint && <span className={`hint ${bad ? 'bad' : ''}`}>{hint}</span>}
    </label>
  );
}

export function Modal({ title, onClose, children, footer, wide, onSubmit }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; onSubmit?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    // Start in the first field on a computer. On a phone the keyboard would cover the form.
    if (matchMedia('(pointer: fine)').matches) d.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => d.close();
  }, []);
  const body = (
    <>
      <header className="modal-head">
        <h2>{title}</h2>
        <IconButton label="Close" icon={X} onClick={onClose} />
      </header>
      <div className="modal-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </>
  );
  return (
    <dialog
      ref={ref} className={`modal ${wide ? 'wide' : ''}`} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      // A stray tap beside a form mustn't throw away what was typed in it.
      onPointerDown={(e) => { if (e.target === ref.current && !onSubmit) onClose(); }}
    >
      {onSubmit ? <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{body}</form> : <div className="modal-in">{body}</div>}
    </dialog>
  );
}

export interface MenuItem {
  label: string;
  icon?: Icon;
  hint?: string;
  bad?: boolean;
  run: () => void;
}
export function Menu({ label, icon, items, kind, text, align = 'right' }: {
  label: string; icon: Icon; items: (MenuItem | false | undefined)[]; kind?: 'solid'; text?: string; align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const keys = (e: React.KeyboardEvent) => {
    const list = [...(box.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
    const at = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      setOpen(false);
      box.current?.querySelector('button')?.focus();
    } else if (e.key === 'ArrowDown') list[(at + 1) % list.length]?.focus();
    else if (e.key === 'ArrowUp') list[(at - 1 + list.length) % list.length]?.focus();
    else return;
    e.preventDefault();
  };
  const I = icon;
  return (
    <div className="menu" ref={box} onKeyDown={open ? keys : undefined}>
      <button
        type="button" className={text ? `btn ${kind ?? 'line'}` : 'icon-btn'} aria-haspopup="menu" aria-expanded={open}
        aria-label={label} title={text ? undefined : label} onClick={() => setOpen(!open)}
      >
        <I size={text ? 18 : 20} strokeWidth={1.9} aria-hidden />{text && <span>{text}</span>}
      </button>
      {open && (
        <div role="menu" aria-label={label} className={`menu-list ${align}`}>
          {items.map((it) => it && (
            <button key={it.label} type="button" role="menuitem" className={it.bad ? 'bad' : ''} onClick={() => { setOpen(false); it.run(); }}>
              {it.icon && <it.icon size={18} strokeWidth={1.9} aria-hidden />}
              <span>{it.label}{it.hint && <small>{it.hint}</small>}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The address of a stored file, once it's ready to show. */
export function useFileUrl(key: string | undefined): string | undefined {
  const { backend } = useStoreInstance();
  const [found, setFound] = useState<{ key: string; url: string }>();
  useEffect(() => {
    let live = true;
    if (key) backend.fileUrl(key).then((url) => live && setFound({ key, url }), () => undefined);
    return () => void (live = false);
  }, [key, backend]);
  return found?.key === key ? found?.url : undefined;
}

/** The small preview of a person's portrait, if they have one. */
export function portraitKey(tree: Tree, id: ID): string | undefined {
  const f = tree.docs[tree.people[id]?.portrait ?? '']?.files[0];
  return f && (f.thumb ?? (f.type.startsWith('image/') ? f.key : undefined));
}

export function Avatar({ id, size = 40 }: { id: ID; size?: number }) {
  const tree = useTree();
  const url = useFileUrl(portraitKey(tree, id));
  const style = { width: size, height: size, fontSize: Math.round(size * 0.36), background: lineFill(indexOf(tree).lineOf.get(id)) };
  return (
    <span className={`avatar ${indexOf(tree).lineOf.get(id) === 'self' ? 'self' : ''}`} style={style} aria-hidden>
      {url ? <img src={url} alt="" /> : initials(tree.people[id])}
    </span>
  );
}

export const LineDot = ({ id }: { id: ID }) => (
  <i className="dot" style={{ background: lineFill(indexOf(useTree()).lineOf.get(id)) }} />
);

export const openPerson = (id: ID, tab?: Route['tab']): void => {
  // The chart and the map stay in view beside a profile. Lists make way for it on a phone.
  go({ person: id, peek: undefined, doc: undefined, tab });
};

export function PersonLink({ id, children, className = '' }: { id: ID; children?: ReactNode; className?: string }) {
  const tree = useTree();
  return (
    <a
      className={`person-link ${className}`} href={`#${route().view}-p-${id}`}
      onClick={(e: MouseEvent) => {
        if (e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        openPerson(id);
      }}
    >
      {children ?? displayName(tree.people[id])}
    </a>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div className="row">{action}</div>}
    </div>
  );
}

/** "your aunt · 1900–1980", without a dot left hanging where the line wraps. */
export const Dots = ({ of }: { of: (string | false | undefined)[] }) => (
  <span className="dots"><span>{of.filter(Boolean).map((x, i) => <span key={i}>{x}</span>)}</span></span>
);

export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export const canEdit = (): boolean => store().backend.canEdit;

/** Copies text, or says it couldn't. Works only from a click. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
