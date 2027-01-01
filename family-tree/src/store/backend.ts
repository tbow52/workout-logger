import type { Tree } from '../model/types';
import type { Change } from './changes';

export type SaveError = 'offline' | 'full' | 'readonly' | 'lost' | 'too-big';

export class StoreError extends Error {
  constructor(public kind: SaveError, message: string) {
    super(message);
  }
}

export interface Listener {
  /** The whole tree as stored, first on load and again after each change from elsewhere. */
  tree(tree: Tree, info: { confirmed: boolean }): void;
  error(kind: SaveError): void;
}

/** Where the tree and its scans are kept. */
export interface Backend {
  /** `page`: the private page's own database. `browser`: this browser only. `memory`: nothing is kept. `view`: a fixed copy next to the site. */
  kind: 'page' | 'browser' | 'memory' | 'view';
  canEdit: boolean;
  /** Still finding out whether this person may edit. */
  asking?: boolean;
  canUpload: boolean;
  listen(listener: Listener): () => void;
  save(changes: Change[]): Promise<void>;
  /** Stores a file and returns its key. */
  putFile(blob: Blob): Promise<string>;
  /** An address an <img> can show. */
  fileUrl(key: string): Promise<string>;
  readFile(key: string): Promise<Blob>;
  deleteFile(key: string): Promise<void>;
  usage(): Promise<{ bytes: number; max?: number } | undefined>;
}
