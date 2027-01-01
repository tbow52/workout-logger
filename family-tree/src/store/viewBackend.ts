import { emptyTree, TABLES, type Tree } from '../model/types';
import { StoreError, type Backend, type Listener } from './backend';

/** What `tree/tree.json` holds next to a site that only shows a tree. */
export interface Shown {
  tree: Partial<Tree>;
  /** Each stored file's name under `tree/files/`, by the key the tree uses for it. */
  files?: Record<string, string>;
}

/**
 * Shows a copy of the tree that was put next to the site. Nothing can be changed here, for anyone:
 * there is nowhere to send a change to. Who may see the site is up to whatever serves it.
 */
export class ViewBackend implements Backend {
  readonly kind = 'view' as const;
  readonly canEdit = false;
  readonly canUpload = false;
  private shown?: Promise<Shown>;

  constructor(private base = 'tree/') {}

  private load(): Promise<Shown> {
    return (this.shown ??= (async () => {
      const res = await fetch(`${this.base}tree.json`);
      if (!res.ok) throw new StoreError('lost', 'The tree could not be read.');
      return await res.json() as Shown;
    })());
  }

  listen(listener: Listener): () => void {
    let on = true;
    this.load().then(({ tree }) => {
      const whole = emptyTree() as unknown as Record<string, unknown>;
      for (const table of TABLES) if (tree[table]) whole[table] = tree[table];
      if (on) listener.tree(whole as unknown as Tree, { confirmed: true });
    }).catch(() => on && listener.error('lost'));
    return () => void (on = false);
  }

  async fileUrl(key: string): Promise<string> {
    const name = (await this.load()).files?.[key];
    if (!name) throw new StoreError('lost', 'This file is not part of this copy.');
    return `${this.base}files/${encodeURIComponent(name)}`;
  }

  async readFile(key: string): Promise<Blob> {
    const res = await fetch(await this.fileUrl(key));
    if (!res.ok) throw new StoreError('lost', 'This file could not be read.');
    return res.blob();
  }

  save = (): Promise<void> => Promise.reject(new StoreError('readonly', 'This tree can only be looked at.'));
  putFile = (): Promise<string> => Promise.reject(new StoreError('readonly', 'This tree can only be looked at.'));
  deleteFile = async (): Promise<void> => undefined;
  usage = async () => undefined;
}
